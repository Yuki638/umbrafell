// Live sky hero: loads the catalogue, drives the WebGL renderer, labels, tap-to-identify,
// the night ribbon (time scrubber) and the place picker. Publishes the chosen place on `window`
// as an `umbrafell:place` event so the Tonight section follows it.
import { createSky, bvToKelvin } from './sky-gl.js';
import { nightInfo, altAzFromVec, sunAltAz, moonTopo, DEG } from '../lib/astro.js';
import { UMBRAFELL, CITIES, loadPlace, savePlace, placeById, locate, nearPlace, fmtCoord } from '../lib/places.js';

const base = import.meta.env.BASE_URL;
const $ = (s, el = document) => el.querySelector(s);
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const coarse = matchMedia('(pointer: coarse)').matches;

const root = $('#sky');
const canvas = $('#sky-canvas');
const labelsEl = $('.sky__labels');
const card = $('#sky-card');
const live = $('#sky-desc');
const range = $('#sky-range');
const readout = $('#sky-time');
const nowBtn = $('#sky-now');
const select = $('#sky-place-select');
const note = $('#sky-note');

let place = loadPlace();
let live$ = true; // following real time
let night = null;
let sky = null;
let skyData = null;
let interacted = false;

const fmt = (ms, opts) => new Intl.DateTimeFormat('en-GB', { timeZone: place.tz, ...opts }).format(ms);
const hm = (ms) => (ms ? fmt(ms, { hour: '2-digit', minute: '2-digit' }) : '—');
const compass = (az) => ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'][Math.round(az / 22.5) % 16];

// --- place picker -----------------------------------------------------------
function fillSelect() {
  const opt = (v, t) => `<option value="${v}">${t}</option>`;
  const near = nearPlace();
  select.innerHTML = opt('umbrafell', 'Umbrafell Observatory')
    + (near ? opt('near', `${near.name} · your time zone`) : '')
    + opt('here', place.id === 'here' ? 'Your location' : 'Use my location…')
    + `<optgroup label="Cities">${CITIES.map((c) => opt(c.id, c.name)).join('')}</optgroup>`;
  select.value = place.id;
}
select.addEventListener('change', async () => {
  if (select.value === 'here') {
    note.textContent = 'Asking your browser for your location. It stays on this device.';
    try {
      setPlace(await locate());
      note.textContent = '';
    } catch (e) {
      note.textContent = e.message;
      select.value = place.id;
    }
  } else setPlace((select.value === 'near' && nearPlace()) || placeById(select.value) || UMBRAFELL);
});

function setPlace(p, first = false) {
  place = p;
  if (!first) savePlace(p); // only a place the visitor picked is remembered
  fillSelect();
  $('#sky-place').textContent = p.label;
  $('#sky-coords').textContent = fmtCoord(p.lat, p.lon);
  document.querySelectorAll('[data-place-name]').forEach((el) => (el.textContent = p.id === 'umbrafell' ? 'Umbrafell' : p.name));
  sky?.set({ lat: p.lat, lon: p.lon, dome: !!p.dome });
  buildNight(first);
  dispatchEvent(new CustomEvent('umbrafell:place', { detail: p }));
}

// --- night ribbon -------------------------------------------------------------
function buildNight(first) {
  const now = Date.now();
  night = nightInfo(now, place.lat, place.lon);
  const from = night.sunset ? night.sunset - 45 * 60000 : night.start;
  const to = night.sunrise ? night.sunrise + 45 * 60000 : night.end;
  night.from = from;
  night.to = to;
  range.min = 0;
  range.max = Math.round((to - from) / 60000);
  // darkness gradient sampled along the night
  const stops = [];
  for (let i = 0; i <= 48; i++) {
    const t = from + ((to - from) * i) / 48;
    const s = sunAltAz(t, place.lat, place.lon).alt;
    const k = Math.max(0, Math.min(1, (s + 18) / 18));
    const c = `rgb(${Math.round(8 + 60 * k * k)}, ${Math.round(10 + 82 * k * k)}, ${Math.round(22 + 120 * k)})`;
    stops.push(`${c} ${((i / 48) * 100).toFixed(1)}%`);
  }
  $('#sky-ribbon').style.background = `linear-gradient(90deg, ${stops.join(',')})`;
  // Moon-up band
  const moonStops = [];
  for (let i = 0; i <= 48; i++) {
    const t = from + ((to - from) * i) / 48;
    const m = moonTopo(t, place.lat, place.lon);
    const a = m.alt > 0 ? (0.25 + 0.75 * m.illum) : 0;
    moonStops.push(`rgba(243,231,196,${a.toFixed(2)}) ${((i / 48) * 100).toFixed(1)}%`);
  }
  $('#sky-moonband').style.background = `linear-gradient(90deg, ${moonStops.join(',')})`;
  // ticks: every other hour
  const ticks = $('#sky-ticks');
  ticks.innerHTML = '';
  const hour = 3600000;
  for (let t = Math.ceil(from / hour) * hour; t <= to; t += hour) {
    const h = +fmt(t, { hour: 'numeric', hourCycle: 'h23' });
    if (h % 2) continue;
    const li = document.createElement('li');
    li.style.left = `${(((t - from) / (to - from)) * 100).toFixed(2)}%`;
    li.textContent = fmt(t, { hour: '2-digit', minute: '2-digit' });
    ticks.append(li);
  }
  const ev = [['Sunset', night.sunset], ['Dark', night.astroDusk], ['☾ rise', night.moonrise], ['☾ set', night.moonset], ['Dawn', night.astroDawn], ['Sunrise', night.sunrise]];
  // events closer than 7% of the ribbon share one label, so they never overprint
  const groups = [];
  for (const [n, t] of ev.filter(([, t]) => t && t >= from && t <= to).sort((x, y) => x[1] - y[1])) {
    const x = ((t - from) / (to - from)) * 100;
    const g = groups.at(-1);
    if (g && x - g.x < 7) g.n.push(n);
    else groups.push({ x, n: [n] });
  }
  $('#sky-events').innerHTML = groups.map((g) => `<li style="left:${g.x.toFixed(2)}%"><span>${g.n.join(' · ')}</span></li>`).join('');
  // a label that would still run into the previous one keeps its tick but loses its text
  requestAnimationFrame(() => {
    let right = -Infinity;
    for (const span of $('#sky-events').querySelectorAll('span')) {
      const r = span.getBoundingClientRect();
      span.style.visibility = r.left < right + 6 ? 'hidden' : '';
      if (span.style.visibility !== 'hidden') right = r.right;
    }
  });

  // daytime: preview tonight instead of a blue sky
  const sunNow = sunAltAz(now, place.lat, place.lon).alt;
  if (sunNow > -6 && (first || live$)) {
    const target = (night.astroDusk || night.nauticalDusk || night.sunset || now) + 90 * 60000;
    goTo(target > now ? target : now, false);
    note.textContent = sunNow > 0 ? `It's daytime in ${place.name}, so this is tonight at ${hm(target)}.` : `Twilight in ${place.name}: showing ${hm(target)}, once it's properly dark.`;
  } else if (live$) goTo(now, true);
  else goTo(Math.min(Math.max(sky?.state.time ?? now, from), to), false);
}

function goTo(t, followLive) {
  live$ = followLive;
  root.classList.toggle('is-live', followLive);
  nowBtn.hidden = followLive;
  if (night && (t < night.from || t > night.to) && !followLive) t = Math.min(Math.max(t, night.from), night.to);
  sky?.set({ time: t });
  if (night) range.value = Math.round((Math.min(Math.max(t, night.from), night.to) - night.from) / 60000);
  updateReadout(t);
}

function updateReadout(t) {
  readout.textContent = `${fmt(t, { weekday: 'short', day: 'numeric', month: 'short' })} · ${hm(t)}`;
  range.setAttribute('aria-valuetext', `${fmt(t, { weekday: 'long' })} ${hm(t)}`);
}

range.addEventListener('input', () => {
  note.textContent = '';
  goTo(night.from + range.value * 60000, false);
  interacted = true;
});
nowBtn.addEventListener('click', () => {
  note.textContent = '';
  buildNight(false);
  goTo(Date.now(), true);
});
setInterval(() => {
  if (live$ && sky) goTo(Date.now(), true);
}, 5000);

// --- labels -----------------------------------------------------------------------
let labelNodes = [];
function buildLabels() {
  const items = [];
  for (const d of [['N', 0], ['NE', 45], ['E', 90], ['SE', 135], ['S', 180], ['SW', 225], ['W', 270], ['NW', 315]]) {
    items.push({ kind: 'cardinal', text: d[0], h: [Math.sin(d[1] * DEG) * 0.9998, Math.cos(d[1] * DEG) * 0.9998, 0.02] });
  }
  for (const c of skyData.cons) items.push({ kind: 'con', text: c.n, j2000: c.v });
  // point labels in priority order: an overlapping later label gives way
  items.push({ kind: 'moon', text: 'Moon' });
  for (const p of ['Venus', 'Jupiter', 'Mars', 'Saturn', 'Mercury', 'Uranus', 'Neptune']) items.push({ kind: 'planet', text: p, planet: p });
  for (const s of skyData.names) items.push({ kind: 'star', text: s.n, star: s.i });
  labelsEl.innerHTML = '';
  labelNodes = items.map((it) => {
    const el = document.createElement('span');
    el.className = `lbl lbl--${it.kind}`;
    el.textContent = it.text;
    labelsEl.append(el);
    return { ...it, el };
  });
}

const copyEl = $('.hero__copy');
let avoid = null;
function measureAvoid() {
  const r = copyEl.getBoundingClientRect(), R = root.getBoundingClientRect();
  avoid = { l: r.left - R.left - 12, t: r.top - R.top - 18, r: r.right - R.left + 12, b: r.bottom - R.top + 8 };
}
new ResizeObserver(measureAvoid).observe(copyEl);
// the copy sits just above the dock, whatever height the dock wraps to
new ResizeObserver(([e]) => root.style.setProperty('--dock-h', `${e.target.offsetHeight}px`)).observe($('.dock'));

function placeLabels(F) {
  if (!labelNodes.length) return;
  const st = sky.state;
  const shield = !root.classList.contains('is-exploring') && avoid;
  const showNames = root.dataset.names !== 'off';
  const lim = F.lim;
  const placed = [];
  for (const L of labelNodes) {
    let h = null;
    let show = showNames;
    if (L.kind === 'cardinal') h = L.h;
    else if (L.kind === 'con') {
      show = show && st.lines && st.fov < 125;
      h = mulVec(F.toHor, L.j2000);
    } else if (L.kind === 'star') {
      const m = sky.starMag(L.star);
      show = show && m < Math.min(lim - 0.5, st.fov < 60 ? 3.2 : st.fov < 95 ? 1.6 : 1.2);
      h = sky.starHorizontal(L.star);
    } else if (L.kind === 'planet') {
      const p = F.planets.find((q) => q.name === L.planet);
      show = show && p.mag < lim;
      h = p.h;
    } else if (L.kind === 'moon') {
      show = show && F.moon.alt > -1;
      h = F.moonH;
    }
    const pr = show && h ? sky.project(norm(h)) : null;
    const alt = h ? altAzFromVec(h).alt : -90;
    if (!pr || alt < (L.kind === 'cardinal' ? -90 : 1.2) || pr.px[0] < -40 || pr.px[1] < (root.classList.contains('is-exploring') ? -20 : 84) || pr.px[0] > st.w + 40 || pr.px[1] > st.h + 20) {
      if (!L.hidden) { L.el.style.opacity = '0'; L.hidden = true; }
      continue;
    }
    if (shield && pr.px[0] > avoid.l && pr.px[0] < avoid.r && pr.px[1] > avoid.t && pr.px[1] < avoid.b) {
      if (!L.hidden) { L.el.style.opacity = '0'; L.hidden = true; }
      continue;
    }
    if (L.kind !== 'con' && L.kind !== 'cardinal') {
      const x = pr.px[0], y = pr.px[1], w = L.w || (L.w = L.el.offsetWidth);
      if (placed.some((b) => x < b[2] && x + w > b[0] && y - 7 < b[3] && y + 7 > b[1])) {
        if (!L.hidden) { L.el.style.opacity = '0'; L.hidden = true; }
        continue;
      }
      placed.push([x, y - 7, x + w, y + 7]);
    }
    L.hidden = false;
    L.el.style.opacity = '';
    L.el.style.transform = `translate3d(${pr.px[0].toFixed(1)}px, ${pr.px[1].toFixed(1)}px, 0)`;
  }
}

// --- interaction ------------------------------------------------------------------
const pointers = new Map();
let drag = null;
canvas.addEventListener('pointerdown', (e) => {
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  drag = { x: e.clientX, y: e.clientY, az: sky.state.az, alt: sky.state.alt, moved: 0, fov: sky.state.fov, pinch: null };
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    drag.pinch = Math.hypot(a.x - b.x, a.y - b.y);
  }
  canvas.setPointerCapture(e.pointerId);
  interacted = true;
});
canvas.addEventListener('pointermove', (e) => {
  if (!pointers.has(e.pointerId)) return hover(e);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (!drag) return;
  if (pointers.size === 2 && drag.pinch) {
    const [a, b] = [...pointers.values()];
    sky.set({ fov: drag.fov * (drag.pinch / Math.hypot(a.x - b.x, a.y - b.y)) });
    drag.moved = 99;
    return;
  }
  const degPerPx = sky.state.fov / Math.min(sky.state.w, sky.state.h);
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  drag.moved = Math.max(drag.moved, Math.hypot(dx, dy));
  const vertical = root.classList.contains('is-exploring') || !coarse;
  sky.set({ az: drag.az - dx * degPerPx, alt: vertical ? drag.alt + dy * degPerPx : drag.alt });
});
const end = (e) => {
  pointers.delete(e.pointerId);
  if (drag && drag.moved < 6 && pointers.size === 0) identify(e.clientX, e.clientY);
  if (!pointers.size) drag = null;
};
canvas.addEventListener('pointerup', end);
canvas.addEventListener('pointercancel', (e) => { pointers.delete(e.pointerId); drag = null; });
canvas.addEventListener('wheel', (e) => {
  if (!root.classList.contains('is-exploring') && !e.ctrlKey) return;
  e.preventDefault();
  sky.set({ fov: sky.state.fov * Math.exp(e.deltaY * 0.0012) });
}, { passive: false });
canvas.addEventListener('keydown', (e) => {
  const st = sky.state;
  const step = st.fov / 18;
  const map = { ArrowLeft: { az: st.az - step }, ArrowRight: { az: st.az + step }, ArrowUp: { alt: st.alt + step }, ArrowDown: { alt: st.alt - step }, '+': { fov: st.fov / 1.2 }, '=': { fov: st.fov / 1.2 }, '-': { fov: st.fov * 1.2 } };
  if (map[e.key]) { e.preventDefault(); sky.set(map[e.key]); interacted = true; }
  if (e.key === 'Escape' && root.classList.contains('is-exploring')) explore(false);
});

const reticle = $('.sky__reticle');
function hover(e) {
  if (coarse || !sky) return;
  const r = canvas.getBoundingClientRect();
  const h = sky.unproject(e.clientX - r.left, e.clientY - r.top);
  const { alt, az } = altAzFromVec(h);
  reticle.style.transform = `translate3d(${e.clientX - r.left}px, ${e.clientY - r.top}px, 0)`;
  reticle.dataset.text = `ALT ${alt.toFixed(1)}°  AZ ${az.toFixed(1)}° ${compass(az)}`;
}
canvas.addEventListener('pointerleave', () => (reticle.dataset.text = ''));

function identify(cx, cy) {
  const r = canvas.getBoundingClientRect();
  const x = cx - r.left, y = cy - r.top;
  const F = sky.frame;
  let best = null;
  const consider = (d2, obj) => { if (d2 < (best?.d2 ?? 26 * 26)) best = { d2, ...obj }; };
  const check = (h, obj) => {
    const p = sky.project(norm(h));
    if (p && altAzFromVec(h).alt > 0) consider((p.px[0] - x) ** 2 + (p.px[1] - y) ** 2, { ...obj, h });
  };
  if (F.moon.alt > 0) check(F.moonH, { kind: 'moon' });
  for (const p of F.planets) if (p.mag < F.lim) check(p.h, { kind: 'planet', p });
  for (let i = 0; i < sky.starCount; i++) {
    const m = sky.starMag(i);
    if (m > Math.min(F.lim, 5.5)) break;
    const h = sky.starHorizontal(i);
    const p = sky.project(h);
    if (!p) continue;
    const d2 = (p.px[0] - x) ** 2 + (p.px[1] - y) ** 2 - (5 - m) * 12; // favour bright stars
    if (d2 < (best?.d2 ?? 26 * 26) && altAzFromVec(h).alt > 0) best = { d2, kind: 'star', i, h };
  }
  if (!best) return hideCard();
  showCard(best, x, y);
}

function showCard(o, x, y) {
  const F = sky.frame;
  const { alt, az } = altAzFromVec(o.h);
  const where = `${alt.toFixed(0)}° up, towards ${compass(az)}`;
  let title, sub, rows;
  if (o.kind === 'moon') {
    const m = F.moon;
    title = 'The Moon';
    sub = `${m.phaseName} · ${Math.round(m.illum * 100)}% lit`;
    rows = [['Distance', `${Math.round(m.distKm).toLocaleString('en-GB')} km`], ['Rises', hm(night.moonrise)], ['Sets', hm(night.moonset)], ['Where', where]];
  } else if (o.kind === 'planet') {
    const p = o.p;
    const minutes = p.delta * 8.317;
    title = p.name;
    sub = `Planet · magnitude ${p.mag.toFixed(1)}`;
    rows = [['Distance', `${(p.delta * 149.6).toFixed(0)} million km`], ['Light time', minutes < 90 ? `${minutes.toFixed(0)} minutes` : `${(minutes / 60).toFixed(1)} hours`], ['Where', where], ['Twinkles?', 'No. Planets shine steadily']];
  } else {
    const meta = skyData.meta[o.i];
    const name = skyData.names.find((n) => n.i === o.i)?.n;
    const bv = sky.starBv(o.i);
    const k = bvToKelvin(bv);
    title = name || meta?.[1] || `Star HR ${meta?.[0] ?? ''}`.trim();
    sub = name && meta?.[1] ? meta[1] : 'Catalogued star';
    rows = [['Magnitude', sky.starMag(o.i).toFixed(2)], ['Surface', `about ${(Math.round(k / 100) * 100).toLocaleString('en-GB')} K · ${k > 9000 ? 'blue-white' : k > 7000 ? 'white' : k > 5500 ? 'yellow-white' : k > 4500 ? 'orange' : 'red-orange'}`], ...(meta?.[2] ? [['Spectral type', meta[2]]] : []), ['Where', where]];
  }
  card.innerHTML = `<button class="sky__card-x" type="button" aria-label="Close">×</button><p class="eyebrow">${o.kind === 'star' ? 'Star' : o.kind === 'planet' ? 'Planet' : 'Moon'}</p><h3>${title}</h3><p class="sky__card-sub">${sub}</p><dl>${rows.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('')}</dl>`;
  card.hidden = false;
  const w = root.clientWidth;
  if (w > 700) {
    card.style.left = `${Math.min(Math.max(x + 22, 12), w - 300)}px`;
    card.style.top = `${Math.min(Math.max(y - 40, 80), root.clientHeight - 320)}px`;
  } else card.style.left = card.style.top = '';
  card.querySelector('.sky__card-x').addEventListener('click', hideCard);
  live.textContent = `${title}. ${sub}. ${where}.`;
}
function hideCard() { card.hidden = true; }

// --- toolbar ---------------------------------------------------------------------
const toggle = (btn, fn) => btn.addEventListener('click', () => {
  const on = btn.getAttribute('aria-pressed') !== 'true';
  btn.setAttribute('aria-pressed', String(on));
  fn(on);
});
toggle($('#sky-lines'), (on) => sky?.set({ lines: on }));
toggle($('#sky-names'), (on) => { root.dataset.names = on ? 'on' : 'off'; sky?.set({}); });
$('#sky-zoom-in').addEventListener('click', () => sky?.set({ fov: sky.state.fov / 1.25 }));
$('#sky-zoom-out').addEventListener('click', () => sky?.set({ fov: sky.state.fov * 1.25 }));
const exploreBtn = $('#sky-explore');
function explore(on) {
  root.classList.toggle('is-exploring', on);
  document.documentElement.classList.toggle('lock', on);
  exploreBtn.setAttribute('aria-pressed', String(on));
  exploreBtn.querySelector('span').textContent = on ? 'Close' : 'Full screen';
  if (on) canvas.focus();
  requestAnimationFrame(() => sky?.set({}));
}
exploreBtn.addEventListener('click', () => explore(!root.classList.contains('is-exploring')));
addEventListener('umbrafell:red', (e) => sky?.set({ red: e.detail }));

// --- boot --------------------------------------------------------------------------
fillSelect();
setPlace(place, true);
// Visitors who already allowed location get their exact sky; nobody is asked on load.
if (place.id === 'near' || place.id === 'here') {
  navigator.permissions?.query({ name: 'geolocation' })
    .then((s) => s.state === 'granted' && locate().then((p) => setPlace(p)))
    .catch(() => {});
}

async function boot() {
  try {
    const [bin, data] = await Promise.all([
      fetch(`${base}data/stars.bin`).then((r) => r.arrayBuffer()),
      fetch(`${base}data/sky.json`).then((r) => r.json()),
    ]);
    skyData = data;
    sky = createSky(canvas, { stars: new Int16Array(bin), sky: data, reducedMotion: reduced, lowPower: coarse });
    if (!sky) throw new Error('WebGL 2 is not available');
    await sky.ready;
    if (import.meta.env.DEV) window.__sky = sky;
    sky.set({ lat: place.lat, lon: place.lon, dome: !!place.dome, red: document.documentElement.hasAttribute('data-red'), time: sky.state.time, fov: innerWidth < 700 ? 112 : 100, alt: innerWidth < 700 ? 34 : 26 });
    goTo(live$ ? Date.now() : night.from + range.value * 60000, live$);
    buildLabels();
    sky.onFrame(placeLabels);
    root.classList.add('is-ready');
    describe();
    // only animate while the hero is on screen
    new IntersectionObserver(([e]) => (e.isIntersecting ? sky.start() : sky.stop())).observe(root);
    if (reduced) sky.renderOnce();
    // a slow drift until someone touches it
    if (!reduced) {
      let last = performance.now();
      const drift = (t) => {
        if (!interacted && sky.state.running) sky.set({ az: sky.state.az + (t - last) * 0.0012 });
        last = t;
        if (!interacted) requestAnimationFrame(drift);
      };
      setTimeout(() => requestAnimationFrame(drift), 3500);
    }
  } catch (err) {
    root.classList.add('no-gl');
    note.textContent = `The live sky needs WebGL 2 (${err.message}). Everything else on this page still works.`;
  }
}
// let the headline paint first
if ('requestIdleCallback' in window) requestIdleCallback(boot, { timeout: 1200 });
else setTimeout(boot, 200);

function describe() {
  const F = sky.frame;
  const up = F.planets.filter((p) => altAzFromVec(p.h).alt > 5 && p.mag < 5).map((p) => p.name);
  live.textContent = `Sky over ${place.label} for ${readout.textContent}. ${F.moon.alt > 0 ? `The Moon is up, ${Math.round(F.moon.illum * 100)}% lit.` : 'The Moon is below the horizon.'} ${up.length ? `Planets above the horizon: ${up.join(', ')}.` : ''}`;
}
addEventListener('umbrafell:place', () => sky && setTimeout(describe, 50));

function mulVec(m, v) {
  return [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
}
function norm(v) {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}
