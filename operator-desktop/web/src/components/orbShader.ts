/*
 * The orb, ray-marched in 3D. A glass sphere sits at the origin; each
 * pixel's ray is intersected with it, then marched through the inside,
 * gathering light from thin ribbons where a warped noise field crosses a
 * level, so the colour has real depth and turns as the sphere turns. The
 * surface adds an iridescent Fresnel rim, a studio reflection and two
 * specular lights; outside the sphere a soft glow falls off with distance.
 *
 * WebGL 1 / GLSL ES 1.00 for the WebKit in macOS Monterey. The noise is a
 * small hashed value noise written here.
 */
export const VERTEX = `
attribute vec2 aPos;
varying vec2 vUv;
void main() { vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }
`;

export const FRAGMENT = `
precision highp float;
uniform vec2 uRes;
uniform float uTime;
uniform float uEnergy;
uniform float uThink;
uniform float uListen;
uniform vec2 uTilt;
uniform float uSteps;
varying vec2 vUv;

float hash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float noise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1.0, 0.0, 0.0)), f.x),
                 mix(hash(i + vec3(0.0, 1.0, 0.0)), hash(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
             mix(mix(hash(i + vec3(0.0, 0.0, 1.0)), hash(i + vec3(1.0, 0.0, 1.0)), f.x),
                 mix(hash(i + vec3(0.0, 1.0, 1.0)), hash(i + vec3(1.0, 1.0, 1.0)), f.x), f.y), f.z);
}
float fbm(vec3 p) {
  float a = 0.5;
  float s = 0.0;
  for (int i = 0; i < 3; i++) {
    s += a * noise(p);
    p = p * 2.07 + vec3(1.7, 9.2, 3.1);
    a *= 0.5;
  }
  return s / 0.875;
}
mat3 rotY(float a) { float c = cos(a); float s = sin(a); return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c); }
mat3 rotX(float a) { float c = cos(a); float s = sin(a); return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c); }

const vec3 PINK = vec3(1.0, 0.24, 0.56);
const vec3 VIOLET = vec3(0.50, 0.36, 1.0);
const vec3 BLUE = vec3(0.16, 0.66, 1.0);
const vec3 TEAL = vec3(0.12, 0.90, 0.76);
const vec3 AMBER = vec3(1.0, 0.70, 0.30);

vec3 iridescent(float x) { return 0.5 + 0.5 * cos(6.2831 * (vec3(0.0, 0.33, 0.67) + x)); }

void main() {
  vec2 uv = vUv * 2.0 - 1.0;
  float t = uTime;
  vec3 ro = vec3(0.0, 0.0, 3.2);
  vec3 rd = normalize(vec3(uv, -2.6));

  // The sphere breathes at rest and swells with the voice.
  float R = 1.0 + 0.012 * sin(t * 1.1) + 0.05 * uEnergy;
  float b = dot(ro, rd);
  float c = dot(ro, ro) - R * R;
  float h = b * b - c;

  // Distance from the ray to the centre, for the outer glow.
  float dist = length(cross(ro, rd));
  float glowAmt = exp(-max(dist - R, 0.0) * (7.0 - 2.5 * uEnergy)) * (0.22 + 0.55 * uEnergy + 0.15 * uListen);
  // Fade to nothing well before the canvas edge, so no square shows.
  glowAmt *= 1.0 - smoothstep(0.78, 0.99, length(uv));
  float ang = atan(uv.y, uv.x);
  vec3 glowCol = mix(VIOLET, PINK, 0.5 + 0.5 * sin(ang + t * 0.6)) * 0.7 + mix(BLUE, TEAL, 0.5 + 0.5 * sin(ang * 2.0 - t * 0.4)) * 0.5;

  if (h < 0.0) {
    gl_FragColor = vec4(glowCol * glowAmt, glowAmt * 0.9);
    return;
  }

  float sh = sqrt(h);
  float t0 = -b - sh;
  float t1 = -b + sh;
  vec3 P = ro + rd * t0;
  vec3 N = P / R;

  // The field turns slowly, swirls while thinking, and leans toward the pointer.
  mat3 turn = rotY(t * 0.21 + uThink * t * 0.7 + uTilt.x * 0.6) * rotX(sin(t * 0.13) * 0.35 + uTilt.y * 0.5);

  vec3 acc = vec3(0.0);
  float steps = uSteps;
  float dt = (t1 - t0) / steps;
  for (int i = 0; i < 28; i++) {
    if (float(i) >= steps) break;
    vec3 x = ro + rd * (t0 + (float(i) + 0.5) * dt);
    vec3 q = turn * x * 1.35;
    vec3 w = vec3(noise(q * 1.1 + vec3(0.0, 0.0, t * 0.23)), noise(q * 1.1 + vec3(5.2, 1.3, 2.8 - t * 0.19)), noise(q * 1.1 + vec3(1.7, 9.2, 4.1 + t * 0.17)));
    float f = fbm(q * 1.25 + w * 2.2 + vec3(t * 0.06, -t * 0.05, t * 0.08));
    // Thin luminous sheets where the field crosses its middle: silk.
    float sheet = exp(-pow((f - 0.5) * (9.0 - 3.0 * uEnergy), 2.0));
    float sheet2 = exp(-pow((w.x - 0.55) * 10.0, 2.0)) * 0.45;
    vec3 col = mix(mix(VIOLET, PINK, smoothstep(0.25, 0.75, w.y)), mix(BLUE, TEAL, smoothstep(0.3, 0.7, w.z)), smoothstep(-0.6, 0.6, x.y + (w.x - 0.5)));
    col = mix(col, AMBER, smoothstep(0.72, 0.9, w.z) * 0.6);
    float core = 1.0 - 0.45 * smoothstep(0.0, 0.8, 1.0 - length(x) / R);
    acc += col * (sheet + sheet2) * core * dt;
  }
  float gain = 1.25 + 1.3 * uEnergy + 0.35 * uListen;
  vec3 col = acc * gain;

  // Glass surface.
  float cosT = max(dot(-rd, N), 0.0);
  float fres = pow(1.0 - cosT, 3.0);
  vec3 refl = reflect(rd, N);
  float studio = smoothstep(0.15, 0.95, refl.y) * 0.35 + smoothstep(0.6, 1.0, -refl.x) * 0.08;
  vec3 rim = mix(vec3(1.0), iridescent(ang / 6.2831 + t * 0.05 + refl.y * 0.3), 0.75);
  col = col * (1.0 - 0.35 * fres) + fres * rim * (0.65 + 0.9 * uEnergy) + studio * (0.25 + 0.75 * fres);
  float spec = pow(max(dot(refl, normalize(vec3(-0.45, 0.6, 0.66))), 0.0), 90.0) * 1.1;
  float spec2 = pow(max(dot(refl, normalize(vec3(0.55, -0.5, 0.67))), 0.0), 24.0) * 0.12;
  col += vec3(spec + spec2);

  col = 1.0 - exp(-col * 1.25);
  col = max(col, vec3(0.03, 0.03, 0.04));
  // A hair of anti-aliasing at the limb.
  float edge = smoothstep(0.0, 0.035, cosT);
  vec3 outC = mix(glowCol * glowAmt, col, edge);
  float a = mix(glowAmt * 0.9, 1.0, edge);
  gl_FragColor = vec4(outC, a);
}
`;

/** A slow aurora of the orb's colours, for the home view's backdrop. */
export const AURORA = `
precision mediump float;
uniform vec2 uRes;
uniform float uTime;
uniform vec2 uPointer;
uniform float uEnergy;
varying vec2 vUv;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) {
  float s = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) { s += a * noise(p); p = p * 2.02 + 7.3; a *= 0.5; }
  return s;
}
void main() {
  vec2 uv = vUv;
  vec2 p = (uv - 0.5) * vec2(uRes.x / uRes.y, 1.0);
  float t = uTime * 0.05;
  vec2 warp = vec2(fbm(p * 1.4 + t), fbm(p * 1.4 - t + 3.1));
  float f = fbm(p * 1.1 + warp * 1.6 + uPointer * 0.15);
  float band = smoothstep(0.35, 0.75, f) * smoothstep(1.0, 0.2, length(p - vec2(0.0, 0.08)) * 1.3);
  vec3 a = vec3(0.50, 0.36, 1.0);
  vec3 b = vec3(1.0, 0.24, 0.56);
  vec3 c = vec3(0.12, 0.78, 0.86);
  vec3 col = mix(mix(a, b, warp.x), c, smoothstep(0.4, 0.8, warp.y));
  float glow = band * (0.13 + 0.12 * uEnergy);
  // Grain keeps the gradient from banding on wide displays.
  float grain = (hash(uv * uRes + fract(uTime)) - 0.5) * 0.012;
  gl_FragColor = vec4(col * glow + grain, glow + abs(grain));
}
`;
