// Small view helpers shared by the home, booking and alert pages.

/** SVG of the Moon's phase. k = illuminated fraction, waxing = lit on the right as seen from the north. */
export function moonSvg(k, waxing, size = 64, south = false) {
  const r = size / 2 - 1, c = size / 2;
  const rx = Math.abs(1 - 2 * k) * r;
  const gibbous = k > 0.5;
  // lit limb, then back along the terminator (an ellipse with x-radius rx)
  const d = waxing
    ? `M${c} ${c - r}A${r} ${r} 0 0 1 ${c} ${c + r}A${rx} ${r} 0 0 ${gibbous ? 1 : 0} ${c} ${c - r}Z`
    : `M${c} ${c - r}A${r} ${r} 0 0 0 ${c} ${c + r}A${rx} ${r} 0 0 ${gibbous ? 0 : 1} ${c} ${c - r}Z`;
  const flip = south ? ` transform="matrix(-1 0 0 1 ${size} 0)"` : '';
  return `<svg class="moon-svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" aria-hidden="true"><circle cx="${c}" cy="${c}" r="${r}" fill="#171a26" stroke="rgba(237,231,218,.25)" stroke-width=".8"/><path d="${d}" fill="var(--moon)"${flip}/></svg>`;
}

/** YYYY-MM-DD of an instant in a time zone. */
export const dateKey = (ms, tz) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(ms);

export const compass = (az) => ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'][Math.round(az / 22.5) % 16];

export const esc = (s) => String(s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);

/** Fetch JSON with a timeout; throws on HTTP errors. */
export async function getJSON(url, ms = 9000) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctl.signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.json();
  } finally {
    clearTimeout(timer);
  }
}

/** Hour bars for a night: height = cloud cover, clear hours highlighted. */
export function cloudBars(hours, tz) {
  if (!hours.length) return '<p class="sample-note">No hourly forecast for these hours yet.</p>';
  const fmt = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', timeZone: tz });
  return `<ol class="bars" aria-label="Cloud cover by hour">${hours.map((h) => `<li class="${h.clear ? 'is-clear' : ''}" style="--c:${Math.max(4, h.cloud)}%" title="${fmt.format(h.t)}:00 · ${h.cloud}% cloud"><span class="sr-only">${fmt.format(h.t)}:00, ${h.cloud}% cloud</span></li>`).join('')}</ol>`;
}
