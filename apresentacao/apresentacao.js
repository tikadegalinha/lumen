// A tocha da abertura segue o mouse (ou o dedo). Sem movimento, fica onde o CSS a colocou.
const cena = document.querySelector('.cena');
const hero = document.querySelector('.hero');
hero.addEventListener('pointermove', (e) => {
  const r = cena.getBoundingClientRect();
  cena.style.setProperty('--x', `${e.clientX - r.left}px`);
  cena.style.setProperty('--y', `${e.clientY - r.top}px`);
});
