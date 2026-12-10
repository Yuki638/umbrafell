// Site chrome: solid nav after scrolling, mobile menu, red-light mode, reveal-on-scroll.
const nav = document.getElementById('nav');
const onScroll = () => nav.classList.toggle('is-solid', window.scrollY > 40 || document.body.dataset.page !== 'home');
onScroll();
addEventListener('scroll', onScroll, { passive: true });

const menu = document.getElementById('menu-btn');
menu.addEventListener('click', () => {
  const open = !nav.classList.contains('is-open');
  nav.classList.toggle('is-open', open);
  menu.setAttribute('aria-expanded', String(open));
});
nav.querySelectorAll('.nav__links a').forEach((a) => a.addEventListener('click', () => {
  nav.classList.remove('is-open');
  menu.setAttribute('aria-expanded', 'false');
}));

const red = document.getElementById('red-toggle');
const setRed = (on) => {
  document.documentElement.toggleAttribute('data-red', on);
  red.setAttribute('aria-pressed', String(on));
  try { localStorage.setItem('umbrafell.red', on ? '1' : '0'); } catch { /* private mode */ }
  dispatchEvent(new CustomEvent('umbrafell:red', { detail: on }));
};
red.setAttribute('aria-pressed', String(document.documentElement.hasAttribute('data-red')));
red.addEventListener('click', () => setRed(!document.documentElement.hasAttribute('data-red')));

const io = new IntersectionObserver((entries) => {
  for (const e of entries) if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); }
}, { rootMargin: '0px 0px -8% 0px' });
document.querySelectorAll('.reveal').forEach((el) => io.observe(el));
