// Quiz server: keeps every phone and the big screen in sync over WebSocket, and serves the two sites.
const http = require('http'), fs = require('fs'), path = require('path'), { randomInt } = require('crypto'), { WebSocketServer } = require('ws');
const { makeHub } = require('./engine.js'), questions = require('./questions.js');
const ROOT = path.join(__dirname, 'public');
const LOCAL = fs.existsSync(ROOT);
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', jpg: 'image/jpeg', mp4: 'video/mp4', mp3: 'audio/mpeg', woff2: 'font/woff2', svg: 'image/svg+xml' };

const server = http.createServer((req, res) => {
  let p; try { p = decodeURIComponent(req.url.split('?')[0]); } catch { p = '/bad'; }
  if (p === '/health') { res.writeHead(200, { 'content-type': 'text/plain', 'access-control-allow-origin': '*' }); return res.end('ok'); }
  if (!LOCAL) { res.writeHead(p === '/' ? 200 : 404, { 'content-type': 'text/plain' }); return res.end(p === '/' ? 'ok' : 'Not found'); }   // online, the pages live on Netlify
  if (p === '/' || p === '/host' || p === '/play') { res.writeHead(302, { location: p === '/host' ? '/host/' : '/play/' }); return res.end(); }
  if (p.endsWith('/')) p += 'index.html';
  const file = path.normalize(path.join(ROOT, p));
  if (!file.startsWith(ROOT + path.sep)) { res.writeHead(404); return res.end(); }
  fs.stat(file, (e, st) => {
    if (e || !st.isFile()) { res.writeHead(404, { 'content-type': 'text/plain' }); return res.end('Not found'); }
    const h = { 'content-type': TYPES[path.extname(file).slice(1)] || 'application/octet-stream', 'accept-ranges': 'bytes', 'cache-control': 'no-cache' };
    const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    if (m && (m[1] || m[2])) {                       // Safari only plays video from servers that answer ranges
      const a = m[1] ? +m[1] : Math.max(0, st.size - +m[2]), b = m[1] && m[2] ? Math.min(+m[2], st.size - 1) : st.size - 1;
      if (a > b) { res.writeHead(416, { 'content-range': `bytes */${st.size}` }); return res.end(); }
      res.writeHead(206, { ...h, 'content-range': `bytes ${a}-${b}/${st.size}`, 'content-length': b - a + 1 });
      return fs.createReadStream(file, { start: a, end: b }).pipe(res);
    }
    res.writeHead(200, { ...h, 'content-length': st.size }); fs.createReadStream(file).pipe(res);
  });
});

const hub = makeHub({ questions, random: () => randomInt(0, 2 ** 47) / 2 ** 47 });
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 8 * 1024 });
wss.on('connection', (ws) => {
  const c = hub.connect((o) => { if (ws.readyState === 1) ws.send(JSON.stringify(o)); });
  let n = 0, since = Date.now(); ws.alive = true;
  ws.on('message', (d) => {
    ws.alive = true; const t = Date.now(); if (t - since > 1000) { since = t; n = 0; } if (++n > 30) return;   // flood guard
    let m; try { m = JSON.parse(d); } catch { return; } c.recv(m);
  });
  ws.on('pong', () => { ws.alive = true; }); ws.on('error', () => {}); ws.on('close', () => c.leave());
});
setInterval(() => { for (const ws of wss.clients) { if (!ws.alive) { ws.terminate(); continue; } ws.alive = false; ws.ping(); } }, 15000).unref();
setInterval(() => hub.sweep(), 600000).unref();
const port = process.env.PORT || 3000;
server.listen(port, '0.0.0.0', () => console.log(`Quiz on http://localhost:${port}/host/`));
