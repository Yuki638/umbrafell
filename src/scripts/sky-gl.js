// WebGL2 renderer for the live sky: procedural Milky Way, twilight, Moon glow, hills,
// constellation lines, 9,096 catalogue stars, planets and a lit Moon.
// Projection: stereographic around a camera pointed at (az, alt) with a field of view on the short side.
import {
  DEG, lst, horizonMatrix, precessionMatrix, mulMat3, mulMat3Vec, transpose3, vecFromRaDec,
  sunPosition, moonTopo, planetPositions, altAzFromVec,
} from '../lib/astro.js';

const GAL = [-0.0548755604, -0.8734370902, -0.4838350155, 0.4941094279, -0.44482963, 0.7469822445, -0.867666149, -0.1980763734, 0.4559837762];
const PLANET_COLOR = { Mercury: [0.95, 0.88, 0.78], Venus: [1, 0.97, 0.9], Mars: [1, 0.62, 0.42], Jupiter: [1, 0.93, 0.82], Saturn: [1, 0.9, 0.7], Uranus: [0.75, 0.92, 1], Neptune: [0.6, 0.72, 1] };

// Shared GLSL: horizon profile (degrees) so stars, lines and ground agree on where the hills are.
const HORIZON_GLSL = /* glsl */ `
uniform float uDome;
float hills(float az){
  float h = 0.9 + 0.75*sin(az*3.0+0.4) + 0.45*sin(az*7.0+2.1) + 0.22*sin(az*13.0+0.7) + 0.1*sin(az*29.0+1.9) + 0.05*sin(az*61.0+0.3);
  return max(h, 0.15);
}
float horizonAlt(float az){
  float h = hills(az);
  float d = az - 3.4907; d = mod(d + 3.14159265, 6.2831853) - 3.14159265; d /= 0.01745329;
  float w = 1.5;
  if (uDome > 0.5 && abs(d) < w + 0.25) {
    float base = hills(3.4907);
    float wall = base + 1.05;
    float top = abs(d) < w ? wall + sqrt(w*w - d*d) * 0.92 : base + 0.35;
    h = max(h, abs(d) < w ? top : h);
  }
  return h;
}`;

const VS_QUAD = `#version 300 es
in vec2 aPos; out vec2 vNdc;
void main(){ vNdc = aPos; gl_Position = vec4(aPos, 0., 1.); }`;

// Milky Way in galactic coordinates, rendered once to an equirectangular texture.
const FS_MILKYWAY = `#version 300 es
precision highp float;
in vec2 vNdc; out vec4 o;
float hash(vec3 p){ p = fract(p*0.3183099+.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float noise(vec3 x){ vec3 i = floor(x); vec3 f = fract(x); f = f*f*(3.0-2.0*f);
  return mix(mix(mix(hash(i+vec3(0,0,0)),hash(i+vec3(1,0,0)),f.x), mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x), mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y), f.z); }
float fbm(vec3 p){ float a = 0.5, s = 0.0; for (int i=0;i<6;i++){ s += a*noise(p); p = p*2.03+vec3(1.7,9.2,3.1); a *= 0.5; } return s; }
float g(float x, float m, float s){ float d = (x-m)/s; return exp(-d*d); }
float lwrap(float l, float c){ return mod(l - c + 180.0, 360.0) - 180.0; }
void main(){
  float l = (vNdc.x*0.5+0.5)*360.0;
  float b = vNdc.y*90.0;
  float lw = lwrap(l, 0.0);
  vec3 dir = vec3(cos(radians(b))*cos(radians(l)), cos(radians(b))*sin(radians(l)), sin(radians(b)));
  float n1 = fbm(dir*7.0);
  float n2 = fbm(dir*19.0+3.0);
  float n3 = fbm(dir*42.0+7.0);
  float lon = 0.32 + 0.68*pow(0.5+0.5*cos(radians(lw)), 1.7);
  lon += 0.38*g(lw,78.0,11.0) + 0.32*g(lw,27.0,7.0) + 0.34*g(lw,-73.0,9.0) + 0.22*g(lw,-52.0,12.0) + 0.18*g(lw,-120.0,25.0)*0.5;
  float sig = 2.6 + 3.6*g(lw,0.0,35.0) + 1.2*g(lw,78.0,15.0);
  float warp = (n1-0.5)*3.0;
  float disk = exp(-abs(b - 0.4 + warp*0.6)/sig) * (0.45 + 1.1*n2*n1);
  float halo = exp(-abs(b)/14.0) * 0.12;
  float bulge = exp(-pow(lw/10.5,2.0) - pow((b+1.2)/7.5,2.0)) * (1.3 + 0.6*n2);
  // dust: the Great Rift (l 0..90, just north of the plane) and midplane lanes toward the centre
  float riftBand = g(b, 1.2 + 0.015*lw, 1.6 + 0.6*n1) * smoothstep(-15.0, 5.0, lw) * (1.0 - smoothstep(85.0, 100.0, lw));
  float lanes = g(b, -0.3 + (n1-0.5)*2.5, 0.9) * (0.4 + 0.6*g(lw,0.0,60.0));
  float coalsack = exp(-pow(lwrap(l,301.0)/2.8,2.0) - pow((b+1.0)/2.6,2.0));
  float dust = clamp((riftBand*0.95 + lanes*0.75) * (0.55 + 0.9*n3) + coalsack*0.85, 0.0, 0.92);
  float I = (disk*lon + halo) * (1.0 - dust) + bulge * (1.0 - dust*0.75);
  // Magellanic Clouds and Andromeda as faint smudges
  I += 0.55*exp(-pow(lwrap(l,280.5)/4.2,2.0) - pow((b+32.9)/2.8,2.0)) * (0.6+0.6*n2);
  I += 0.32*exp(-pow(lwrap(l,302.8)/2.0,2.0) - pow((b+44.3)/1.4,2.0));
  I += 0.22*exp(-pow(lwrap(l,121.2)/1.1,2.0) - pow((b+21.6)/0.45,2.0));
  // unresolved star speckle
  float sp = pow(hash(floor(dir*900.0)), 24.0) * (disk + bulge) * 2.0;
  vec3 cool = vec3(0.78, 0.84, 1.0), warm = vec3(1.0, 0.86, 0.68), dustCol = vec3(0.55, 0.38, 0.3);
  vec3 col = mix(cool, warm, clamp(bulge*0.8 + g(lw,0.0,40.0)*0.35, 0.0, 1.0));
  col = mix(col, dustCol, dust*0.35);
  o = vec4(col * I * 0.72 + sp * 0.75, 1.0);
}`;

const FS_BACKGROUND = `#version 300 es
precision highp float;
in vec2 vNdc; out vec4 o;
uniform mat3 uCamToHor;   // camera basis columns: right, up, forward (horizontal frame)
uniform mat3 uHorToGal;
uniform vec2 uInvScale;   // ndc -> stereographic plane
uniform sampler2D uMilky;
uniform vec3 uSunDir, uMoonDir;
uniform float uSunAlt, uMoonSky, uMoonIllum, uMilkyGain, uRed, uLamp, uTime;
${HORIZON_GLSL}
void main(){
  vec2 P = vNdc * uInvScale;
  float r2 = dot(P,P);
  vec3 c = vec3(4.0*P, 4.0 - r2) / (4.0 + r2);
  vec3 h = normalize(uCamToHor * c);
  float alt = degrees(asin(clamp(h.z,-1.0,1.0)));
  float az = atan(h.x, h.y); if (az < 0.0) az += 6.2831853;
  float horizon = horizonAlt(az);
  float tw = smoothstep(-18.0, -4.0, uSunAlt);
  float day = smoothstep(-4.0, 6.0, uSunAlt);
  float sunAng = acos(clamp(dot(h, uSunDir), -1.0, 1.0));
  float moonAng = acos(clamp(dot(h, uMoonDir), -1.0, 1.0));
  float above = max(alt, 0.0) / 90.0;
  float low = pow(1.0 - above, 5.0);
  vec3 sky = vec3(0.0045, 0.0062, 0.0125);
  sky += vec3(0.012, 0.016, 0.026) * low;                         // airglow and distant towns
  sky += vec3(0.035, 0.07, 0.16) * tw * tw * (0.5 + 0.5*low);      // blue hour
  float glow = exp(-sunAng*1.6) * smoothstep(-17.0, -1.0, uSunAlt);
  sky += vec3(0.62, 0.3, 0.12) * glow * low * (0.35 + 0.65*tw);    // sunset/sunrise band
  sky = mix(sky, vec3(0.28, 0.48, 0.82) * (0.6 + 0.4*(1.0-low)) + vec3(0.6,0.5,0.4)*exp(-sunAng*3.0), day);
  sky += vec3(0.02, 0.035, 0.07) * uMoonSky * (0.4 + 0.6*low);     // moonlit sky
  float moonUp = step(-1.0, dot(uMoonDir, vec3(0,0,1))*90.0);
  sky += vec3(0.9, 0.92, 1.0) * uMoonIllum * moonUp * (0.06*exp(-moonAng*28.0) + 0.02*exp(-moonAng*6.0));
  // Milky Way, washed out by twilight, moonlight and the thick air near the horizon
  vec3 g = uHorToGal * h;
  vec2 uv = vec2(atan(g.y, g.x)/6.2831853 + 0.5, asin(clamp(g.z,-1.0,1.0))/3.14159265 + 0.5);
  uv.x = fract(uv.x + 0.5);
  float mwVis = (1.0 - tw) * (1.0 - 0.75*uMoonSky) * smoothstep(0.0, 25.0, alt) * uMilkyGain;
  sky += texture(uMilky, uv).rgb * mwVis;
  vec3 col = sky;
  float edge = alt - horizon;
  if (edge < 0.0) {
    vec3 ground = vec3(0.006, 0.0065, 0.008) + vec3(0.02, 0.022, 0.03) * (uMoonSky*0.6 + tw*0.8 + day*3.0);
    ground *= 0.65 + 0.35*smoothstep(-12.0, 0.0, alt);
    // red lamp over the dome door (only at the observatory)
    float dAz = mod(az - 3.4907 + 3.14159265, 6.2831853) - 3.14159265;
    vec2 lp = vec2(degrees(dAz), alt - (hills(3.4907) + 0.75));
    float lamp = exp(-dot(lp,lp)*9.0) * 1.6 + exp(-dot(lp*vec2(0.7,1.6),lp*vec2(0.7,1.6))*0.35) * 0.12;
    ground += vec3(1.0, 0.12, 0.06) * lamp * uDome * uLamp;
    col = mix(ground, sky, smoothstep(-0.06, 0.06, edge));
  }
  // dither to kill banding in the dark gradients
  col += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898,78.233)))*43758.5453) - 0.5) / 255.0;
  if (uRed > 0.5) { float lum = dot(col, vec3(0.3, 0.55, 0.15)); col = vec3(lum*1.3, lum*0.12, lum*0.06); }
  o = vec4(col, 1.0);
}`;

const VS_STARS = `#version 300 es
in vec3 aPos; in vec2 aMagBv; in vec3 aColor;
uniform mat3 uToHor, uView;
uniform vec2 uScale;
uniform float uLimMag, uTime, uTwinkle, uPx, uSteady;
out vec3 vColor; out float vAlpha; out float vSpike;
${HORIZON_GLSL}
float hash1(vec3 p){ return fract(sin(dot(p, vec3(127.1,311.7,74.7)))*43758.5453); }
void main(){
  vec3 h = uToHor * aPos;
  vec3 c = uView * h;
  float k = 2.0 / (1.0 + c.z);
  gl_Position = vec4(c.xy * k * uScale, 0.0, 1.0);
  float sinAlt = h.z;
  float alt = degrees(asin(clamp(sinAlt,-1.0,1.0)));
  float az = atan(h.x, h.y); if (az < 0.0) az += 6.2831853;
  float vis = smoothstep(0.0, 0.25, alt - horizonAlt(az)) * step(-0.9, c.z);
  float s = max(sinAlt, 0.0);
  float airmass = 1.0 / (s + 0.025*exp(-11.0*s));
  float m = aMagBv.x + 0.25*(min(airmass, 40.0) - 1.0);
  float rel = uLimMag - m;                         // magnitudes brighter than the limit
  float b = pow(10.0, 0.4*clamp(rel, -1.0, 9.0));  // flux relative to the limit
  float ph = hash1(aPos) * 6.2831853;
  float amp = (0.10 + 0.55*pow(1.0 - s, 3.0)) * uTwinkle * (1.0 - uSteady);
  float tw = 1.0 + amp * (0.6*sin(uTime*(3.1+ph) + ph) + 0.4*sin(uTime*(7.3+ph*0.7) + ph*2.3));
  float size = uPx * (1.6 + 1.7*pow(b, 0.3)) * (1.0 + uSteady*0.35);
  gl_PointSize = size * mix(1.0, tw, 0.35);
  vAlpha = vis * smoothstep(-0.4, 0.8, rel) * clamp(0.22 + 0.16*log2(b + 1.0), 0.0, 1.35) * tw;
  float chroma = clamp(0.35 + 0.08*rel, 0.35, 0.85);
  vColor = mix(vec3(1.0), aColor, chroma);
  vSpike = smoothstep(4.5, 7.5, rel) * (1.0 - uSteady);
}`;

const FS_STARS = `#version 300 es
precision highp float;
in vec3 vColor; in float vAlpha; in float vSpike; out vec4 o;
uniform float uRed;
void main(){
  vec2 d = gl_PointCoord*2.0 - 1.0;
  float r2 = dot(d,d);
  float core = exp(-r2*14.0);
  float halo = exp(-r2*4.5)*0.32 + exp(-r2*1.6)*0.1;
  float spike = (exp(-abs(d.x)*60.0)*exp(-abs(d.y)*2.2) + exp(-abs(d.y)*60.0)*exp(-abs(d.x)*2.2)) * vSpike * 0.5;
  float a = (core + halo + spike) * vAlpha * (1.0 - smoothstep(0.85, 1.0, r2));
  vec3 col = vColor;
  if (uRed > 0.5) { float l = dot(col, vec3(0.3,0.55,0.15)); col = vec3(l, l*0.1, l*0.05); }
  o = vec4(col * a, a);
}`;

const VS_LINES = `#version 300 es
in vec3 aPos;
uniform mat3 uToHor, uView;
uniform vec2 uScale;
out float vA;
${HORIZON_GLSL}
void main(){
  vec3 h = uToHor * aPos;
  vec3 c = uView * h;
  float k = 2.0 / (1.0 + max(c.z, -0.6));
  gl_Position = vec4(c.xy * k * uScale, 0.0, 1.0);
  float alt = degrees(asin(clamp(h.z,-1.0,1.0)));
  float az = atan(h.x, h.y); if (az < 0.0) az += 6.2831853;
  vA = smoothstep(0.3, 2.5, alt - horizonAlt(az)) * smoothstep(-0.4, 0.1, c.z);
}`;
const FS_LINES = `#version 300 es
precision highp float;
in float vA; out vec4 o; uniform float uAlpha, uRed; uniform vec3 uColor;
void main(){ vec3 c = uRed > 0.5 ? vec3(0.9,0.1,0.05) : uColor; o = vec4(c*vA*uAlpha, vA*uAlpha); }`;

const VS_MOON = `#version 300 es
in vec2 aPos; uniform vec2 uCenter, uRadius; out vec2 vUv;
void main(){ vUv = aPos; gl_Position = vec4(uCenter + aPos*uRadius*1.08, 0.0, 1.0); }`;
const FS_MOON = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform vec3 uRight, uUp, uView, uSun, uBodyX, uBodyY, uBodyZ;
uniform float uEarthshine, uVis, uRed;
float hash(vec2 p){ return fract(sin(dot(p, vec2(41.3,289.1)))*43758.5453); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
float mare(vec2 ll, vec2 c, vec2 r){ vec2 d = (ll - c)/r; return exp(-dot(d,d)*1.6); }
void main(){
  vec2 p = vUv*1.08;
  float r2 = dot(p,p);
  if (r2 > 1.0) discard;
  vec3 n = normalize(p.x*uRight + p.y*uUp - sqrt(1.0 - r2)*uView);
  float lon = degrees(atan(dot(n,uBodyY), dot(n,uBodyX)));
  float lat = degrees(asin(clamp(dot(n,uBodyZ),-1.0,1.0)));
  vec2 ll = vec2(lon, lat);
  float m = mare(ll, vec2(-16.,33.), vec2(17.,13.)) + mare(ll, vec2(17.,28.), vec2(9.,8.)) + mare(ll, vec2(31.,8.), vec2(12.,9.))
          + mare(ll, vec2(59.,17.), vec2(6.,5.)) + mare(ll, vec2(51.,-8.), vec2(8.,9.)) + mare(ll, vec2(35.,-15.), vec2(5.,5.))
          + mare(ll, vec2(-17.,-21.), vec2(10.,8.)) + mare(ll, vec2(-55.,15.), vec2(17.,28.)) + mare(ll, vec2(-39.,-24.), vec2(5.,5.))
          + mare(ll, vec2(0.,56.), vec2(35.,4.))*0.6;
  float tex = noise(ll*0.35)*0.5 + noise(ll*1.1)*0.3 + noise(ll*3.7)*0.2;
  float albedo = mix(0.95, 0.52, clamp(m, 0.0, 1.0)) * (0.86 + 0.24*tex);
  albedo += 0.35*exp(-dot((ll-vec2(-11.,-43.))/vec2(3.,3.),(ll-vec2(-11.,-43.))/vec2(3.,3.)));
  float lit = smoothstep(-0.02, 0.12, dot(n, uSun));
  float limb = 0.82 + 0.18*sqrt(1.0 - r2);
  vec3 col = vec3(1.0, 0.98, 0.93) * albedo * limb * (lit + uEarthshine);
  float a = smoothstep(1.0, 0.97, r2) * uVis;
  if (uRed > 0.5) { float l = dot(col, vec3(0.3,0.55,0.15)); col = vec3(l, l*0.1, l*0.05); }
  o = vec4(col*a, a);
}`;

// Compile and link without asking for the result: status queries block until the driver is done
// (about a second for the Milky Way shader on D3D), so they wait for finish() once linking is complete.
function compile(gl, vs, fs) {
  const p = gl.createProgram();
  const sh = [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].map(([type, src]) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    gl.attachShader(p, s);
    return s;
  });
  gl.linkProgram(p);
  return { p, sh, u: null };
}

function finish(gl, prog) {
  if (!gl.getProgramParameter(prog.p, gl.LINK_STATUS)) {
    throw new Error(prog.sh.map((s) => gl.getShaderInfoLog(s)).join(' ') + gl.getProgramInfoLog(prog.p));
  }
  prog.u = {};
  const n = gl.getProgramParameter(prog.p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) {
    const name = gl.getActiveUniform(prog.p, i).name;
    prog.u[name] = gl.getUniformLocation(prog.p, name);
  }
}

/** B-V colour index -> approximate RGB of a blackbody at the Ballesteros temperature. */
export function bvToRgb(bv) {
  const t = 4600 * (1 / (0.92 * bv + 1.7) + 1 / (0.92 * bv + 0.62)) / 100;
  const r = t <= 66 ? 255 : 329.7 * Math.pow(t - 60, -0.1332);
  const g = t <= 66 ? 99.47 * Math.log(t) - 161.12 : 288.12 * Math.pow(t - 60, -0.0755);
  const b = t >= 66 ? 255 : t <= 19 ? 0 : 138.52 * Math.log(t - 10) - 305.04;
  const c = [r, g, b].map((x) => Math.min(255, Math.max(0, x)) / 255);
  const m = Math.max(...c);
  return c.map((x) => x / m);
}
export const bvToKelvin = (bv) => Math.round(4600 * (1 / (0.92 * bv + 1.7) + 1 / (0.92 * bv + 0.62)));

export function createSky(canvas, { stars, sky, reducedMotion = false, lowPower = false }) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, premultipliedAlpha: false, powerPreference: lowPower ? 'low-power' : 'default' });
  if (!gl) return null;

  const state = {
    lat: 54.65, lon: -2.35, time: Date.now(), az: 160, alt: 28, fov: 100,
    lines: true, red: false, dome: true, adapt: reducedMotion ? 1 : 0, milky: 1,
    w: 1, h: 1, dpr: 1, dirty: true, raf: 0, running: false,
  };
  const listeners = new Set();

  // --- buffers -------------------------------------------------------------
  const quad = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const moonQuad = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, moonQuad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);

  const n = stars.length / 5;
  const pos = new Float32Array(n * 3);
  const magBv = new Float32Array(n * 2);
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    pos[i * 3] = stars[i * 5] / 32767;
    pos[i * 3 + 1] = stars[i * 5 + 1] / 32767;
    pos[i * 3 + 2] = stars[i * 5 + 2] / 32767;
    magBv[i * 2] = stars[i * 5 + 3] / 100;
    magBv[i * 2 + 1] = stars[i * 5 + 4] / 100;
    col.set(bvToRgb(magBv[i * 2 + 1]), i * 3);
  }
  const mkBuf = (data) => {
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    return b;
  };
  const starBufs = { pos: mkBuf(pos), magBv: mkBuf(magBv), col: mkBuf(col) };

  // constellation lines, subdivided along great circles and trimmed near the stars
  const segs = [];
  for (let k = 0; k < sky.lines.length; k += 2) {
    const a = sky.lines[k], b = sky.lines[k + 1];
    const A = [pos[a * 3], pos[a * 3 + 1], pos[a * 3 + 2]], B = [pos[b * 3], pos[b * 3 + 1], pos[b * 3 + 2]];
    const ang = Math.acos(Math.min(1, A[0] * B[0] + A[1] * B[1] + A[2] * B[2]));
    const gap = Math.min(0.9 * DEG, ang * 0.2);
    const steps = Math.max(1, Math.ceil(ang / (2.5 * DEG)));
    let prev = null;
    for (let s = 0; s <= steps; s++) {
      const t = (gap + (ang - 2 * gap) * (s / steps)) / ang;
      const p = slerp(A, B, ang, t);
      if (prev) segs.push(...prev, ...p);
      prev = p;
    }
  }
  const lineBuf = mkBuf(new Float32Array(segs));
  const lineCount = segs.length / 3;
  const planetBuf = gl.createBuffer();

  // --- programs ------------------------------------------------------------
  const P = {
    milky: compile(gl, VS_QUAD, FS_MILKYWAY),
    bg: compile(gl, VS_QUAD, FS_BACKGROUND),
    stars: compile(gl, VS_STARS, FS_STARS),
    lines: compile(gl, VS_LINES, FS_LINES),
    moon: compile(gl, VS_MOON, FS_MOON),
  };
  const planetPos = gl.createBuffer(), planetMag = gl.createBuffer(), planetCol = gl.createBuffer();
  let V = null, vPlanets = null, milkyTex = null;
  // everything that needs a linked program waits until the driver reports all five done
  function setup() {
    for (const x of Object.values(P)) finish(gl, x);
    const vao = (prog, attrs) => {
      const v = gl.createVertexArray();
      gl.bindVertexArray(v);
      for (const [name, buf, size] of attrs) {
        const loc = gl.getAttribLocation(prog.p, name);
        if (loc < 0) continue;
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
      }
      gl.bindVertexArray(null);
      return v;
    };
    V = {
      milky: vao(P.milky, [['aPos', quad, 2]]),
      bg: vao(P.bg, [['aPos', quad, 2]]),
      stars: vao(P.stars, [['aPos', starBufs.pos, 3], ['aMagBv', starBufs.magBv, 2], ['aColor', starBufs.col, 3]]),
      lines: vao(P.lines, [['aPos', lineBuf, 3]]),
      moon: vao(P.moon, [['aPos', moonQuad, 2]]),
    };
    // planets reuse the star program with their own small buffers
    vPlanets = vao(P.stars, [['aPos', planetPos, 3], ['aMagBv', planetMag, 2], ['aColor', planetCol, 3]]);

    // --- Milky Way texture (once) --------------------------------------------
    const tw = lowPower ? 1024 : 2048;
    milkyTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, milkyTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, tw, tw / 2, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, milkyTex, 0);
    gl.viewport(0, 0, tw, tw / 2);
    gl.useProgram(P.milky.p);
    gl.bindVertexArray(V.milky);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(fb);
  }
  const pk = gl.getExtension('KHR_parallel_shader_compile');
  const ready = new Promise((resolve, reject) => {
    const poll = () => {
      try {
        if (pk && !Object.values(P).every((x) => gl.getProgramParameter(x.p, pk.COMPLETION_STATUS_KHR))) return requestAnimationFrame(poll);
        setup();
        resolve();
      } catch (err) {
        reject(err);
      }
    };
    poll();
  });

  // --- per-frame derived values ---------------------------------------------
  let F = null; // frame cache, recomputed when time/location/view change
  function compute() {
    const t = state.time;
    const M = horizonMatrix(lst(t, state.lon), state.lat);
    const Pm = precessionMatrix(t);
    const toHor = mulMat3(M, Pm);
    const azr = state.az * DEG, altr = state.alt * DEG;
    const f = [Math.cos(altr) * Math.sin(azr), Math.cos(altr) * Math.cos(azr), Math.sin(altr)];
    const r = [Math.cos(azr), -Math.sin(azr), 0];
    const u = cross(r, f);
    const view = [...r, ...u, ...f]; // rows
    const minDim = Math.min(state.w, state.h);
    const K = minDim / 2 / (2 * Math.tan((state.fov * DEG) / 4));
    const scale = [K / (state.w / 2), K / (state.h / 2)];
    const sun = sunPosition(t);
    const sunH = mulMat3Vec(M, vecFromRaDec(sun.ra, sun.dec));
    const sunAlt = altAzFromVec(sunH).alt;
    const moon = moonTopo(t, state.lat, state.lon);
    const moonEq = vecFromRaDec(moon.ra, moon.dec);
    const moonH = mulMat3Vec(M, moonEq);
    // light direction at the Moon: towards the Sun, seen from the Moon
    const sunVec = vecFromRaDec(sun.ra, sun.dec).map((x) => x * sun.distKm);
    const moonVec = moonEq.map((x) => x * moon.distKm);
    const lightH = norm(mulMat3Vec(M, sunVec.map((x, i) => x - moonVec[i])));
    const poleH = mulMat3Vec(M, [0, 0, 1]);
    const planets = planetPositions(t).map((p) => ({ ...p, h: mulMat3Vec(M, vecFromRaDec(p.ra, p.dec)) }));
    const moonUp = moon.alt > -1 ? 1 : 0;
    const moonSky = Math.pow(moon.illum, 1.5) * smooth(-2, 20, moon.alt);
    const twilight = smooth(-18, -1, sunAlt);
    const zoomGain = Math.max(0, Math.log2(90 / state.fov)) * 1.1;
    const lim = 6.6 - 8.2 * Math.pow(twilight, 1.25) - 1.7 * moonSky + Math.min(zoomGain, 1.6);
    F = { M, toHor, view, scale, K, sunH, sunAlt, moon, moonH, lightH, poleH, planets, moonUp, moonSky, lim };
    for (const fn of listeners) fn(F);
  }

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, lowPower ? 1.5 : 2);
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (w === state.w && h === state.h && dpr === state.dpr) return;
    Object.assign(state, { w, h, dpr });
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    state.dirty = true;
  }

  let t0 = performance.now();
  function draw(now) {
    if (!V) return;
    resize();
    if (state.dirty || !F) {
      compute();
      state.dirty = false;
    }
    const time = (now - t0) / 1000;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.disable(gl.BLEND);

    // background
    const camToHor = transpose3(F.view); // columns r,u,f
    const invK = [state.w / 2 / F.K, state.h / 2 / F.K];
    const horToGal = mulMat3(GAL, transpose3(F.toHor));
    gl.useProgram(P.bg.p);
    gl.bindVertexArray(V.bg);
    const ub = P.bg.u;
    gl.uniformMatrix3fv(ub.uCamToHor, true, camToHor);
    gl.uniformMatrix3fv(ub.uHorToGal, true, horToGal);
    gl.uniform2fv(ub.uInvScale, invK);
    gl.uniform3fv(ub.uSunDir, F.sunH);
    gl.uniform3fv(ub.uMoonDir, F.moonH);
    gl.uniform1f(ub.uSunAlt, F.sunAlt);
    gl.uniform1f(ub.uMoonSky, F.moonSky);
    gl.uniform1f(ub.uMoonIllum, F.moon.illum);
    gl.uniform1f(ub.uMilkyGain, state.milky * smooth(0.25, 1, state.adapt));
    gl.uniform1f(ub.uRed, state.red ? 1 : 0);
    gl.uniform1f(ub.uDome, state.dome ? 1 : 0);
    gl.uniform1f(ub.uLamp, 1);
    gl.uniform1f(ub.uTime, time);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, milkyTex);
    gl.uniform1i(ub.uMilky, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    // constellation lines
    if (state.lines) {
      gl.useProgram(P.lines.p);
      gl.bindVertexArray(V.lines);
      const ul = P.lines.u;
      gl.uniformMatrix3fv(ul.uToHor, true, F.toHor);
      gl.uniformMatrix3fv(ul.uView, true, F.view);
      gl.uniform2fv(ul.uScale, F.scale);
      gl.uniform1f(ul.uAlpha, 0.17 * smooth(0.5, 1, state.adapt) * (1 - 0.6 * smooth(-10, 0, F.sunAlt)));
      gl.uniform3fv(ul.uColor, [0.72, 0.78, 0.95]);
      gl.uniform1f(ul.uRed, state.red ? 1 : 0);
      gl.uniform1f(ul.uDome, state.dome ? 1 : 0);
      gl.drawArrays(gl.LINES, 0, lineCount);
    }

    // stars: draw only those that can be seen (sorted bright to faint)
    gl.useProgram(P.stars.p);
    const us = P.stars.u;
    const lim = -1.5 + (F.lim + 1.5) * easeOut(state.adapt);
    gl.uniformMatrix3fv(us.uToHor, true, F.toHor);
    gl.uniformMatrix3fv(us.uView, true, F.view);
    gl.uniform2fv(us.uScale, F.scale);
    gl.uniform1f(us.uLimMag, lim);
    gl.uniform1f(us.uTime, time);
    gl.uniform1f(us.uTwinkle, reducedMotion ? 0 : 1);
    gl.uniform1f(us.uPx, state.dpr);
    gl.uniform1f(us.uSteady, 0);
    gl.uniform1f(us.uRed, state.red ? 1 : 0);
    gl.uniform1f(us.uDome, state.dome ? 1 : 0);
    gl.bindVertexArray(V.stars);
    gl.drawArrays(gl.POINTS, 0, countBrighter(magBv, n, lim + 1));

    // planets: steady light, drawn with an identity "to horizontal" matrix
    const pp = F.planets.filter((p) => p.mag < lim + 1);
    if (pp.length) {
      gl.bindBuffer(gl.ARRAY_BUFFER, planetPos);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pp.flatMap((p) => norm(p.h))), gl.DYNAMIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, planetMag);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pp.flatMap((p) => [p.mag, 0])), gl.DYNAMIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, planetCol);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pp.flatMap((p) => PLANET_COLOR[p.name])), gl.DYNAMIC_DRAW);
      gl.uniformMatrix3fv(us.uToHor, true, [1, 0, 0, 0, 1, 0, 0, 0, 1]);
      gl.uniform1f(us.uSteady, 1);
      gl.bindVertexArray(vPlanets);
      gl.drawArrays(gl.POINTS, 0, pp.length);
    }

    // the Moon, drawn 3.2x its true size so its phase reads on a phone
    const mp = projectRaw(F.moonH);
    if (mp && F.moon.alt > -2) {
      const angR = Math.atan(1737.4 / F.moon.distKm) * 3.2;
      const radPx = F.K * 2 * Math.tan(angR / 2) * (2 / (1 + mp.z)) / 1;
      const axes = localAxes(F.moonH);
      gl.useProgram(P.moon.p);
      gl.bindVertexArray(V.moon);
      const um = P.moon.u;
      gl.uniform2fv(um.uCenter, [mp.ndc[0], mp.ndc[1]]);
      gl.uniform2fv(um.uRadius, [radPx / (state.w / 2), radPx / (state.h / 2)]);
      gl.uniform3fv(um.uRight, axes.right);
      gl.uniform3fv(um.uUp, axes.up);
      gl.uniform3fv(um.uView, F.moonH);
      gl.uniform3fv(um.uSun, F.lightH);
      const bx = F.moonH.map((x) => -x);
      const bz = norm(sub(F.poleH, F.moonH.map((x) => x * dot(F.poleH, F.moonH))));
      gl.uniform3fv(um.uBodyX, bx);
      gl.uniform3fv(um.uBodyY, cross(bz, bx));
      gl.uniform3fv(um.uBodyZ, bz);
      gl.uniform1f(um.uEarthshine, 0.05 * Math.pow(1 - F.moon.illum, 2));
      gl.uniform1f(um.uVis, smooth(-2, 1.5, F.moon.alt) * smooth(0.2, 0.9, state.adapt));
      gl.uniform1f(um.uRed, state.red ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }
  }

  function countBrighter(mb, count, m) {
    let lo = 0, hi = count;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (mb[mid * 2] < m) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  /** Horizontal vector -> { ndc, px (CSS px), z }, or null when behind the camera. */
  function projectRaw(h) {
    if (!F) compute();
    const c = mulMat3Vec(F.view, h);
    if (c[2] < -0.85) return null;
    const k = 2 / (1 + c[2]);
    const ndc = [c[0] * k * F.scale[0], c[1] * k * F.scale[1]];
    return { ndc, px: [(ndc[0] + 1) * state.w / 2, (1 - ndc[1]) * state.h / 2], z: c[2] };
  }
  // tangent vectors at h that map to screen +x and +y (stereographic is conformal, so this is exact up to scale)
  function localAxes(h) {
    const base = projectRaw(h).ndc;
    let t1 = norm(sub([F.view[0], F.view[1], F.view[2]], h.map((x) => x * dot(h, F.view.slice(0, 3)))));
    let t2 = cross(h, t1);
    const e = 1e-4;
    const d = (t) => {
      const p = projectRaw(norm(h.map((x, i) => x + t[i] * e))).ndc;
      return [(p[0] - base[0]) * state.w, (p[1] - base[1]) * state.h];
    };
    const d1 = d(t1), d2 = d(t2);
    const det = d1[0] * d2[1] - d2[0] * d1[1];
    const right = norm(t1.map((x, i) => (d2[1] * x - d1[1] * t2[i]) / det));
    const up = norm(t1.map((x, i) => (-d2[0] * x + d1[0] * t2[i]) / det));
    return { right, up };
  }

  let lastNow = 0;
  function frame(now) {
    if (!state.running) return;
    if (state.adapt < 1) {
      // time-based, so slow GPUs reach full dark adaptation in ~3.5 s too
      state.adapt = Math.min(1, state.adapt + Math.min(now - (lastNow || now - 16), 250) / 3500);
      state.dirty = true;
    }
    lastNow = now;
    draw(now);
    state.raf = requestAnimationFrame(frame);
  }

  const api = {
    gl,
    state,
    /** Resolves once the shaders have linked; rejects if they failed. */
    ready,
    get frame() { if (!F) compute(); return F; },
    set(patch) {
      Object.assign(state, patch);
      state.alt = Math.max(-5, Math.min(89.9, state.alt));
      state.fov = Math.max(12, Math.min(150, state.fov));
      state.az = ((state.az % 360) + 360) % 360;
      state.dirty = true;
      if (!state.running) requestAnimationFrame((t) => draw(t));
    },
    onFrame(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    project(h) { return projectRaw(h); },
    /** Screen point (CSS px) -> horizontal unit vector. */
    unproject(x, y) {
      if (!F) compute();
      const ndc = [(x / state.w) * 2 - 1, 1 - (y / state.h) * 2];
      const P2 = [ndc[0] / F.scale[0], ndc[1] / F.scale[1]];
      const r2 = P2[0] ** 2 + P2[1] ** 2;
      const c = [(4 * P2[0]) / (4 + r2), (4 * P2[1]) / (4 + r2), (4 - r2) / (4 + r2)];
      return norm(mulMat3Vec(transpose3(F.view), c));
    },
    starHorizontal(i) {
      if (!F) compute();
      return mulMat3Vec(F.toHor, [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]]);
    },
    starMag: (i) => magBv[i * 2],
    starBv: (i) => magBv[i * 2 + 1],
    starCount: n,
    start() {
      if (state.running) return;
      state.running = true;
      t0 = performance.now() - 1000;
      state.raf = requestAnimationFrame(frame);
    },
    stop() {
      state.running = false;
      cancelAnimationFrame(state.raf);
    },
    renderOnce() { requestAnimationFrame((t) => draw(t)); },
  };
  return api;
}

function slerp(A, B, ang, t) {
  const s = Math.sin(ang);
  const a = Math.sin((1 - t) * ang) / s, b = Math.sin(t * ang) / s;
  return [A[0] * a + B[0] * b, A[1] * a + B[1] * b, A[2] * a + B[2] * b];
}
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const norm = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const easeOut = (t) => 1 - Math.pow(1 - t, 2.2);
