// Booking flow: session -> night (ranked by the live forecast and the Moon) -> details -> sky ticket + .ics.
// Everything stays in the page: nothing is stored or sent.
import { horizonMatrix, lst, precessionMatrix, mulMat3, mulMat3Vec, moonTopo, planetPositions, altAz, DEG } from '../lib/astro.js';
import { SITE, forecastUrl, parseHourly, assessNights, targetsAt, fmtTime, fmtDay } from '../lib/clearsky.js';
import { SESSIONS, sessionById, sampleSeats } from '../lib/sessions.js';
import { moonSvg, dateKey, getJSON, esc, cloudBars } from '../lib/ui.js';
import { buildIcs } from '../lib/ics.js';
import { bvToRgb } from './sky-gl.js';

const base = import.meta.env.BASE_URL;
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const tz = SITE.tz;
const HOUR = 3600000, MIN = 60000;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const params = new URLSearchParams(location.search);
const gbp = (n) => `£${n.toLocaleString('en-GB')}`;

const st = {
  step: 1,
  session: sessionById(params.get('session')) || SESSIONS[0],
  wanted: params.get('night'),
  raw: null, forecast: 'loading', list: [], night: null,
  sort: 'sky', guests: 2, ref: null,
};
$(`input[name="session"][value="${st.session.id}"]`).checked = true;

// --- nights ------------------------------------------------------------------------
getJSON(forecastUrl(SITE.lat, SITE.lon)).then(parseHourly)
  .then((h) => { st.forecast = 'ok'; return h; })
  .catch(() => { st.forecast = 'fail'; return []; })
  .then((hourly) => {
    // a night already under way can't be booked: look eight nights ahead and keep the next seven that start later
    const soon = Date.now() + 30 * MIN;
    st.raw = assessNights(hourly, SITE.lat, SITE.lon, 8).filter((a) => nightFor(a, st.session).start > soon).slice(0, 7);
    renderNights();
  });

function nightFor(a, s) {
  const evening = a.night + 6 * HOUR;
  const key = dateKey(evening, tz);
  const dark = a.window ? a.window.from : a.info.sunset + 90 * MIN;
  const start = Math.ceil((dark + s.startOffset * MIN) / (15 * MIN)) * 15 * MIN;
  return { a, key, evening, start, end: start + s.minutes * MIN, score: a.covered ? a.score[s.id] : null, seats: sampleSeats(s, key) };
}

function renderNights() {
  if (!st.raw) return;
  const s = st.session;
  const all = st.raw.map((a) => nightFor(a, s));
  const open = all.filter((n) => n.seats > 0 && n.score !== null);
  const bestKey = open.length ? open.reduce((x, y) => (y.score > x.score ? y : x)).key : null;
  st.list = st.sort === 'sky' && st.forecast === 'ok'
    ? [...all].sort((x, y) => (y.seats > 0) - (x.seats > 0) || (y.score ?? -1) - (x.score ?? -1) || x.start - y.start)
    : all;
  // keep the choice if it still exists for this session, else take ?night= or the best night
  const keep = st.night && all.find((n) => n.key === st.night.key && n.seats > 0);
  const wanted = st.wanted && all.find((n) => n.key === st.wanted && n.seats > 0);
  st.night = keep || wanted || all.find((n) => n.key === bestKey) || null;
  st.wanted = null;

  $('#nights').innerHTML = st.list.map((n, i) => {
    const m = n.a.info.moon;
    const full = n.seats === 0;
    const day = new Intl.DateTimeFormat('en-GB', { weekday: 'long', timeZone: tz }).format(n.evening);
    const date = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: tz }).format(n.evening);
    const moonUp = n.a.moonUpFrac > 0.5 ? 'up most of the night' : n.a.moonUpFrac > 0 ? 'up for part of it' : 'down in the dark hours';
    const why = n.score === null ? 'No forecast for this night yet' : `${n.a.clearHours} of ${n.a.covered} dark hours clear`;
    return `<li style="--i:${i}"><label class="nt${full ? ' is-full' : ''}${n.key === bestKey ? ' is-best' : ''}">
      <input type="radio" name="night" value="${n.key}"${full ? ' disabled' : ''}${st.night && st.night.key === n.key ? ' checked' : ''} />
      <span class="nt__day"><b>${day}</b><small class="mono">${date} · starts ${fmtTime(n.start, tz)}</small></span>
      <span class="nt__score"><span class="num">${n.score ?? '–'}</span><small>sky score</small></span>
      <span class="nt__bars">${cloudBars(n.a.hours, tz)}<small>${why}</small></span>
      <span class="nt__moon">${moonSvg(m.illum, m.waxing, 26)}<small class="mono">Moon ${Math.round(m.illum * 100)}%<br />${moonUp}</small></span>
      <span class="nt__tag">${full ? '<span class="chip">Full</span>' : n.key === bestKey ? '<span class="chip chip--red">Best sky</span>' : `<span class="mono nt__seats">${n.seats} seat${n.seats === 1 ? '' : 's'} left</span>`}</span>
    </label></li>`;
  }).join('');
  $('#nights-note').textContent = st.forecast === 'ok'
    ? `Ranked for ${s.name}: the share of dark hours forecast clear (Open-Meteo, live), weighted by the Moon. ${s.id === 'moon-planets' ? 'This session wants the Moon up.' : 'Moonlight costs points.'} Seats are sample data.`
    : 'The forecast service did not answer, so nights are listed by date without a sky score. Seats are sample data.';
  syncGuests();
  summary();
}

$('#nights').addEventListener('change', (e) => {
  st.night = st.list.find((n) => n.key === e.target.value);
  $('#night-err').hidden = true;
  syncGuests();
  summary();
});
$$('.seg__b').forEach((b) => b.addEventListener('click', () => {
  st.sort = b.dataset.sort;
  $$('.seg__b').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  renderNights();
}));
$$('input[name="session"]').forEach((r) => r.addEventListener('change', () => {
  st.session = sessionById(r.value);
  renderNights();
  summary();
}));

// --- guests --------------------------------------------------------------------------
const maxGuests = () => Math.max(1, Math.min(st.session.guests, st.night ? st.night.seats : st.session.guests, 6));
function syncGuests() {
  st.guests = Math.min(Math.max(1, st.guests), maxGuests());
  $('#f-guests').textContent = st.guests;
  $('#guests-max').textContent = `up to ${maxGuests()} on this night`;
  $('[data-guests="-1"]').disabled = st.guests <= 1;
  $('[data-guests="1"]').disabled = st.guests >= maxGuests();
}
$$('[data-guests]').forEach((b) => b.addEventListener('click', () => {
  st.guests += +b.dataset.guests;
  syncGuests();
  summary();
}));

// --- summary -------------------------------------------------------------------------
function summary() {
  const s = st.session, n = st.night;
  $('#sum-session').textContent = s.name;
  $('#sum-night').textContent = n ? fmtDay(n.evening, tz) : '—';
  $('#sum-time').textContent = n ? `${fmtTime(n.start, tz)}–${fmtTime(n.end, tz)}` : '—';
  $('#sum-sky').textContent = n ? (n.score === null ? 'no forecast yet' : `${n.score}/100 · ${n.a.verdict.toLowerCase()}`) : '—';
  $('#sum-guests').textContent = st.guests;
  $('#sum-total').textContent = gbp(s.price * (s.id === 'astrophoto' ? 1 : st.guests));
}

// --- steps ---------------------------------------------------------------------------
function go(n) {
  if (n === 3 && !st.night) {
    $('#night-err').hidden = false;
    $('#nights input:not(:disabled)')?.focus();
    return;
  }
  st.step = n;
  $$('.step').forEach((el) => { el.hidden = el.id !== `step-${n}`; });
  $$('#steps li').forEach((li) => {
    const k = +li.dataset.step;
    li.toggleAttribute('data-done', k < n);
    if (k === n) li.setAttribute('aria-current', 'step');
    else li.removeAttribute('aria-current');
  });
  $('#steps').scrollIntoView({ block: 'start', behavior: reduced ? 'auto' : 'smooth' });
  $(`#s${n}-h`).focus({ preventScroll: true });
}
$$('[data-go]').forEach((b) => b.addEventListener('click', () => {
  if (b.hasAttribute('data-reset')) {
    $('#details').reset();
    $$('#details [aria-invalid]').forEach((el) => el.removeAttribute('aria-invalid'));
    $$('#details .field__err').forEach((el) => { el.hidden = true; });
  }
  go(+b.dataset.go);
}));

// --- details -------------------------------------------------------------------------
function flag(input, errId, bad) {
  if (bad) input.setAttribute('aria-invalid', 'true');
  else input.removeAttribute('aria-invalid');
  $(`#${errId}`).hidden = !bad;
  return bad;
}
$('#details').addEventListener('submit', (e) => {
  e.preventDefault();
  const name = $('#f-name'), email = $('#f-email'), red = $('#f-red');
  const bad = [
    flag(name, 'e-name', name.value.trim().length < 2) && name,
    flag(email, 'e-email', !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.value.trim())) && email,
    flag(red, 'e-red', !red.checked) && red,
  ].filter(Boolean);
  if (bad.length) { bad[0].focus(); return; }
  confirmBooking();
});

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
function confirmBooking() {
  const s = st.session, n = st.night;
  st.ref = `UMB-${Array.from(crypto.getRandomValues(new Uint8Array(5)), (b) => ALPHABET[b % ALPHABET.length]).join('')}`;
  const moon = moonTopo(n.start, SITE.lat, SITE.lon);
  const see = targetsAt(n.start + (s.minutes / 2) * MIN, SITE.lat, SITE.lon, 30).slice(0, 3).map((t) => t.name);
  $('#t-admit').textContent = `Admit ${st.guests} · ${$('#f-name').value.trim()}`;
  $('#t-session').textContent = s.name;
  $('#t-night').textContent = fmtDay(n.evening, tz);
  $('#t-time').textContent = `${fmtTime(n.start, tz)}–${fmtTime(n.end, tz)} UK time`;
  $('#t-moon').textContent = `${Math.round(moon.illum * 100)}% lit, ${moon.alt > 0 ? `${Math.round(moon.alt)}° up` : 'below the horizon'} at the start`;
  $('#t-see').textContent = see.length ? see.join(', ') : 'Ask your guide on the night';
  $('#t-ref').textContent = st.ref;
  $('#chart-cap').textContent = `The sky at ${fmtTime(n.start, tz)}. North at the top, east on the left, as if held above your head.`;
  go(4);
  drawChart(n.start).catch(() => { $('#chart-cap').textContent = 'The star chart could not load.'; });
}

$('#ics').addEventListener('click', () => {
  const s = st.session, n = st.night;
  const text = buildIcs({
    uid: `${st.ref}-${n.key}@yuki638.github.io`,
    start: n.start, end: n.end,
    summary: `${s.name} at Umbrafell Observatory (sample)`,
    description: `Sample booking ${st.ref} for ${st.guests}. ${s.blurb}\n\nUmbrafell is a fictional observatory, a Yuki Works concept: nothing was booked or charged.`,
    location: 'Umbrafell Observatory (fictional), 54.65° N 2.35° W',
    url: new URL(`${base}book/`, location.href).href,
    geo: [SITE.lat, SITE.lon],
  });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/calendar;charset=utf-8' }));
  a.download = `umbrafell-${n.key}.ics`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
});

// --- sky ticket: planisphere of the sky at the session start ------------------------
let starData = null;
const loadStars = () => (starData ??= Promise.all([
  fetch(`${base}data/stars.bin`).then((r) => r.arrayBuffer()),
  fetch(`${base}data/sky.json`).then((r) => r.json()),
]).then(([b, j]) => ({ s: new Int16Array(b), j })));

async function drawChart(ms) {
  const cv = $('#chart');
  const ctx = cv.getContext('2d');
  const dpr = Math.min(devicePixelRatio || 1, 2);
  const S = (cv.width = cv.height = Math.round((cv.clientWidth || 520) * dpr));
  const c = S / 2, R = S / 2 - 30 * dpr;
  const redMode = document.documentElement.hasAttribute('data-red');
  const ink = redMode ? '255,116,102' : '237,231,218';
  const { s, j } = await loadStars();
  const toHor = mulMat3(horizonMatrix(lst(ms, SITE.lon), SITE.lat), precessionMatrix(ms));
  // stereographic from the zenith: horizon on the rim, east on the left when north is up
  const xy = (h) => { const k = R / (1 + h[2]); return [c - h[0] * k, c - h[1] * k]; };
  const hFromAltAz = (alt, az) => [Math.cos(alt * DEG) * Math.sin(az * DEG), Math.cos(alt * DEG) * Math.cos(az * DEG), Math.sin(alt * DEG)];

  ctx.clearRect(0, 0, S, S);
  const g = ctx.createRadialGradient(c, c, 0, c, c, R);
  g.addColorStop(0, '#0e1426');
  g.addColorStop(1, '#04060d');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(c, c, R, 0, Math.PI * 2); ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.strokeStyle = `rgba(${ink},0.09)`;
  ctx.setLineDash([2 * dpr, 5 * dpr]);
  for (const alt of [30, 60]) { ctx.beginPath(); ctx.arc(c, c, R * Math.tan(((90 - alt) * DEG) / 2), 0, Math.PI * 2); ctx.stroke(); }
  ctx.setLineDash([]);

  const n = s.length / 5;
  const P = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const h = mulMat3Vec(toHor, [s[i * 5] / 32767, s[i * 5 + 1] / 32767, s[i * 5 + 2] / 32767]);
    const [x, y] = xy(h);
    P[i * 3] = x; P[i * 3 + 1] = y; P[i * 3 + 2] = h[2];
  }
  ctx.strokeStyle = redMode ? 'rgba(255,90,70,0.32)' : 'rgba(150,170,230,0.34)';
  ctx.lineWidth = dpr;
  ctx.beginPath();
  for (let k = 0; k < j.lines.length; k += 2) {
    const a = j.lines[k], b = j.lines[k + 1];
    if (P[a * 3 + 2] < -0.05 || P[b * 3 + 2] < -0.05) continue;
    ctx.moveTo(P[a * 3], P[a * 3 + 1]);
    ctx.lineTo(P[b * 3], P[b * 3 + 1]);
  }
  ctx.stroke();
  for (let i = 0; i < n; i++) {
    const mag = s[i * 5 + 3] / 100;
    if (mag > 5.2) break; // sorted bright to faint
    if (P[i * 3 + 2] < 0) continue;
    const rgb = redMode ? [1, 0.35, 0.3] : bvToRgb(s[i * 5 + 4] / 100);
    const col = rgb.map((v) => Math.round(160 + 95 * v)).join(',');
    const r = Math.max(0.55, (5.5 - mag) * 0.62) * dpr;
    ctx.fillStyle = `rgba(${col},${Math.min(1, 0.45 + (5.2 - mag) * 0.14)})`;
    ctx.shadowColor = `rgba(${col},0.8)`;
    ctx.shadowBlur = mag < 1.5 ? 8 * dpr : 0;
    ctx.beginPath(); ctx.arc(P[i * 3], P[i * 3 + 1], r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.shadowBlur = 0;
  ctx.font = `500 ${10 * dpr}px "JetBrains Mono Variable", monospace`;
  ctx.textBaseline = 'middle';
  for (const p of planetPositions(ms)) {
    if (p.mag > 3) continue;
    const aa = altAz(p.ra, p.dec, ms, SITE.lat, SITE.lon);
    if (aa.alt < 2) continue;
    const [x, y] = xy(hFromAltAz(aa.alt, aa.az));
    ctx.strokeStyle = `rgba(${redMode ? '255,116,102' : '243,231,196'},0.85)`;
    ctx.beginPath(); ctx.arc(x, y, 5 * dpr, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = ctx.strokeStyle;
    ctx.beginPath(); ctx.arc(x, y, 1.6 * dpr, 0, Math.PI * 2); ctx.fill();
    ctx.fillText(p.name.toUpperCase(), x + 9 * dpr, y);
  }
  const moon = moonTopo(ms, SITE.lat, SITE.lon);
  if (moon.alt > 0) {
    const [x, y] = xy(hFromAltAz(moon.alt, moon.az));
    ctx.fillStyle = redMode ? 'rgba(255,116,102,0.95)' : 'rgba(243,231,196,0.95)';
    ctx.shadowColor = ctx.fillStyle;
    ctx.shadowBlur = 18 * dpr;
    ctx.beginPath(); ctx.arc(x, y, 7 * dpr, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillText('MOON', x + 12 * dpr, y);
  }
  ctx.restore();

  ctx.strokeStyle = `rgba(${ink},0.4)`;
  ctx.lineWidth = dpr;
  ctx.beginPath(); ctx.arc(c, c, R, 0, Math.PI * 2); ctx.stroke();
  for (let az = 0; az < 360; az += 15) {
    const a = az * DEG, l = az % 90 ? 4 : 9;
    ctx.beginPath();
    ctx.moveTo(c - Math.sin(a) * R, c - Math.cos(a) * R);
    ctx.lineTo(c - Math.sin(a) * (R + l * dpr), c - Math.cos(a) * (R + l * dpr));
    ctx.stroke();
  }
  ctx.font = `500 ${11 * dpr}px "JetBrains Mono Variable", monospace`;
  ctx.textAlign = 'center';
  for (const [t, az] of [['N', 0], ['E', 90], ['S', 180], ['W', 270]]) {
    const a = az * DEG;
    ctx.fillStyle = t === 'N' ? '#ff4b3e' : `rgba(${ink},0.75)`;
    ctx.fillText(t, c - Math.sin(a) * (R + 20 * dpr), c - Math.cos(a) * (R + 20 * dpr));
  }
}

// --- boot ----------------------------------------------------------------------------
summary();
syncGuests();
if (params.get('session') || params.get('night')) go(2);
