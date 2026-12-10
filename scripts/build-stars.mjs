// Builds public/data/stars.bin and public/data/sky.json from the Yale Bright Star Catalogue
// (BSC5P, NASA HEASARC, U.S. Government Works) in data-src/heasarc_bsc5p.tdat.gz.
// stars.bin: per star 5 x Int16 = unit vector x,y,z (J2000 equinox, proper motion to EPOCH) * 32767,
// V mag * 100, B-V * 100. Sorted bright to faint so the renderer can draw "the N brightest".
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { FIGURES, CON_NAMES, STAR_NAMES } from '../src/lib/figures.js';

const EPOCH = 2027.0;
const GREEK = { Alp: 'α', Bet: 'β', Gam: 'γ', Del: 'δ', Eps: 'ε', Zet: 'ζ', Eta: 'η', The: 'θ', Iot: 'ι', Kap: 'κ', Lam: 'λ', Mu: 'μ', Nu: 'ν', Xi: 'ξ', Omi: 'ο', Pi: 'π', Rho: 'ρ', Sig: 'σ', Tau: 'τ', Ups: 'υ', Phi: 'φ', Chi: 'χ', Psi: 'ψ', Ome: 'ω' };

const text = gunzipSync(readFileSync(new URL('../data-src/heasarc_bsc5p.tdat.gz', import.meta.url))).toString('latin1');
const cols = text.match(/^line\[1\] = (.*)$/m)[1].trim().split(/\s+/);
const col = Object.fromEntries(cols.map((c, i) => [c, i]));
const body = text.slice(text.indexOf('<DATA>') + 6, text.indexOf('<END>') > 0 ? text.indexOf('<END>') : undefined);

const stars = [];
for (const line of body.split('\n')) {
  const f = line.split('|');
  if (f.length < cols.length) continue;
  const ra = parseFloat(f[col.ra]);
  const dec = parseFloat(f[col.dec]);
  const mag = parseFloat(f[col.vmag]);
  if (!Number.isFinite(ra) || !Number.isFinite(dec) || !Number.isFinite(mag)) continue;
  const pmra = parseFloat(f[col.pmra]) || 0; // arcsec/yr, already * cos(dec)
  const pmdec = parseFloat(f[col.pmdec]) || 0;
  const yrs = EPOCH - 2000;
  const d = dec + (pmdec * yrs) / 3600;
  const r = ra + (pmra * yrs) / 3600 / Math.cos((dec * Math.PI) / 180);
  const bv = parseFloat(f[col.bv_color]);
  // alt_name: [Flamsteed][Bayer 3][superscript 1][constellation 3], leading spaces trimmed
  const alt = (f[col.alt_name] || '').replace(/\s+$/, '');
  let con = null, bayer = null, sup = '', flam = null;
  if (alt.length >= 7) {
    con = alt.slice(-3);
    sup = alt.slice(-4, -3).trim();
    bayer = alt.slice(-7, -4).trim() || null;
    flam = alt.slice(0, -7).trim() || null;
  } else if (/^\d+\s*[A-Z][a-z]{2}$/.test(alt.trim())) {
    con = alt.trim().slice(-3);
    flam = alt.trim().slice(0, -3).trim();
  }
  stars.push({ hr: +f[col.hr], ra: r, dec: d, mag, bv: Number.isFinite(bv) ? bv : 0.6, con, bayer, sup, flam, spect: (f[col.spect_type] || '').trim() });
}
stars.sort((a, b) => a.mag - b.mag);
stars.forEach((s, i) => (s.i = i));

// Resolve "alp", "pi3", "41", "Tau:bet" to a star index.
const byKey = new Map();
for (const s of stars) {
  if (!s.con) continue;
  if (s.bayer) {
    const b = s.bayer.toLowerCase();
    for (const k of [`${s.con} ${b}${s.sup}`, `${s.con} ${b}`]) if (!byKey.has(k)) byKey.set(k, s); // brightest first
  }
  if (s.flam) byKey.set(`${s.con} ${s.flam}`, byKey.get(`${s.con} ${s.flam}`) || s);
}
const missing = [];
const resolve = (con, tok) => {
  const [c, t] = tok.includes(':') ? tok.split(':') : [con, tok];
  const s = byKey.get(`${c} ${t}`);
  if (!s) missing.push(`${con}: ${tok}`);
  return s;
};

const lines = [];
const cons = [];
for (const [con, fig] of Object.entries(FIGURES)) {
  const used = new Map();
  for (const poly of fig.split('|')) {
    const pts = poly.trim().split(/\s+/).map((t) => resolve(con, t));
    for (let k = 0; k + 1 < pts.length; k++) {
      if (!pts[k] || !pts[k + 1]) continue;
      lines.push(pts[k].i, pts[k + 1].i);
      used.set(pts[k].i, pts[k]);
      used.set(pts[k + 1].i, pts[k + 1]);
    }
  }
  // label direction = normalised mean of the figure's own stars
  const v = [0, 0, 0];
  for (const s of used.values()) if (s.con === con) vec(s).forEach((x, j) => (v[j] += x));
  const n = Math.hypot(...v);
  cons.push({ c: con, n: CON_NAMES[con], v: v.map((x) => +(x / n).toFixed(4)) });
}

const names = [];
for (const [key, name] of Object.entries(STAR_NAMES)) {
  const s = byKey.get(key);
  if (s) names.push({ i: s.i, n: name });
  else missing.push(`name ${key}`);
}

// Small metadata for the stars people can tap on (brighter than 5.0).
const meta = {};
for (const s of stars) {
  if (s.mag >= 5) break;
  const label = s.bayer ? `${GREEK[s.bayer] || s.bayer}${s.sup ? toSup(s.sup) : ''} ${CON_NAMES[s.con] ? genitive(s.con) : s.con}` : s.flam ? `${s.flam} ${genitive(s.con)}` : '';
  meta[s.i] = [s.hr, label, s.spect.slice(0, 10)];
}

const buf = new Int16Array(stars.length * 5);
stars.forEach((s, i) => {
  const [x, y, z] = vec(s);
  buf.set([Math.round(x * 32767), Math.round(y * 32767), Math.round(z * 32767), Math.round(s.mag * 100), Math.round(s.bv * 100)], i * 5);
});
mkdirSync(new URL('../public/data/', import.meta.url), { recursive: true });
writeFileSync(new URL('../public/data/stars.bin', import.meta.url), Buffer.from(buf.buffer));
writeFileSync(new URL('../public/data/sky.json', import.meta.url), JSON.stringify({ epoch: EPOCH, count: stars.length, lines, cons, names, meta }));
console.log(`${stars.length} stars, ${lines.length / 2} line segments, ${cons.length} figures, ${names.length} names`);
if (missing.length) console.log('unresolved:', missing.join(', '));

function vec(s) {
  const ra = (s.ra * Math.PI) / 180, dec = (s.dec * Math.PI) / 180;
  return [Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec)];
}
function toSup(d) {
  return '⁰¹²³⁴⁵⁶⁷⁸⁹'[+d] || d;
}
// Genitive forms for star labels ("α Orionis"); falls back to the abbreviation.
function genitive(con) {
  const G = { And: 'Andromedae', Aql: 'Aquilae', Aqr: 'Aquarii', Ara: 'Arae', Ari: 'Arietis', Aur: 'Aurigae', Boo: 'Boötis', Cap: 'Capricorni', Car: 'Carinae', Cas: 'Cassiopeiae', Cen: 'Centauri', Cep: 'Cephei', Cet: 'Ceti', CMa: 'Canis Majoris', CMi: 'Canis Minoris', Cnc: 'Cancri', Col: 'Columbae', Com: 'Comae Berenices', CrA: 'Coronae Australis', CrB: 'Coronae Borealis', Crt: 'Crateris', Cru: 'Crucis', Crv: 'Corvi', CVn: 'Canum Venaticorum', Cyg: 'Cygni', Del: 'Delphini', Dor: 'Doradus', Dra: 'Draconis', Eri: 'Eridani', Gem: 'Geminorum', Gru: 'Gruis', Her: 'Herculis', Hya: 'Hydrae', Hyi: 'Hydri', Ind: 'Indi', Leo: 'Leonis', Lep: 'Leporis', Lib: 'Librae', Lup: 'Lupi', Lyr: 'Lyrae', Mus: 'Muscae', Oph: 'Ophiuchi', Ori: 'Orionis', Pav: 'Pavonis', Peg: 'Pegasi', Per: 'Persei', Phe: 'Phoenicis', PsA: 'Piscis Austrini', Psc: 'Piscium', Pup: 'Puppis', Sco: 'Scorpii', Ser: 'Serpentis', Sge: 'Sagittae', Sgr: 'Sagittarii', Tau: 'Tauri', TrA: 'Trianguli Australis', Tri: 'Trianguli', Tuc: 'Tucanae', UMa: 'Ursae Majoris', UMi: 'Ursae Minoris', Vel: 'Velorum', Vir: 'Virginis' };
  return G[con] || con;
}
