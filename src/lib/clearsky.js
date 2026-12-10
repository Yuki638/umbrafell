// Night assessment shared by the website, the GitHub Action and the n8n workflow:
// cloud cover from Open-Meteo, darkness and the Moon from astro.js.
import { nightInfo, darkWindow, nightWindowStart, moonTopo, altAzJ2000 } from './astro.js';
import { TARGETS } from './figures.js';

export const SITE = { name: 'Umbrafell Observatory', lat: 54.65, lon: -2.35, tz: 'Europe/London' };
export const RULE = { maxCloud: 30, maxRainChance: 20, minClearRun: 3 };
const HOUR = 3600000;

export function forecastUrl(lat, lon, days = 8) {
  const q = new URLSearchParams({
    latitude: lat.toFixed(2),
    longitude: lon.toFixed(2),
    hourly: 'cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,precipitation_probability',
    timezone: 'GMT',
    forecast_days: String(days),
  });
  return `https://api.open-meteo.com/v1/forecast?${q}`;
}

/** Open-Meteo JSON (timezone=GMT) -> [{ t, cloud, low, mid, high, rain }] */
export function parseHourly(json) {
  const h = json?.hourly;
  if (!h?.time?.length) throw new Error('No hourly forecast in response');
  return h.time.map((s, i) => ({
    t: Date.parse(s.endsWith('Z') ? s : `${s}Z`),
    cloud: h.cloud_cover[i],
    low: h.cloud_cover_low?.[i] ?? null,
    mid: h.cloud_cover_mid?.[i] ?? null,
    high: h.cloud_cover_high?.[i] ?? null,
    rain: h.precipitation_probability?.[i] ?? 0,
  })).filter((x) => Number.isFinite(x.t) && Number.isFinite(x.cloud));
}

const isClear = (h) => h.cloud <= RULE.maxCloud && (h.rain ?? 0) <= RULE.maxRainChance;

/** Everything needed to rank one night or decide on an alert. */
export function assessNight(ms, hourly, lat, lon) {
  const info = nightInfo(ms, lat, lon);
  const win = darkWindow(info);
  const byHour = new Map(hourly.map((h) => [Math.floor(h.t / HOUR), h]));
  const hours = [];
  if (win) {
    for (let t = Math.ceil(win.from / HOUR) * HOUR; t < win.to; t += HOUR) {
      const f = byHour.get(t / HOUR);
      if (!f) continue;
      const m = moonTopo(t, lat, lon);
      hours.push({ ...f, t, clear: isClear(f), moonAlt: m.alt });
    }
  }
  const darkHours = win ? (win.to - win.from) / HOUR : 0;
  let run = 0, best = 0, runStart = null, bestRun = null;
  for (const h of hours) {
    if (h.clear) {
      if (!run) runStart = h.t;
      run++;
      if (run > best) [best, bestRun] = [run, { from: Math.max(runStart, win.from), to: Math.min(h.t + HOUR, win.to) }];
    } else run = 0;
  }
  const clearHours = hours.filter((h) => h.clear).length;
  const covered = hours.length;
  const meanCloud = covered ? hours.reduce((s, h) => s + h.cloud, 0) / covered : null;
  const moonUpFrac = covered ? hours.filter((h) => h.moonAlt > 0).length / covered : 0;
  const illum = info.moon.illum;
  const clearFrac = covered ? clearHours / covered : 0;
  const moonDark = 1 - illum * moonUpFrac;
  const moonGood = moonUpFrac > 0 ? moonUpFrac * (1 - Math.min(1, Math.abs(illum - 0.55) / 0.55)) : 0;
  const score = {
    'first-light': Math.round(100 * clearFrac * (0.85 + 0.15 * moonDark)),
    'deep-sky': Math.round(100 * clearFrac * (0.25 + 0.75 * moonDark)),
    'moon-planets': Math.round(100 * clearFrac * (0.35 + 0.65 * moonGood)),
    astrophoto: Math.round(100 * clearFrac * (0.2 + 0.8 * moonDark)),
  };
  const alert = covered > 0 && best >= RULE.minClearRun;
  const verdict = !covered ? 'No forecast yet'
    : clearFrac >= 0.8 ? 'Excellent'
    : best >= RULE.minClearRun ? 'Good'
    : clearHours >= 1 ? 'Patchy' : 'Cloudy';
  return { night: info.start, info, window: win, darkHours, hours, covered, clearHours, longestClear: best, bestRun, meanCloud, clearFrac, moonUpFrac, illum, moonDark, score, alert, verdict };
}

/** Assess the next `count` nights starting with tonight. */
export function assessNights(hourly, lat, lon, count = 7, from = Date.now()) {
  const first = nightWindowStart(from, lon);
  return Array.from({ length: count }, (_, i) => assessNight(first + i * 86400000 + 3 * HOUR, hourly, lat, lon));
}

/** Showpiece targets above minAlt degrees at a time, highest first. */
export function targetsAt(ms, lat, lon, minAlt = 30) {
  return TARGETS.map((t) => ({ ...t, ...altAzJ2000(t.ra, t.dec, ms, lat, lon) }))
    .filter((t) => t.alt >= minAlt)
    .sort((a, b) => b.alt - a.alt);
}

export const fmtTime = (ms, tz) => new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: tz }).format(ms);
export const fmtDay = (ms, tz) => new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: tz }).format(ms);

/** The email a subscriber gets on a clear afternoon. Plain text and simple HTML. */
export function composeAlert(a, site = SITE) {
  const tz = site.tz;
  const run = a.bestRun;
  const mid = run ? (run.from + run.to) / 2 : a.info.midnight;
  const targets = targetsAt(mid, site.lat, site.lon, 30).slice(0, 4).map((t) => t.name);
  const moon = a.info.moon;
  const pct = Math.round(moon.illum * 100);
  const moonLine = moon.illum < 0.15 ? `The Moon is a ${pct}% ${moon.phaseName.toLowerCase()} and barely matters.`
    : a.moonUpFrac < 0.3 ? `The Moon (${pct}% lit) is down for most of the dark hours.`
    : `The Moon is ${pct}% lit and up for much of the night: a good night for the Moon and planets, a poor one for faint galaxies.`;
  const day = fmtDay(a.night + 6 * HOUR, tz);
  const subject = `Clear tonight at Umbrafell: ${fmtTime(run.from, tz)}–${fmtTime(run.to, tz)}`;
  const lines = [
    `${day}: the forecast shows ${a.longestClear} clear dark hours in a row, from ${fmtTime(run.from, tz)} to ${fmtTime(run.to, tz)} (cloud ${Math.round(a.meanCloud)}% on average through the night).`,
    moonLine,
    targets.length ? `High in the sky then: ${targets.join(', ')}.` : '',
    `Full darkness from ${fmtTime(a.window.from, tz)} to ${fmtTime(a.window.to, tz)} (${a.window.kind} twilight).`,
  ].filter(Boolean);
  const text = `${lines.join('\n\n')}\n\nBook a night: https://yuki638.github.io/umbrafell/book/\n\nYou get this because you asked for clear-sky alerts. Umbrafell is a fictional observatory, a Yuki Works concept.`;
  const html = `<div style="font-family:Georgia,serif;color:#1b1b22"><h1 style="font-weight:400">${esc(subject)}</h1>${lines.map((l) => `<p>${esc(l)}</p>`).join('')}<p><a href="https://yuki638.github.io/umbrafell/book/">Book a night</a></p><p style="color:#666;font-size:12px">Umbrafell is a fictional observatory, a Yuki Works concept.</p></div>`;
  return { subject, text, html, targets, lines };
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
