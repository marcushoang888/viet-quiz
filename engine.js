// Game rules. No network code here: server.js runs it on Node, the preview page runs it in the browser.
(function (root) {
  const ANIMALS = 12, MAX_TEAMS = 60, READY_MS = 5000, GRACE_MS = 400, IDLE_MS = 3 * 3600e3;
  const clean = (s) => String(s ?? '').normalize('NFC').replace(/[\p{C}\s]+/gu, ' ').trim();

  function makeHub({ questions, random = Math.random, now = Date.now, demo = false }) {
    const rooms = new Map(), token = () => Array.from({ length: 4 }, () => Math.floor(random() * 0xffffffff).toString(36)).join('');
    const newPin = () => { let p; do p = String(100000 + Math.floor(random() * 900000)); while (rooms.has(p)); return p; };

    function makeRoom() {
      const r = { pin: newPin(), key: token(), phase: 'lobby', qi: -1, teams: new Map(), host: null, timer: null, start: 0, end: 0, touched: now(), peeks: new Set() };
      rooms.set(r.pin, r); return r;
    }
    const q = (r) => questions[r.qi];
    const online = (r) => [...r.teams.values()].filter((t) => t.conn);
    // Higher score first; on a tie the team that used less time leads.
    const ranked = (r) => [...r.teams.values()].sort((a, b) => b.score - a.score || a.time - b.time || a.no - b.no);

    function question(r) {
      const x = q(r); if (!x) return null;
      return { n: r.qi + 1, total: questions.length, text: x.text, options: x.options, seconds: x.seconds, answer: ['reveal', 'board'].includes(r.phase) ? x.answer : null };
    }
    const left = (r) => (['ready', 'ask'].includes(r.phase) ? Math.max(0, r.end - now()) : 0);

    function hostView(r) {
      const x = q(r), order = ranked(r), v = { t: 'state', phase: r.phase, pin: r.pin, left: left(r), readyMs: READY_MS, q: question(r) };
      v.teams = order.map((t, i) => ({ id: t.id, name: t.name, av: t.av, on: !!t.conn, score: t.score, rank: i + 1, was: t.was, gain: t.gain, done: !!t.pick, no: t.no }));
      if (x) Object.assign(v.q, { media: x.media, poster: x.poster, blur: !!x.blur });
      if (x && ['reveal', 'board'].includes(r.phase)) v.counts = x.options.map((_, i) => [...r.teams.values()].filter((t) => t.pick?.i === i).length);
      v.allIn = r.phase === 'ask' && online(r).length > 0 && online(r).every((t) => t.pick);
      v.last = r.qi === questions.length - 1;
      return v;
    }
    function teamView(r, t) {
      const order = ranked(r), i = order.indexOf(t), v = { t: 'state', phase: r.phase, pin: r.pin, left: left(r), q: question(r), hostOn: !!r.host };
      v.me = { name: t.name, av: t.av, score: t.score, rank: i + 1, of: order.length };
      if (i > 0) v.me.ahead = { name: order[i - 1].name, by: order[i - 1].score - t.score };
      v.pick = t.pick ? t.pick.i : null;
      if (['reveal', 'board'].includes(r.phase)) v.result = { ok: !!t.pick && t.pick.i === q(r).answer, answered: !!t.pick, gain: t.gain };
      return v;
    }
    const tellHost = (r) => r.host?.send(hostView(r));
    const tellTeams = (r) => { for (const t of r.teams.values()) t.conn?.send(teamView(r, t)); };
    const tell = (r) => { tellHost(r); tellTeams(r); };
    const taken = (r) => [...r.teams.values()].map((t) => t.av);
    const tellPeeks = (r) => { for (const c of r.peeks) c.send({ t: 'room', pin: r.pin, taken: taken(r) }); };

    function go(r, phase, ms, next) {
      clearTimeout(r.timer); r.timer = null; r.phase = phase; r.start = now(); r.end = r.start + (ms || 0);
      if (ms) r.timer = setTimeout(next, ms + (phase === 'ask' ? GRACE_MS : 0));
      tell(r);
    }
    function nextQuestion(r) {
      if (r.qi + 1 >= questions.length) return go(r, 'podium');
      r.qi++; for (const t of r.teams.values()) { t.pick = null; t.gain = 0; }
      go(r, 'ready', READY_MS, () => go(r, 'ask', q(r).seconds * 1000, () => reveal(r)));
    }
    function reveal(r) {
      const x = q(r), T = x.seconds * 1000;
      ranked(r).forEach((t, i) => { t.was = i + 1; });
      for (const t of r.teams.values()) {
        const ok = t.pick && t.pick.i === x.answer;
        t.gain = ok ? Math.round(1000 * (1 - t.pick.ms / T / 2)) : 0;   // 1000 for an instant answer, 500 at the last second
        t.score += t.gain; t.time += t.pick ? t.pick.ms : T;
      }
      go(r, 'reveal');
    }
    function reset(r) {
      r.qi = -1; let n = 0;
      for (const t of [...r.teams.values()]) { if (!t.conn) { r.teams.delete(t.id); continue; } Object.assign(t, { score: 0, time: 0, gain: 0, was: 0, pick: null, no: n++ }); }
      go(r, 'lobby');
    }
    function close(r, why) {
      clearTimeout(r.timer); rooms.delete(r.pin);
      for (const t of r.teams.values()) t.conn?.send({ t: 'gone', why }); r.host?.send({ t: 'gone', why });
    }

    function connect(sendRaw) {
      const c = { send: sendRaw }; let role = null, room = null, team = null, peek = null;
      const err = (code) => c.send({ t: 'err', code });
      const unpeek = () => { peek?.peeks.delete(c); peek = null; };
      function leave() {
        unpeek();
        if (role === 'host' && room?.host === c) { room.host = null; tellTeams(room); }
        if (role === 'team' && team?.conn === c) { team.conn = null; if (rooms.get(room.pin) === room) tellHost(room); }
        role = room = team = null;
      }
      function recv(m) {
        if (!m || typeof m !== 'object') return;
        if (m.t === 'ping') return c.send({ t: 'pong' });
        if (room) room.touched = now();

        if (m.t === 'host') {                       // open a room, or take back the one this browser opened
          leave(); let r = rooms.get(String(m.pin)); if (!r || r.key !== m.key) r = makeRoom();
          if (r.host && r.host !== c) r.host.send({ t: 'gone', why: 'moved' });
          role = 'host'; room = r; r.host = c; r.touched = now();
          c.send({ t: 'hosted', pin: r.pin, key: r.key, questions: questions.map((x) => ({ media: x.media, poster: x.poster })) }); return tell(r);
        }
        if (m.t === 'peek') {                       // a phone typed a PIN and wants to see which animals are free
          const r = rooms.get(clean(m.pin).replace(/\s/g, '')); if (!r) return err('nopin');
          leave(); peek = r; r.peeks.add(c); return c.send({ t: 'room', pin: r.pin, taken: taken(r) });
        }
        if (m.t === 'join') {
          const r = rooms.get(String(m.pin)); if (!r) return err('nopin');
          let t = m.id && r.teams.get(String(m.id));
          if (!t) {
            if (m.id && !m.name) return err('kicked');
            const name = Array.from(clean(m.name)).slice(0, 18).join('').trim(); if (!name) return err('name');
            if ([...r.teams.values()].some((o) => o.name.toLowerCase() === name.toLowerCase())) return err('nametaken');
            if (r.teams.size >= MAX_TEAMS) return err('full');
            const av = Number.isInteger(m.av) && m.av >= 0 && m.av < ANIMALS ? m.av : 0, used = new Set(taken(r));
            if (used.has(av) && used.size < ANIMALS) { c.send({ t: 'room', pin: r.pin, taken: [...used] }); return err('avtaken'); }
            t = { id: token(), name, av, conn: null, score: 0, time: 0, gain: 0, was: 0, pick: null, no: Math.max(-1, ...[...r.teams.values()].map((o) => o.no)) + 1 };
            r.teams.set(t.id, t);
          }
          leave(); if (t.conn && t.conn !== c) t.conn.send({ t: 'gone', why: 'moved' });
          role = 'team'; room = r; team = t; t.conn = c; r.touched = now();
          c.send({ t: 'joined', pin: r.pin, id: t.id, name: t.name, av: t.av }); tellPeeks(r); return tell(r);
        }
        if (role === 'team') {
          if (m.t === 'answer' && room.phase === 'ask' && !team.pick && m.n === room.qi + 1 && Number.isInteger(m.i) && m.i >= 0 && m.i < q(room).options.length) {
            team.pick = { i: m.i, ms: Math.min(Math.max(0, now() - room.start), q(room).seconds * 1000) };
            c.send(teamView(room, team)); tellHost(room);
          }
          if (m.t === 'quit') { const r = room; r.teams.delete(team.id); team.conn = null; role = room = team = null; tell(r); tellPeeks(r); }
          return;
        }
        if (role !== 'host') return;
        const r = room, p = r.phase;
        // "from" is the screen the host clicked on, so a double click never skips a screen.
        if (m.from && m.from !== p) return;
        if (m.t === 'next') {
          if (p === 'lobby') { if (r.teams.size) nextQuestion(r); }
          else if (p === 'ask') reveal(r);
          else if (p === 'reveal') (r.qi === questions.length - 1 ? go(r, 'podium') : go(r, 'board'));
          else if (p === 'board') nextQuestion(r);
        } else if (m.t === 'again' && p === 'podium') reset(r);
        else if (m.t === 'kick') {
          const t = r.teams.get(String(m.id)); if (!t) return;
          r.teams.delete(t.id); t.conn?.send({ t: 'gone', why: 'kicked' }); tell(r); tellPeeks(r);
        } else if (demo && m.t === 'jump') {        // preview page only
          clearTimeout(r.timer); r.qi = m.qi - 1; nextQuestion(r);
        }
      }
      return { recv, leave };
    }
    const sweep = () => { for (const r of [...rooms.values()]) if (now() - r.touched > IDLE_MS) close(r, 'closed'); };
    return { connect, sweep, rooms };
  }
  if (typeof module === 'object' && module.exports) module.exports = { makeHub }; else root.makeHub = makeHub;
})(this);
