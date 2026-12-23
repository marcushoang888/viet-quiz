// The quiz. "answer" counts from 0 (0 = first option). "blur" hides the picture until time is up.
(function (root) {
  const Q = [
    { text: 'Which traditional art form features dolls performing on water?', options: ['Water Puppetry', 'Thanh Tien paper flowers', 'Quan Ho', 'Tò He'], answer: 0, media: 'q1.jpg', blur: true },
    { text: 'Thanh Tien paper flowers are traditionally made mainly from which materials?', options: ['Cotton and plastic', 'Colored paper and bamboo', 'Clay and wood', 'Silk and metal wire'], answer: 1, media: 'q2.jpg' },
    { text: 'What is this kind of music?', options: ['Xoan singing', 'Vietnamese Royal Court Music'], answer: 1, media: 'q3.mp4', poster: 'q3p.jpg' },
    { text: 'What is Tò he?', options: ['A type of Vietnamese rice cake', 'A traditional Vietnamese musical instrument', 'A traditional Vietnamese paper lantern', 'A traditional Vietnamese folk toy made from dough'], answer: 3, media: 'q4.jpg', blur: true },
    { text: 'What is one traditional purpose of Thanh Tien paper flowers?', options: ['Cooking ingredients', 'Fishing equipment', 'Musical instruments', 'Worship and decoration'], answer: 3, media: 'q5.jpg' },
    { text: 'What is this kind of music?', options: ['Quan Ho Folk Singing', 'Vietnamese Royal Court Music'], answer: 0, media: 'q6.mp4', poster: 'q6p.jpg' },
    { text: 'What was the main historical setting for Nha Nhac during the Nguyen Dynasty?', options: ['Rice harvesting in the fields', 'Floating market trading', 'Fishing competitions', 'Royal ceremonies and court events'], answer: 3, media: 'q7.jpg' },
    { text: 'Which of the following can be shaped into a Tò he figure?', options: ['Only buildings and landscapes', 'Animals, flowers, and cartoon characters', 'Only flowers and plants', 'Only traditional musical instruments'], answer: 1, media: 'q8.jpg', blur: true },
    { text: 'What is a distinctive feature of traditional “Nhã nhạc cung đình” folk singing?', options: ['Singers wear royal costumes and perform only for kings', 'Performers use only drums and no voices', 'Male and female groups sing in response to each other', 'Singers perform underwater'], answer: 0, media: 'q9.jpg' },
  ];
  // Seconds to answer: 30 for video questions, 20 for the rest.
  for (const q of Q) q.seconds = /\.mp4$/.test(q.media) ? 30 : 20;
  if (typeof module === 'object' && module.exports) module.exports = Q; else root.QUESTIONS = Q;
})(this);
