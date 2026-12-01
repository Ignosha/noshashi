/*
 * The orb, ray-marched in 3D as clear glass holding liquid colour.
 *
 * Each pixel's ray meets a sphere and is marched through it. Inside, a
 * noise field is warped twice over (a warp of a warp), so the colour folds
 * and flows like ink in water; thin silk sheets glow where the field
 * crosses its middle. The surface itself ripples: low harmonics of the
 * angle move its edge gently at rest and more when the Operator listens or
 * speaks. The glass is mostly clear, so the window shows through it; a
 * Fresnel rim, a studio reflection and a key light make it read as glass.
 * Outside, a soft glow reaches zero well inside the canvas: no square.
 *
 * Colours are the Siri-like set: pink, violet, blue, teal and amber.
 * uDark adapts the glass to the light or dark theme.
 *
 * WebGL 1 / GLSL ES 1.00 for the WebKit in macOS Monterey. Output is
 * premultiplied alpha. The noise is a small hashed value noise written here.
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
uniform float uDark;
varying vec2 vUv;

const vec3 PINK = vec3(1.0, 0.23, 0.55);
const vec3 VIOLET = vec3(0.49, 0.36, 1.0);
const vec3 BLUE = vec3(0.18, 0.71, 1.0);
const vec3 TEAL = vec3(0.14, 0.88, 0.75);
const vec3 AMBER = vec3(1.0, 0.71, 0.28);

float hash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float noise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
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
    p = p * 2.03 + vec3(1.7, 9.2, 3.1);
    a *= 0.5;
  }
  return s / 0.875;
}
mat3 rotY(float a) { float c = cos(a); float s = sin(a); return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c); }
mat3 rotX(float a) { float c = cos(a); float s = sin(a); return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c); }

void main() {
  vec2 uv = vUv * 2.0 - 1.0;
  float t = uTime;
  float ang = atan(uv.y, uv.x);
  vec3 ro = vec3(0.0, 0.0, 3.2);
  vec3 rd = normalize(vec3(uv, -2.6));

  // A liquid edge: slow low harmonics, always moving a little, more with the voice.
  float ripple = (0.014 + 0.05 * uEnergy) * (0.55 * sin(ang * 2.0 + t * 0.9) + 0.3 * sin(ang * 3.0 - t * 1.3 + 1.7) + 0.15 * sin(ang * 5.0 + t * 2.1));
  float R = 1.0 + 0.018 * sin(t * 0.8) + 0.05 * uEnergy + ripple;

  float b = dot(ro, rd);
  float c = dot(ro, ro) - R * R;
  float h = b * b - c;
  float dist = length(cross(ro, rd));

  // Outer glow in the orb's colours, gone before the canvas edge.
  float glowAmt = exp(-max(dist - R, 0.0) * (7.5 - 3.0 * uEnergy)) * (0.16 + 0.55 * uEnergy + 0.15 * uListen) * mix(0.75, 1.0, uDark);
  glowAmt *= 1.0 - smoothstep(0.7, 0.96, length(uv));
  vec3 glowCol = mix(VIOLET, PINK, 0.5 + 0.5 * sin(ang + t * 0.6)) * 0.6 + mix(BLUE, TEAL, 0.5 + 0.5 * sin(ang * 2.0 - t * 0.4)) * 0.5;
  vec3 glowPre = min(glowCol * glowAmt, vec3(glowAmt * 0.8));

  if (h < 0.0) {
    gl_FragColor = vec4(glowPre, glowAmt * 0.8);
    return;
  }

  float sh = sqrt(h);
  float t0 = -b - sh;
  float t1 = -b + sh;
  vec3 N = normalize(ro + rd * t0);

  mat3 turn = rotY(t * 0.17 + uThink * t * 0.6 + uTilt.x * 0.6) * rotX(sin(t * 0.11) * 0.4 + uTilt.y * 0.5);

  vec3 acc = vec3(0.0);
  float steps = uSteps;
  float dt = (t1 - t0) / steps;
  float flow = t * (0.16 + 0.22 * uEnergy + 0.3 * uThink);
  for (int i = 0; i < 28; i++) {
    if (float(i) >= steps) break;
    vec3 x = ro + rd * (t0 + (float(i) + 0.5) * dt);
    vec3 q = turn * x * 1.2;
    // A warp of a warp: the colour folds and flows like ink in water.
    vec3 w1 = vec3(noise(q + vec3(0.0, 0.0, flow)), noise(q + vec3(5.2, 1.3, 2.8 - flow)), noise(q + vec3(1.7, 9.2, 4.1 + flow)));
    vec3 w2 = vec3(noise(q * 1.3 + w1 * 2.4 + vec3(flow * 0.7, 0.0, 0.0)), noise(q * 1.3 + w1 * 2.4 + vec3(3.1, -flow * 0.6, 7.7)), 0.0);
    float f = fbm(q * 1.1 + vec3(w2.xy, w1.z) * 2.6);
    // Silk: soft luminous sheets where the field crosses its middle.
    float sheet = exp(-pow((f - 0.5) * (7.0 - 2.0 * uEnergy), 2.0));
    float sheet2 = exp(-pow((w2.x - 0.55) * 8.0, 2.0)) * 0.45;
    vec3 col = mix(mix(VIOLET, PINK, smoothstep(0.25, 0.75, w1.y)), mix(BLUE, TEAL, smoothstep(0.3, 0.7, w2.y)), smoothstep(-0.6, 0.6, x.y + (w1.x - 0.5) * 1.4));
    col = mix(col, AMBER, smoothstep(0.72, 0.9, w1.z) * 0.6);
    float core = 1.0 - 0.4 * smoothstep(0.0, 0.8, 1.0 - length(x) / R);
    acc += col * (sheet + sheet2) * core * dt;
  }
  vec3 vol = acc * (1.2 + 1.25 * uEnergy + 0.3 * uListen);

  // The glass: Fresnel rim in the orb's colours, a studio reflection, a key light.
  float cosT = max(dot(-rd, N), 0.0);
  float fres = pow(1.0 - cosT, 2.6);
  vec3 refl = reflect(rd, N);
  float studio = smoothstep(0.2, 0.95, refl.y) * 0.45;
  float spec = pow(max(dot(refl, normalize(vec3(-0.45, 0.6, 0.66))), 0.0), 80.0);
  float spec2 = pow(max(dot(refl, normalize(vec3(0.55, -0.5, 0.67))), 0.0), 22.0) * 0.15;
  vec3 rimCol = mix(mix(VIOLET, BLUE, 0.5 + 0.5 * sin(ang + t * 0.4)), vec3(1.0), 0.35);

  vec3 light = vol + fres * rimCol * (0.75 + 0.85 * uEnergy) + studio * (0.15 + 0.6 * fres) + vec3(spec * 1.1 + spec2);
  light = 1.0 - exp(-light * 1.3);
  // On a white window the colour has to carry itself: keep it saturated.
  light = mix(light * 0.9, light, uDark);

  float lum = dot(light, vec3(0.3333));
  float alpha = clamp(0.1 + 0.12 * (1.0 - uDark) + lum * (0.95 + 0.3 * (1.0 - uDark)) + fres * 0.4, 0.0, 0.96);

  float px = 2.4 / uRes.x;
  float edge = 1.0 - smoothstep(R - 1.6 * px, R, dist);
  vec3 premul = mix(glowPre, min(light, vec3(alpha)), edge);
  float a = mix(glowAmt * 0.8, alpha, edge);
  gl_FragColor = vec4(premul, a);
}
`;
