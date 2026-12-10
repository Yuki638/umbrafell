// Astronomy checked against trusted sources for Umbrafell (54.65° N, 2.35° W):
// JPL Horizons (fetched for 2026-12-11 20:00 UTC), the USNO rise/set service and astropy 8.0.3.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moonPosition, sunPosition, moonTopo, planetPositions, nightInfo, altAzJ2000 } from '../src/lib/astro.js';

const T = Date.UTC(2026, 11, 11, 20, 0);
const LAT = 54.65, LON = -2.35;
const near = (got, want, tol, what) => assert.ok(Math.abs(got - want) <= tol, `${what}: got ${got}, want ${want} ± ${tol}`);
const minutes = (ms) => new Date(ms).toISOString().slice(11, 16);
const within = (ms, hhmm, dateUtc, tolMin, what) => {
  const want = Date.parse(`${dateUtc}T${hhmm}:00Z`);
  assert.ok(Math.abs(ms - want) <= tolMin * 60000, `${what}: got ${new Date(ms).toISOString()}, want ${dateUtc} ${hhmm} ± ${tolMin} min`);
};

test('Moon, apparent geocentric RA/Dec vs JPL Horizons', () => {
  const m = moonPosition(T); // Horizons: 292.214326, -24.606297
  near(m.ra, 292.214326, 0.01, 'Moon RA');
  near(m.dec, -24.606297, 0.01, 'Moon Dec');
});

test('Moon, topocentric alt/az and illumination vs JPL Horizons', () => {
  const m = moonTopo(T, LAT, LON); // Horizons (airless): az 252.107490, el -18.475126, illum 6.933%
  near(m.alt, -18.475126, 0.02, 'Moon altitude');
  near(m.az, 252.10749, 0.02, 'Moon azimuth');
  near(m.illum * 100, 6.93298, 0.1, 'Moon illuminated %');
});

test('Sun, apparent RA/Dec vs JPL Horizons', () => {
  const s = sunPosition(T); // Horizons: 258.893703, -23.044932
  near(s.ra, 258.893703, 0.01, 'Sun RA');
  near(s.dec, -23.044932, 0.01, 'Sun Dec');
});

test('Jupiter and Saturn vs JPL Horizons (Keplerian elements: arcminutes)', () => {
  const p = Object.fromEntries(planetPositions(T).map((x) => [x.name, x]));
  near(p.Jupiter.ra, 149.531250, 0.1, 'Jupiter RA');
  near(p.Jupiter.dec, 13.299603, 0.1, 'Jupiter Dec');
  near(p.Jupiter.mag, -2.268, 0.1, 'Jupiter magnitude');
  near(p.Saturn.ra, 8.287273, 0.15, 'Saturn RA');
  near(p.Saturn.dec, 0.810409, 0.1, 'Saturn Dec');
  near(p.Saturn.mag, 0.657, 0.1, 'Saturn magnitude');
});

test('Rise and set times vs USNO (minutes, UT)', () => {
  const dec10 = nightInfo(Date.UTC(2026, 11, 10, 18), LAT, LON);
  const dec11 = nightInfo(Date.UTC(2026, 11, 11, 18), LAT, LON);
  // USNO 2026-12-11: sunrise 08:22, sunset 15:43, end civil twilight 16:28, moonrise 10:48, moonset 17:27
  within(dec10.sunrise, '08:22', '2026-12-11', 1.5, 'Sunrise');
  within(dec10.moonrise, '10:48', '2026-12-11', 2, 'Moonrise');
  within(dec11.sunset, '15:43', '2026-12-11', 1.5, 'Sunset');
  within(dec11.civilDusk, '16:28', '2026-12-11', 1.5, 'Civil dusk');
  within(dec11.moonset, '17:27', '2026-12-11', 2, 'Moonset');
  assert.equal(minutes(dec11.sunset), '15:43');
});

test('Star alt/az vs astropy (no refraction, J2000 catalogue places)', () => {
  // astropy 8.0.3, AltAz(pressure=0) at 2026-12-11 20:00 UTC; differences are aberration and nutation, < 0.02°
  const ref = {
    Sirius: [101.287155, -16.716116, -9.8622, 105.0884],
    Betelgeuse: [88.792939, 7.407064, 16.9958, 101.4046],
    Vega: [279.234735, 38.783689, 26.2728, 300.8032],
    Polaris: [37.954561, 89.264109, 55.1906, 0.5264],
    Capella: [79.172328, 45.997991, 51.1476, 76.5382],
  };
  for (const [name, [ra, dec, alt, az]] of Object.entries(ref)) {
    const a = altAzJ2000(ra, dec, T, LAT, LON);
    near(a.alt, alt, 0.02, `${name} altitude`);
    near(((a.az - az + 540) % 360) - 180, 0, 0.02 / Math.max(0.05, Math.cos((alt * Math.PI) / 180)), `${name} azimuth`);
  }
});
