// Home page: "Tonight" for the chosen place and "Seven nights" at Umbrafell.
import { nightInfo, darkWindow, planetPositions, altAz } from '../lib/astro.js';
import { SITE, forecastUrl, parseHourly, assessNight, assessNights, targetsAt, fmtTime } from '../lib/clearsky.js';
import { loadPlace } from '../lib/places.js';
import { moonSvg, dateKey, compass, cloudBars, getJSON, esc } from '../lib/ui.js';

const base = import.meta.env.BASE_URL;
const $ = (s) => document.querySelector(s);
const forecastCache = new Map();

async function forecastFor(lat, lon) {
  const key = `${lat.toFixed(2)},${lon.toFixed(2)}`;
  if (!forecastCache.has(key)) forecastCache.set(key, getJSON(forecastUrl(lat, lon)).then(parseHourly));
  return forecastCache.get(key);
}

// --- Tonight --------------------------------------------------------------------------
async function renderTonight(place) {
  const tz = place.tz;
  const now = Date.now();
  const info = nightInfo(now, place.lat, place.lon);
  const win = darkWindow(info);
  const t = (ms) => (ms ? fmtTime(ms, tz) : '—');
  $('#tn-date').textContent = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: tz }).format(info.start + 8 * 3600000);
  const rows = [
    ['Sunset', info.sunset, 'The Sun goes down'],
    ['Civil dusk', info.civilDusk, 'Brightest stars and planets appear'],
    ['Nautical dusk', info.nauticalDusk, 'The horizon disappears'],
    ['Full darkness', info.astroDusk, 'The Milky Way is at its best'],
    ['Moonrise', info.moonrise, `${Math.round(info.moon.illum * 100)}% lit`],
    ['Moonset', info.moonset, ''],
    ['Darkness ends', info.astroDawn, 'First hint of dawn'],
    ['Sunrise', info.sunrise, ''],
  ].filter(([, ms]) => ms).sort((a, b) => a[1] - b[1]);
  $('#tn-events').innerHTML = rows.map(([n, ms, d]) => `<li><time class="mono">${t(ms)}</time><span><b>${n}</b>${d ? `<small>${d}</small>` : ''}</span></li>`).join('')
    || '<li><span><b>No sunset or darkness tonight at this latitude.</b></span></li>';

  const m = info.moon;
  $('#tn-moon').innerHTML = `${moonSvg(m.illum, m.waxing, 132, place.lat < 0)}<div><p class="h3">${m.phaseName}</p><p class="mono">${Math.round(m.illum * 100)}% lit · ${m.age.toFixed(1)} days old</p><p class="mono">Rises ${t(info.moonrise)} · Sets ${t(info.moonset)}</p></div>`;

  // planets: best moment in the dark (Sun below -12) above 10 degrees
  const planets = [];
  if (info.nauticalDusk && info.nauticalDawn) {
    const best = {};
    for (let ms = info.nauticalDusk; ms <= info.nauticalDawn; ms += 20 * 60000) {
      for (const p of planetPositions(ms)) {
        if (p.mag > 6) continue;
        const aa = altAz(p.ra, p.dec, ms, place.lat, place.lon);
        if (aa.alt > 10 && (!best[p.name] || aa.alt > best[p.name].alt)) best[p.name] = { ...aa, ms, mag: p.mag };
      }
    }
    for (const [name, b] of Object.entries(best)) planets.push({ name, ...b });
    planets.sort((a, b) => a.mag - b.mag);
  }
  $('#tn-planets').innerHTML = planets.length
    ? planets.map((p) => `<li><b>${p.name}</b><span class="mono">best ${t(p.ms)} · ${Math.round(p.alt)}° up in the ${compass(p.az)} · mag ${p.mag.toFixed(1)}</span></li>`).join('')
    : '<li><span>No bright planets are well placed in the dark hours tonight.</span></li>';

  const mid = win ? (win.from + win.to) / 2 : now;
  const targets = targetsAt(Math.max(mid - 2 * 3600000, win?.from ?? now), place.lat, place.lon, 35).slice(0, 5);
  $('#tn-targets').innerHTML = targets.map((x) => `<li><b>${esc(x.name)}</b><span class="mono">${x.id} · ${Math.round(x.alt)}° up</span></li>`).join('') || '<li><span>Nothing from our list is high tonight.</span></li>';

  const clouds = $('#tn-clouds');
  clouds.innerHTML = '<p class="sample-note">Fetching the cloud forecast…</p>';
  try {
    const hourly = await forecastFor(place.lat, place.lon);
    const a = assessNight(now, hourly, place.lat, place.lon);
    clouds.innerHTML = `<p class="tn-verdict"><span class="num">${a.covered ? Math.round(100 - a.meanCloud) : '–'}%</span> clear sky on average in the dark hours · <b>${a.verdict}</b></p>${cloudBars(a.hours, tz)}<p class="sample-note">Live forecast from Open-Meteo for ${place.lat.toFixed(2)}, ${place.lon.toFixed(2)}. Bars show cloud cover each dark hour; red ones are clear enough to observe.</p>`;
  } catch {
    clouds.innerHTML = '<p class="sample-note">The cloud forecast could not be loaded just now. The sky times above are computed in your browser and still correct.</p>';
  }
}

// --- Seven nights at Umbrafell ------------------------------------------------------------
async function renderForecast() {
  const list = $('#fc-list');
  try {
    const hourly = await forecastFor(SITE.lat, SITE.lon);
    const nights = assessNights(hourly, SITE.lat, SITE.lon, 7).filter((n) => n.covered > 0);
    const bestScore = Math.max(...nights.map((n) => n.score['first-light']));
    list.innerHTML = nights.map((n, i) => {
      const evening = n.night + 6 * 3600000;
      const label = i === 0 ? 'Tonight' : new Intl.DateTimeFormat('en-GB', { weekday: 'long', timeZone: SITE.tz }).format(evening);
      const date = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: SITE.tz }).format(evening);
      const best = n.score['first-light'] === bestScore && bestScore > 0;
      const m = n.info.moon;
      return `<li class="night${best ? ' is-best' : ''}">
        <div class="night__head"><p class="night__day">${label}<small>${date}</small></p>${best ? '<span class="chip chip--red">Best night</span>' : `<span class="chip">${n.verdict}</span>`}</div>
        <p class="night__big"><span class="num">${n.clearHours}</span><small>clear dark hours of ${n.covered}</small></p>
        ${cloudBars(n.hours, SITE.tz)}
        <div class="night__moon">${moonSvg(m.illum, m.waxing, 28)}<span class="mono">Moon ${Math.round(m.illum * 100)}% · ${n.moonUpFrac > 0.5 ? 'up most of the night' : n.moonUpFrac > 0 ? 'up for part of it' : 'down all night'}</span></div>
        <a class="night__book" href="${base}book/?night=${dateKey(evening, SITE.tz)}">Book this night <span aria-hidden="true">→</span></a>
      </li>`;
    }).join('');
    $('#fc-updated').textContent = `Live forecast from Open-Meteo, fetched ${fmtTime(Date.now(), SITE.tz)} UK time. Clear means cloud at or under 30% and rain chance at or under 20%.`;
  } catch {
    list.innerHTML = '<li class="night"><p>The forecast service did not answer. Please try again in a minute.</p></li>';
  }
}

const start = () => {
  renderTonight(loadPlace());
  renderForecast();
};
addEventListener('umbrafell:place', (e) => renderTonight(e.detail));
if (document.readyState === 'loading') addEventListener('DOMContentLoaded', start);
else start();
