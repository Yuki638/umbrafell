// Positional astronomy for Umbrafell. Plain ESM so the site, the tests and the
// clear-sky alert (GitHub Action + n8n) all run the same code.
// Sources: Meeus, Astronomical Algorithms 2nd ed. (ch. 12, 13, 21, 22, 25, 47, 48);
// Standish, "Keplerian Elements for Approximate Positions of the Major Planets" (JPL, 1800-2050).
// Angles are degrees unless a name says otherwise. Times are epoch milliseconds (UTC).

export const DEG = Math.PI / 180;
const DAY = 86400000;
const DELTA_T = 69.2; // seconds, TT - UT for 2025-2028 (IERS); moves the Moon ~0.01 deg if ignored
const EARTH_RADIUS_KM = 6378.14;
const AU_KM = 149597870.7;

const sin = (d) => Math.sin(d * DEG);
const cos = (d) => Math.cos(d * DEG);
const norm360 = (d) => ((d % 360) + 360) % 360;

export const jdFromMs = (ms) => ms / DAY + 2440587.5;
export const msFromJd = (jd) => (jd - 2440587.5) * DAY;
/** Julian centuries of TT since J2000.0 */
const centuriesTT = (ms) => (jdFromMs(ms) + DELTA_T / 86400 - 2451545.0) / 36525;

/** Greenwich mean sidereal time, degrees (Meeus 12.4). */
export function gmst(ms) {
  const jd = jdFromMs(ms);
  const T = (jd - 2451545.0) / 36525;
  return norm360(280.46061837 + 360.98564736629 * (jd - 2451545.0) + 0.000387933 * T * T - (T * T * T) / 38710000);
}
export const lst = (ms, lonDeg) => norm360(gmst(ms) + lonDeg);

/** Mean obliquity and the main nutation terms (Meeus 22.2, low-precision series). */
function obliquityNutation(T) {
  const omega = 125.04452 - 1934.136261 * T;
  const Ls = 280.4665 + 36000.7698 * T;
  const Lm = 218.3165 + 481267.8813 * T;
  const dpsi = (-17.2 * sin(omega) - 1.32 * sin(2 * Ls) - 0.23 * sin(2 * Lm) + 0.21 * sin(2 * omega)) / 3600;
  const deps = (9.2 * cos(omega) + 0.57 * cos(2 * Ls) + 0.1 * cos(2 * Lm) - 0.09 * cos(2 * omega)) / 3600;
  const eps0 = 23.439291111 - (46.815 * T + 0.00059 * T * T - 0.001813 * T * T * T) / 3600;
  return { eps: eps0 + deps, dpsi };
}

function eclipticToEquatorial(lon, lat, eps) {
  const ra = Math.atan2(sin(lon) * cos(eps) - Math.tan(lat * DEG) * sin(eps), cos(lon)) / DEG;
  const dec = Math.asin(sin(lat) * cos(eps) + cos(lat) * sin(eps) * sin(lon)) / DEG;
  return { ra: norm360(ra), dec };
}

/** Apparent geocentric Sun, equinox of date (Meeus ch. 25, ~0.01 deg). */
export function sunPosition(ms) {
  const T = centuriesTT(ms);
  const L0 = 280.46646 + 36000.76983 * T + 0.0003032 * T * T;
  const M = 357.52911 + 35999.05029 * T - 0.0001537 * T * T;
  const e = 0.016708634 - 0.000042037 * T - 0.0000001267 * T * T;
  const C =
    (1.914602 - 0.004817 * T - 0.000014 * T * T) * sin(M) + (0.019993 - 0.000101 * T) * sin(2 * M) + 0.000289 * sin(3 * M);
  const trueLon = L0 + C;
  const nu = M + C;
  const R = (1.000001018 * (1 - e * e)) / (1 + e * cos(nu));
  const omega = 125.04 - 1934.136 * T;
  const lon = norm360(trueLon - 0.00569 - 0.00478 * sin(omega));
  const { eps } = obliquityNutation(T);
  return { ...eclipticToEquatorial(lon, 0, eps + 0.00256 * cos(omega)), lon, distKm: R * AU_KM };
}

// Meeus table 47.A: D, M, M', F, Σl (1e-6 deg), Σr (1e-3 km)
const MOON_LR = [
  [0, 0, 1, 0, 6288774, -20905355], [2, 0, -1, 0, 1274027, -3699111], [2, 0, 0, 0, 658314, -2955968],
  [0, 0, 2, 0, 213618, -569925], [0, 1, 0, 0, -185116, 48888], [0, 0, 0, 2, -114332, -3149],
  [2, 0, -2, 0, 58793, 246158], [2, -1, -1, 0, 57066, -152138], [2, 0, 1, 0, 53322, -170733],
  [2, -1, 0, 0, 45758, -204586], [0, 1, -1, 0, -40923, -129620], [1, 0, 0, 0, -34720, 108743],
  [0, 1, 1, 0, -30383, 104755], [2, 0, 0, -2, 15327, 10321], [0, 0, 1, 2, -12528, 0],
  [0, 0, 1, -2, 10980, 79661], [4, 0, -1, 0, 10675, -34782], [0, 0, 3, 0, 10034, -23210],
  [4, 0, -2, 0, 8548, -21636], [2, 1, -1, 0, -7888, 24208], [2, 1, 0, 0, -6766, 30824],
  [1, 0, -1, 0, -5163, -8379], [1, 1, 0, 0, 4987, -16675], [2, -1, 1, 0, 4036, -12831],
  [2, 0, 2, 0, 3994, -10445], [4, 0, 0, 0, 3861, -11650], [2, 0, -3, 0, 3665, 14403],
  [0, 1, -2, 0, -2689, -7003], [2, 0, -1, 2, -2602, 0], [2, -1, -2, 0, 2390, 10056],
  [1, 0, 1, 0, -2348, 6322], [2, -2, 0, 0, 2236, -9884], [0, 1, 2, 0, -2120, 5751],
  [0, 2, 0, 0, -2069, 0], [2, -2, -1, 0, 2048, -4950], [2, 0, 1, -2, -1773, 4130],
  [2, 0, 0, 2, -1595, 0], [4, -1, -1, 0, 1215, -3958], [0, 0, 2, 2, -1110, 0],
  [3, 0, -1, 0, -892, 3258], [2, 1, 1, 0, -810, 2616], [4, -1, -2, 0, 759, -1897],
  [0, 2, -1, 0, -713, -2117], [2, 2, -1, 0, -700, 2354], [2, 1, -2, 0, 691, 0],
  [2, -1, 0, -2, 596, 0], [4, 0, 1, 0, 549, -1423], [0, 0, 4, 0, 537, -1117],
  [4, -1, 0, 0, 520, -1571], [1, 0, -2, 0, -487, -1739], [2, 1, 0, -2, -399, 0],
  [0, 0, 2, -2, -381, -4421], [1, 1, 1, 0, 351, 0], [3, 0, -2, 0, -340, 0],
  [4, 0, -3, 0, 330, 0], [2, -1, 2, 0, 327, 0], [0, 2, 1, 0, -323, 1165],
  [1, 1, -1, 0, 299, 0], [2, 0, 3, 0, 294, 0], [2, 0, -1, -2, 0, 8752],
];
// Meeus table 47.B: D, M, M', F, Σb (1e-6 deg)
const MOON_B = [
  [0, 0, 0, 1, 5128122], [0, 0, 1, 1, 280602], [0, 0, 1, -1, 277693], [2, 0, 0, -1, 173237],
  [2, 0, -1, 1, 55413], [2, 0, -1, -1, 46271], [2, 0, 0, 1, 32573], [0, 0, 2, 1, 17198],
  [2, 0, 1, -1, 9266], [0, 0, 2, -1, 8822], [2, -1, 0, -1, 8216], [2, 0, -2, -1, 4324],
  [2, 0, 1, 1, 4200], [2, 1, 0, -1, -3359], [2, -1, -1, 1, 2463], [2, -1, 0, 1, 2211],
  [2, -1, -1, -1, 2065], [0, 1, -1, -1, -1870], [4, 0, -1, -1, 1828], [0, 1, 0, 1, -1794],
  [0, 0, 0, 3, -1749], [0, 1, -1, 1, -1565], [1, 0, 0, 1, -1491], [0, 1, 1, 1, -1475],
  [0, 1, 1, -1, -1410], [0, 1, 0, -1, -1344], [1, 0, 0, -1, -1335], [0, 0, 3, 1, 1107],
  [4, 0, 0, -1, 1021], [4, 0, -1, 1, 833], [0, 0, 1, -3, 777], [4, 0, -2, 1, 671],
  [2, 0, 0, -3, 607], [2, 0, 2, -1, 596], [2, -1, 1, -1, 491], [2, 0, -2, 1, -451],
  [0, 0, 3, -1, 439], [2, 0, 2, 1, 422], [2, 0, -3, -1, 421], [2, 1, -1, 1, -366],
  [2, 1, 0, 1, -351], [4, 0, 0, 1, 331], [2, -1, 1, 1, 315], [2, -2, 0, -1, 302],
  [0, 0, 1, 3, -283], [2, 1, 1, -1, -229], [1, 1, 0, -1, 223], [1, 1, 0, 1, 223],
  [0, 1, -2, -1, -220], [2, 1, -1, -1, -220], [1, 0, 1, 1, -185], [2, -1, -2, -1, 181],
  [0, 1, 2, 1, -177], [4, 0, -2, -1, 176], [4, -1, -1, -1, 166], [1, 0, 1, -1, -164],
  [4, 0, 1, -1, 132], [1, 0, -1, -1, -119], [4, -1, 0, -1, 115], [2, -2, 0, 1, 107],
];

/** Apparent geocentric Moon, equinox of date (Meeus ch. 47, ~10 arcsec). */
export function moonPosition(ms) {
  const T = centuriesTT(ms);
  const Lp = norm360(218.3164477 + 481267.88123421 * T - 0.0015786 * T * T + (T * T * T) / 538841 - (T ** 4) / 65194000);
  const D = norm360(297.8501921 + 445267.1114034 * T - 0.0018819 * T * T + (T * T * T) / 545868 - (T ** 4) / 113065000);
  const M = norm360(357.5291092 + 35999.0502909 * T - 0.0001536 * T * T + (T * T * T) / 24490000);
  const Mp = norm360(134.9633964 + 477198.8675055 * T + 0.0087414 * T * T + (T * T * T) / 69699 - (T ** 4) / 14712000);
  const F = norm360(93.272095 + 483202.0175233 * T - 0.0036539 * T * T - (T * T * T) / 3526000 + (T ** 4) / 863310000);
  const A1 = 119.75 + 131.849 * T;
  const A2 = 53.09 + 479264.29 * T;
  const A3 = 313.45 + 481266.484 * T;
  const E = 1 - 0.002516 * T - 0.0000074 * T * T;
  const eFactor = (m) => (Math.abs(m) === 1 ? E : Math.abs(m) === 2 ? E * E : 1);
  let sl = 0;
  let sr = 0;
  for (const [d, m, mp, f, l, r] of MOON_LR) {
    const arg = d * D + m * M + mp * Mp + f * F;
    const k = eFactor(m);
    sl += l * k * sin(arg);
    sr += r * k * cos(arg);
  }
  let sb = 0;
  for (const [d, m, mp, f, b] of MOON_B) sb += b * eFactor(m) * sin(d * D + m * M + mp * Mp + f * F);
  sl += 3958 * sin(A1) + 1962 * sin(Lp - F) + 318 * sin(A2);
  sb += -2235 * sin(Lp) + 382 * sin(A3) + 175 * sin(A1 - F) + 175 * sin(A1 + F) + 127 * sin(Lp - Mp) - 115 * sin(Lp + Mp);
  const { eps, dpsi } = obliquityNutation(T);
  const lon = norm360(Lp + sl / 1e6 + dpsi);
  const lat = sb / 1e6;
  return { ...eclipticToEquatorial(lon, lat, eps), lon, lat, distKm: 385000.56 + sr / 1000 };
}

/** Rotation J2000 -> mean equator and equinox of date (Meeus 21.2/21.3). Row-major 3x3. */
export function precessionMatrix(ms) {
  const t = (jdFromMs(ms) - 2451545.0) / 36525;
  const zeta = (2306.2181 * t + 0.30188 * t * t + 0.017998 * t ** 3) / 3600;
  const z = (2306.2181 * t + 1.09468 * t * t + 0.018203 * t ** 3) / 3600;
  const th = (2004.3109 * t - 0.42665 * t * t - 0.041833 * t ** 3) / 3600;
  const [cz, sz, cZ, sZ, ct, st] = [cos(zeta), sin(zeta), cos(z), sin(z), cos(th), sin(th)];
  return [
    cz * cZ * ct - sz * sZ, -sz * cZ * ct - cz * sZ, -cZ * st,
    cz * sZ * ct + sz * cZ, -sz * sZ * ct + cz * cZ, -sZ * st,
    cz * st, -sz * st, ct,
  ];
}

export const mulMat3Vec = (m, v) => [
  m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
  m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
  m[6] * v[0] + m[7] * v[1] + m[8] * v[2],
];
export const mulMat3 = (a, b) => {
  const o = new Array(9);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c];
  return o;
};
export const transpose3 = (m) => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
export const vecFromRaDec = (ra, dec) => [cos(dec) * cos(ra), cos(dec) * sin(ra), sin(dec)];
export const raDecFromVec = (v) => {
  const r = Math.hypot(v[0], v[1], v[2]);
  return { ra: norm360(Math.atan2(v[1], v[0]) / DEG), dec: Math.asin(v[2] / r) / DEG };
};

/** Equator-of-date -> horizontal (rows: east, north, up) for a local sidereal time and latitude. */
export function horizonMatrix(lstDeg, latDeg) {
  const [sl, cl, sp, cp] = [sin(lstDeg), cos(lstDeg), sin(latDeg), cos(latDeg)];
  return [-sl, cl, 0, -sp * cl, -sp * sl, cp, cp * cl, cp * sl, sp];
}
/** Horizontal vector (east, north, up) -> altitude/azimuth (azimuth from north through east). */
export const altAzFromVec = (h) => ({
  alt: Math.asin(Math.max(-1, Math.min(1, h[2] / Math.hypot(h[0], h[1], h[2])))) / DEG,
  az: norm360(Math.atan2(h[0], h[1]) / DEG),
});

export function altAz(ra, dec, ms, lat, lon) {
  return altAzFromVec(mulMat3Vec(horizonMatrix(lst(ms, lon), lat), vecFromRaDec(ra, dec)));
}

/** Alt/az of a J2000 position (stars): precession to date, then the local horizon. No refraction. */
export function altAzJ2000(ra, dec, ms, lat, lon) {
  const v = mulMat3Vec(precessionMatrix(ms), vecFromRaDec(ra, dec));
  return altAzFromVec(mulMat3Vec(horizonMatrix(lst(ms, lon), lat), v));
}

/** Observer's geocentric position (km) in the equator-of-date frame (Meeus ch. 11, sea level). */
function observerVector(ms, lat, lon) {
  const u = Math.atan(0.99664719 * Math.tan(lat * DEG));
  const rs = 0.99664719 * Math.sin(u);
  const rc = Math.cos(u);
  const t = lst(ms, lon);
  return [EARTH_RADIUS_KM * rc * cos(t), EARTH_RADIUS_KM * rc * sin(t), EARTH_RADIUS_KM * rs];
}

/** Topocentric Moon with phase (parallax matters: up to ~1 deg). */
export function moonTopo(ms, lat, lon) {
  const m = moonPosition(ms);
  const s = sunPosition(ms);
  const geo = vecFromRaDec(m.ra, m.dec).map((x) => x * m.distKm);
  const obs = observerVector(ms, lat, lon);
  const topo = [geo[0] - obs[0], geo[1] - obs[1], geo[2] - obs[2]];
  const { ra, dec } = raDecFromVec(topo);
  const { alt, az } = altAzFromVec(mulMat3Vec(horizonMatrix(lst(ms, lon), lat), topo));
  return { ra, dec, alt, az, distKm: Math.hypot(...topo), ...moonPhase(m, s) };
}

/** Illuminated fraction, phase angle and age from geocentric Moon and Sun (Meeus 48.2-48.4). */
export function moonPhase(m = null, s = null, ms = Date.now()) {
  m = m || moonPosition(ms);
  s = s || sunPosition(ms);
  const cosPsi = sin(s.dec) * sin(m.dec) + cos(s.dec) * cos(m.dec) * cos(s.ra - m.ra);
  const psi = Math.acos(Math.max(-1, Math.min(1, cosPsi)));
  const i = Math.atan2(s.distKm * Math.sin(psi), m.distKm - s.distKm * Math.cos(psi));
  const illum = (1 + Math.cos(i)) / 2;
  const elong = norm360(m.lon - s.lon); // 0 new, 90 first quarter, 180 full, 270 last quarter
  const age = (elong / 360) * 29.530588;
  return { illum, phaseAngle: i / DEG, elong, age, waxing: elong < 180, phaseName: phaseName(elong) };
}

function phaseName(e) {
  if (e < 10 || e >= 350) return 'New Moon';
  if (e < 80) return 'Waxing crescent';
  if (e < 100) return 'First quarter';
  if (e < 170) return 'Waxing gibbous';
  if (e < 190) return 'Full Moon';
  if (e < 260) return 'Waning gibbous';
  if (e < 280) return 'Last quarter';
  return 'Waning crescent';
}

export function sunAltAz(ms, lat, lon) {
  const s = sunPosition(ms);
  return { ...s, ...altAz(s.ra, s.dec, ms, lat, lon) };
}

// Standish (JPL) Table 1, 1800-2050: a, e, I, L, long. perihelion, long. node and their rates per century.
const ELEMENTS = {
  Mercury: [[0.38709927, 0.20563593, 7.00497902, 252.2503235, 77.45779628, 48.33076593], [0.00000037, 0.00001906, -0.00594749, 149472.67411175, 0.16047689, -0.12534081]],
  Venus: [[0.72333566, 0.00677672, 3.39467605, 181.9790995, 131.60246718, 76.67984255], [0.0000039, -0.00004107, -0.0007889, 58517.81538729, 0.00268329, -0.27769418]],
  Earth: [[1.00000261, 0.01671123, -0.00001531, 100.46457166, 102.93768193, 0], [0.00000562, -0.00004392, -0.01294668, 35999.37244981, 0.32327364, 0]],
  Mars: [[1.52371034, 0.0933941, 1.84969142, -4.55343205, -23.94362959, 49.55953891], [0.00001847, 0.00007882, -0.00813131, 19140.30268499, 0.44441088, -0.29257343]],
  Jupiter: [[5.202887, 0.04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909], [-0.00011607, -0.00013253, -0.00183714, 3034.74612775, 0.21252668, 0.20469106]],
  Saturn: [[9.53667594, 0.05386179, 2.48599187, 49.95424423, 92.59887831, 113.66242448], [-0.0012506, -0.00050991, 0.00193609, 1222.49362201, -0.41897216, -0.28867794]],
  Uranus: [[19.18916464, 0.04725744, 0.77263783, 313.23810451, 170.9542763, 74.01692503], [-0.00196176, -0.00004397, -0.00242939, 428.48202785, 0.40805281, 0.04240589]],
  Neptune: [[30.06992276, 0.00859048, 1.77004347, -55.12002969, 44.96476227, 131.78422574], [0.00026291, 0.00005105, 0.00035372, 218.45945325, -0.32241464, -0.00508664]],
};

/** Heliocentric ecliptic J2000 position in AU. */
function helio(name, T) {
  const [el, rate] = ELEMENTS[name];
  const [a, e, I, L, wbar, node] = el.map((x, i) => x + rate[i] * T);
  const w = wbar - node;
  const M = norm360(L - wbar + 180) - 180;
  let E = M + (e / DEG) * sin(M);
  for (let k = 0; k < 8; k++) {
    const dM = M - (E - (e / DEG) * sin(E));
    E += dM / (1 - e * cos(E));
  }
  const xp = a * (cos(E) - e);
  const yp = a * Math.sqrt(1 - e * e) * sin(E);
  const [cw, sw, cO, sO, cI, sI] = [cos(w), sin(w), cos(node), sin(node), cos(I), sin(I)];
  return [
    (cw * cO - sw * sO * cI) * xp + (-sw * cO - cw * sO * cI) * yp,
    (cw * sO + sw * cO * cI) * xp + (-sw * sO + cw * cO * cI) * yp,
    sw * sI * xp + cw * sI * yp,
  ];
}

// Visual magnitude: V(1,0) + 5 log10(r Δ) + phase term (Meeus ch. 41 / Mallama).
const MAG = {
  Mercury: (i) => -0.42 + 0.038 * i - 0.000273 * i * i + 0.000002 * i ** 3,
  Venus: (i) => -4.4 + 0.0009 * i + 0.000239 * i * i - 0.00000065 * i ** 3,
  Mars: (i) => -1.52 + 0.016 * i,
  Jupiter: (i) => -9.4 + 0.005 * i,
  Saturn: (i) => -9.24 + 0.044 * i, // shortcut: fixed ring term for rings ~5-10 deg open (2026-28); add ring tilt B for other years
  Uranus: () => -7.19,
  Neptune: () => -6.87,
};
export const PLANETS = Object.keys(MAG);

/** Geocentric planets, equator of date. Accurate to about an arcminute (light-time ignored). */
export function planetPositions(ms) {
  const T = centuriesTT(ms);
  const earth = helio('Earth', T);
  const P = precessionMatrix(ms);
  const eps = 23.43928;
  return PLANETS.map((name) => {
    const p = helio(name, T);
    const g = [p[0] - earth[0], p[1] - earth[1], p[2] - earth[2]];
    const eq = [g[0], g[1] * cos(eps) - g[2] * sin(eps), g[1] * sin(eps) + g[2] * cos(eps)];
    const r = Math.hypot(...p);
    const delta = Math.hypot(...g);
    const R = Math.hypot(...earth);
    const i = Math.acos(Math.max(-1, Math.min(1, (r * r + delta * delta - R * R) / (2 * r * delta)))) / DEG;
    return { name, ...raDecFromVec(mulMat3Vec(P, eq)), mag: MAG[name](i) + 5 * Math.log10(r * delta), r, delta };
  });
}

/**
 * Times in [t0, t1] where altitude(t) crosses h0. altFn(ms) -> degrees.
 * Coarse sampling then bisection; fine for anything slower than the Moon.
 */
export function crossings(altFn, t0, t1, h0, stepMin = 10) {
  const step = stepMin * 60000;
  const out = [];
  let ta = t0;
  let fa = altFn(ta) - h0;
  for (let tb = t0 + step; tb <= t1 + 1; tb += step) {
    const fb = altFn(tb) - h0;
    if ((fa < 0) !== (fb < 0)) {
      let [lo, hi, flo] = [ta, tb, fa];
      for (let k = 0; k < 18; k++) {
        const mid = (lo + hi) / 2;
        const fm = altFn(mid) - h0;
        if ((fm < 0) === (flo < 0)) [lo, flo] = [mid, fm];
        else hi = mid;
      }
      out.push({ t: Math.round((lo + hi) / 2), rising: fa < 0 });
    }
    ta = tb;
    fa = fb;
  }
  return out;
}

/** Start of the noon-to-noon "night" window (local mean solar noon) containing ms. */
export function nightWindowStart(ms, lon) {
  const noonOffset = (12 - lon / 15) * 3600000;
  return Math.floor((ms - noonOffset) / DAY) * DAY + noonOffset;
}

/**
 * Everything about one night at a place: twilight, Sun and Moon events, Moon phase.
 * Window runs from local solar noon to the next solar noon. Missing events (polar day/night,
 * no astronomical darkness in summer) come back as null.
 */
export function nightInfo(ms, lat, lon) {
  const t0 = nightWindowStart(ms, lon);
  const t1 = t0 + DAY;
  const sunAlt = (t) => sunAltAz(t, lat, lon).alt;
  const first = (list, rising) => list.find((c) => c.rising === rising)?.t ?? null;
  const ev = {};
  for (const [key, h0] of [['sun', -0.8333], ['civil', -6], ['nautical', -12], ['astro', -18]]) {
    const c = crossings(sunAlt, t0, t1, h0, 10);
    ev[key] = { set: first(c, false), rise: first(c, true) };
  }
  const moonC = crossings((t) => moonTopo(t, lat, lon).alt, t0, t1, -0.8333, 10);
  const mid = ev.astro.set && ev.astro.rise ? (ev.astro.set + ev.astro.rise) / 2 : t0 + DAY / 2;
  return {
    start: t0,
    end: t1,
    sunset: ev.sun.set,
    sunrise: ev.sun.rise,
    civilDusk: ev.civil.set,
    civilDawn: ev.civil.rise,
    nauticalDusk: ev.nautical.set,
    nauticalDawn: ev.nautical.rise,
    astroDusk: ev.astro.set,
    astroDawn: ev.astro.rise,
    moonrise: first(moonC, true),
    moonset: first(moonC, false),
    moon: moonTopo(mid, lat, lon),
    midnight: mid,
  };
}

/** The darkest usable window of a night: astronomical darkness, else nautical, else civil. */
export function darkWindow(info) {
  if (info.astroDusk && info.astroDawn) return { from: info.astroDusk, to: info.astroDawn, kind: 'astronomical' };
  if (info.nauticalDusk && info.nauticalDawn) return { from: info.nauticalDusk, to: info.nauticalDawn, kind: 'nautical' };
  if (info.civilDusk && info.civilDawn) return { from: info.civilDusk, to: info.civilDawn, kind: 'civil' };
  return null;
}
