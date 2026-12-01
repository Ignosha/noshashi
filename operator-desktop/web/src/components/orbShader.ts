/*
 * The orb, ray-marched in 3D as clear glass. Each pixel's ray meets a
 * sphere at the origin and is marched through it, gathering light from thin
 * ribbons where a warped noise field crosses a level, so the colour has real
 * depth and turns as the sphere turns. The glass itself is mostly clear: its
 * opacity comes from the ribbons, the Fresnel rim and the highlights, so the
 * window's material shows through the orb. Outside, a soft glow falls off
 * and reaches zero well inside the canvas, so no edge of the canvas shows.
 *
 * Colours are NOSHASHI's: telemetry teal, deep teal, paper, gold and a cool
 * slate for depth. uDark switches between the light and dark themes.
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

void main() {
  // NOSHASHI: telemetry teal, deep teal, paper, gold, slate.
  vec3 TEAL = mix(vec3(0.17, 0.48, 0.39), vec3(0.52, 0.78, 0.68), uDark);
  vec3 DEEP = mix(vec3(0.10, 0.33, 0.28), vec3(0.21, 0.52, 0.44), uDark);
  vec3 PAPER = mix(vec3(0.60, 0.82, 0.74), vec3(0.93, 0.91, 0.86), uDark);
  vec3 GOLD = mix(vec3(0.56, 0.39, 0.07), vec3(0.85, 0.71, 0.45), uDark);
  vec3 SLATE = mix(vec3(0.24, 0.36, 0.42), vec3(0.56, 0.70, 0.76), uDark);

  vec2 uv = vUv * 2.0 - 1.0;
  float t = uTime;
  vec3 ro = vec3(0.0, 0.0, 3.2);
  vec3 rd = normalize(vec3(uv, -2.6));

  float R = 1.0 + 0.012 * sin(t * 1.1) + 0.05 * uEnergy;
  float b = dot(ro, rd);
  float c = dot(ro, ro) - R * R;
  float h = b * b - c;
  float ang = atan(uv.y, uv.x);

  // Outer glow: teal, stronger when the Operator is active, gone by the canvas edge.
  float dist = length(cross(ro, rd));
  float glowAmt = exp(-max(dist - R, 0.0) * (8.0 - 3.0 * uEnergy)) * (0.12 + 0.5 * uEnergy + 0.15 * uListen);
  glowAmt *= 1.0 - smoothstep(0.7, 0.96, length(uv));
  vec3 glowCol = mix(TEAL, GOLD, 0.5 + 0.5 * sin(ang + t * 0.5) * 0.35);

  if (h < 0.0) {
    gl_FragColor = vec4(min(glowCol * glowAmt, vec3(glowAmt * 0.75)), glowAmt * 0.75);
    return;
  }

  float sh = sqrt(h);
  float t0 = -b - sh;
  float t1 = -b + sh;
  vec3 P = ro + rd * t0;
  vec3 N = P / R;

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
    // Silk: thin luminous sheets where the field crosses its middle.
    float sheet = exp(-pow((f - 0.5) * (9.0 - 3.0 * uEnergy), 2.0));
    float sheet2 = exp(-pow((w.x - 0.55) * 10.0, 2.0)) * 0.4;
    vec3 col = mix(mix(DEEP, TEAL, smoothstep(0.25, 0.75, w.y)), mix(SLATE, PAPER, smoothstep(0.45, 0.85, w.z)), smoothstep(-0.7, 0.7, x.y + (w.x - 0.5)));
    col = mix(col, GOLD, smoothstep(0.74, 0.92, w.z) * 0.7);
    float core = 1.0 - 0.4 * smoothstep(0.0, 0.8, 1.0 - length(x) / R);
    acc += col * (sheet + sheet2) * core * dt;
  }
  vec3 vol = acc * (1.15 + 1.2 * uEnergy + 0.3 * uListen);

  // The glass: a clear body, an iridescent-free Fresnel rim in paper and
  // teal, a studio reflection, and a key light up and to the left.
  float cosT = max(dot(-rd, N), 0.0);
  float fres = pow(1.0 - cosT, 2.6);
  vec3 refl = reflect(rd, N);
  float studio = smoothstep(0.2, 0.95, refl.y) * 0.5;
  float spec = pow(max(dot(refl, normalize(vec3(-0.45, 0.6, 0.66))), 0.0), 80.0);
  float spec2 = pow(max(dot(refl, normalize(vec3(0.55, -0.5, 0.67))), 0.0), 22.0) * 0.15;
  vec3 rimCol = mix(TEAL, PAPER, 0.55 + 0.25 * sin(ang * 2.0 + t * 0.3));

  vol *= mix(1.35, 1.0, uDark);
  vec3 light = vol + fres * rimCol * (0.7 + 0.8 * uEnergy) + studio * (0.15 + 0.6 * fres) * PAPER + vec3(spec * 1.1 + spec2);
  light = 1.0 - exp(-light * 1.3);

  // Opacity comes from what is lit; the body itself stays mostly clear.
  float lum = dot(light, vec3(0.3333));
  float alpha = clamp(0.1 + 0.16 * (1.0 - uDark) + lum * (0.95 + 0.35 * (1.0 - uDark)) + fres * 0.4, 0.0, 0.96);
  // In daylight the glass is tinted rather than lit: deepen it a little.
  light *= mix(0.82, 1.0, uDark);

  // A hair of anti-aliasing at the limb, blending into the glow.
  float px = 2.4 / uRes.x;
  float edge = 1.0 - smoothstep(R - 1.6 * px, R, dist);
  vec3 premul = mix(min(glowCol * glowAmt, vec3(glowAmt * 0.75)), min(light, vec3(alpha)), edge);
  float a = mix(glowAmt * 0.75, alpha, edge);
  gl_FragColor = vec4(premul, a);
}
`;
