// Places for the sky. Umbrafell is fictional; its sky and weather are computed for these coordinates.
import { ZONES, LINKS } from './zones.js';

export const UMBRAFELL = { id: 'umbrafell', name: 'Umbrafell', label: 'Umbrafell Observatory', lat: 54.65, lon: -2.35, tz: 'Europe/London', dome: true };

export const CITIES = [
  ['london', 'London', 51.51, -0.13, 'Europe/London'],
  ['edinburgh', 'Edinburgh', 55.95, -3.19, 'Europe/London'],
  ['dublin', 'Dublin', 53.35, -6.26, 'Europe/Dublin'],
  ['paris', 'Paris', 48.86, 2.35, 'Europe/Paris'],
  ['berlin', 'Berlin', 52.52, 13.4, 'Europe/Berlin'],
  ['madrid', 'Madrid', 40.42, -3.7, 'Europe/Madrid'],
  ['reykjavik', 'Reykjavík', 64.15, -21.94, 'Atlantic/Reykjavik'],
  ['new-york', 'New York', 40.71, -74.01, 'America/New_York'],
  ['toronto', 'Toronto', 43.65, -79.38, 'America/Toronto'],
  ['los-angeles', 'Los Angeles', 34.05, -118.24, 'America/Los_Angeles'],
  ['mexico-city', 'Mexico City', 19.43, -99.13, 'America/Mexico_City'],
  ['sao-paulo', 'São Paulo', -23.55, -46.63, 'America/Sao_Paulo'],
  ['buenos-aires', 'Buenos Aires', -34.6, -58.38, 'America/Argentina/Buenos_Aires'],
  ['cairo', 'Cairo', 30.04, 31.24, 'Africa/Cairo'],
  ['nairobi', 'Nairobi', -1.29, 36.82, 'Africa/Nairobi'],
  ['cape-town', 'Cape Town', -33.92, 18.42, 'Africa/Johannesburg'],
  ['dubai', 'Dubai', 25.2, 55.27, 'Asia/Dubai'],
  ['mumbai', 'Mumbai', 19.08, 72.88, 'Asia/Kolkata'],
  ['kolkata', 'Kolkata', 22.57, 88.36, 'Asia/Kolkata'],
  ['singapore', 'Singapore', 1.35, 103.82, 'Asia/Singapore'],
  ['tokyo', 'Tokyo', 35.68, 139.69, 'Asia/Tokyo'],
  ['sydney', 'Sydney', -33.87, 151.21, 'Australia/Sydney'],
  ['auckland', 'Auckland', -36.85, 174.76, 'Pacific/Auckland'],
].map(([id, name, lat, lon, tz]) => ({ id, name, label: name, lat, lon, tz, dome: false }));

const KEY = 'umbrafell.place.v2'; // v1 also stored the default, so old visitors would never see their own sky

/** The visitor's own choice, else the sky near them (their time zone's main city), else Umbrafell. */
export function loadPlace() {
  try {
    const p = JSON.parse(localStorage.getItem(KEY));
    if (p && p.id !== 'near' && Number.isFinite(p.lat) && Number.isFinite(p.lon) && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180) return p;
  } catch { /* ignore bad storage */ }
  return nearPlace() ?? UMBRAFELL;
}

let zones = null;
/** The main city of a time zone: no prompt, nothing leaves the browser. Null for zones like UTC. */
export function nearPlace(tz = Intl.DateTimeFormat().resolvedOptions().timeZone) {
  zones ??= {
    at: new Map(ZONES.split(',').map((r) => { const [z, lat, lon] = r.split('|'); return [z, [+lat, +lon]]; })),
    alias: new Map(LINKS.split(',').map((r) => r.split('>'))),
  };
  const zone = zones.at.has(tz) ? tz : zones.alias.get(tz);
  const at = zone && zones.at.get(zone);
  if (!at) return null;
  const city = zone.split('/').pop().replace(/_/g, ' ');
  return { id: 'near', name: city, label: city, lat: at[0], lon: at[1], tz, dome: false };
}
export function savePlace(p) {
  try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* private mode */ }
}
export const placeById = (id) => (id === UMBRAFELL.id ? UMBRAFELL : CITIES.find((c) => c.id === id));

/** Opt-in browser location, rounded to ~1 km and kept only in this browser. */
export function locate() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('Location is not available in this browser.'));
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({
        id: 'here', name: 'your location', label: 'Your location', // name sits mid-sentence: "the real sky above your location"
        lat: +pos.coords.latitude.toFixed(2), lon: +pos.coords.longitude.toFixed(2),
        tz: Intl.DateTimeFormat().resolvedOptions().timeZone, dome: false,
      }),
      (err) => reject(new Error(err.code === 1 ? 'Location permission was declined.' : 'Could not get your location.')),
      { timeout: 10000, maximumAge: 600000 },
    );
  });
}

export const fmtCoord = (lat, lon) => `${Math.abs(lat).toFixed(2)}° ${lat >= 0 ? 'N' : 'S'} · ${Math.abs(lon).toFixed(2)}° ${lon >= 0 ? 'E' : 'W'}`;
