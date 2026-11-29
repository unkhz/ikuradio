// Serene Nordic winter mood backgrounds for `ikuradio · joulu`, powered by the
// shared multi-pass WebGL engine (`/shaders.js`):
//   - forest:    far-away misty snowy hills under soft moonlight and drifting snow
//   - window:    real multi-pass optical frosted glass (dendritic ice-flower crystals
//                refracting a Gaussian-blurred snowy winter twilight landscape)
//   - stove:     macro close-up of undulating warm firelight and slow-moving flame edges
//   - aurora:    Lapland revontulet (emerald, teal & violet curtains) over a distant snowy fell
//   - starlight: radiant Christmas Star (Joulutähti) and winter mist over a quiet far horizon
//
// ?scene=<name> pins one scene; ?time=<seconds> freezes time; ?frost=<0..1> overrides frosted glass.

import { createSpaceRenderer } from '/shaders.js'

const scenes = ['forest', 'window', 'stove', 'aurora', 'starlight']

const sceneFragment = `
precision highp float;
uniform vec2 u_resolution;
uniform float u_time;
uniform float u_dpr;
uniform float u_scene;
uniform float u_seed;
uniform vec2 u_place;
uniform float u_frost;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.04 + 13.7; a *= 0.5; }
  return v;
}
mat2 turn(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }

// Layered ethereal slow-motion snowfall field shared by outdoor winter scenes
float snowField(vec2 p, float t, float density) {
  float total = 0.0;
  for (int layer = 0; layer < 3; layer++) {
    float fl = float(layer);
    float scale = 5.8 + fl * 4.5;
    float speed = 0.028 + fl * 0.014;
    float sway = sin(t * (0.10 + fl * 0.04) + p.y * 1.9 + fl * 3.1) * (0.11 - fl * 0.02);
    vec2 q = vec2(p.x + sway + fl * 1.7 + u_seed * 4.0, p.y + t * speed) * scale;
    vec2 cell = floor(q);
    vec2 f = fract(q) - 0.5;
    vec2 jitter = (vec2(hash(cell + fl * 11.0), hash(cell + fl * 29.0)) - 0.5) * 0.62;
    float present = step(1.0 - density * (0.13 - fl * 0.022), hash(cell * 1.3 + fl * 7.3));
    float flake = smoothstep(0.23 - fl * 0.04, 0.03, length(f - jitter));
    total += present * flake * (0.85 - fl * 0.22);
  }
  return clamp(total, 0.0, 1.0);
}

// 1. Far-away misty snowy wilderness hills under pale winter moonlight — zero foreground scribbles
vec4 forest(vec2 p, float t) {
  float skyH = clamp((p.y + 1.0) * 0.5, 0.0, 1.0);
  vec3 sky = mix(vec3(0.08, 0.19, 0.26), vec3(0.02, 0.05, 0.11), skyH);

  vec2 moonPos = vec2(0.42 - u_seed * 0.45, 0.52);
  float moonHalo = exp(-length(p - moonPos) * 2.2) * 0.5 + exp(-length(p - moonPos) * 6.5) * 0.55;
  float mistCloud = fbm(vec2(p.x * 1.6 + t * 0.04 + u_seed * 5.0, p.y * 2.2 - t * 0.02));
  sky += vec3(0.55, 0.72, 0.84) * moonHalo * (0.65 + 0.35 * mistCloud);

  float rFar = -0.18 + 0.14 * sin(p.x * 1.15 + u_seed * 6.0) + 0.05 * cos(p.x * 2.6 + 1.2);
  float rMid = -0.40 + 0.12 * sin(p.x * 1.45 - u_seed * 4.0 + 2.1) + 0.04 * sin(p.x * 3.1);
  float rLow = -0.64 + 0.09 * sin(p.x * 1.8 + u_seed * 8.0 + 0.7) + 0.03 * cos(p.x * 3.8);

  float farMask = smoothstep(rFar + 0.07, rFar - 0.05, p.y);
  float midMask = smoothstep(rMid + 0.06, rMid - 0.04, p.y);
  float lowMask = smoothstep(rLow + 0.05, rLow - 0.04, p.y);

  float valleyMist = fbm(vec2(p.x * 2.0 - t * 0.05 + u_seed * 3.0, p.y * 3.4))
                   * exp(-abs(p.y - rMid - 0.05) * 5.0);
  float ridgeGlow = smoothstep(0.08, 0.0, abs(p.y - rFar)) * 0.28
                  + smoothstep(0.07, 0.0, abs(p.y - rMid)) * 0.36
                  + smoothstep(0.06, 0.0, abs(p.y - rLow)) * 0.42;

  vec3 color = sky;
  color = mix(color, vec3(0.07, 0.16, 0.21), farMask * 0.72);
  color += vec3(0.38, 0.58, 0.68) * valleyMist * 0.55;
  color = mix(color, vec3(0.05, 0.12, 0.16), midMask * 0.8);
  color = mix(color, vec3(0.03, 0.09, 0.11), lowMask * 0.86);
  color += vec3(0.62, 0.80, 0.90) * ridgeGlow * (0.55 + 0.45 * moonHalo);

  float flakes = snowField(p, t, 0.78);
  color += vec3(0.86, 0.93, 1.0) * flakes * 0.68;
  float energy = clamp(0.14 + moonHalo * 0.48 + valleyMist * 0.45 + ridgeGlow * 0.55 + flakes * 0.62, 0.0, 1.0);
  return vec4(color, energy);
}

// 2. Far-away Nordic winter twilight scene viewed through frosted window glass
//    (rendered clean here, then Gaussian bokeh-blurred and refracted through dendritic ice crystals)
vec4 windowLandscape(vec2 p, float t) {
  float cloudDrift = fbm(vec2(p.x * 1.1 + t * 0.025 + u_seed * 5.0, p.y * 1.4));
  // Deep Nordic blue-hour twilight sky above -> quiet misty slate horizon
  vec3 sky = mix(vec3(0.24, 0.36, 0.45), vec3(0.38, 0.50, 0.60), smoothstep(-0.1, 0.85, p.y));
  sky += vec3(0.06, 0.08, 0.10) * (cloudDrift - 0.5);

  // Far twilight snowfield along the lower third
  float snowLine = -0.44 + 0.05 * sin(p.x * 1.6 + u_seed * 4.0);
  float inSnow = smoothstep(snowLine + 0.04, snowLine - 0.04, p.y);
  vec3 snowCol = mix(vec3(0.34, 0.44, 0.54), vec3(0.22, 0.32, 0.42), smoothstep(snowLine, -1.0, p.y));

  // Distant evergreen forest band across the middle horizon
  float canopyTop = 0.04 + 0.14 * sin(p.x * 2.4 + u_seed * 7.0) + 0.09 * fbm(vec2(p.x * 5.5 + u_seed * 9.0, 1.0));
  float inForest = smoothstep(canopyTop + 0.06, canopyTop - 0.06, p.y) * smoothstep(snowLine - 0.05, snowLine + 0.08, p.y);

  // Soft out-of-focus dark winter tree silhouettes rising past the frosted pane
  float trunks = 0.0;
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float tx = -0.85 + fi * 0.56 + (hash(vec2(fi, u_seed * 3.0)) - 0.5) * 0.22;
    float sway = sin(t * 0.16 + fi * 1.9) * 0.015;
    float lean = (hash(vec2(fi + 5.0, u_seed)) - 0.5) * 0.12 * p.y;
    float width = 0.09 + 0.06 * hash(vec2(fi + 9.0, u_seed));
    trunks = max(trunks, smoothstep(width + 0.08, width * 0.25, abs(p.x - tx + sway + lean)));
  }

  // Gentle distant warm cottage-light glint far across the snow
  vec2 farGlowPos = vec2((u_seed - 0.5) * 0.5, snowLine + 0.08);
  float farWarmth = exp(-length(p - farGlowPos) * 3.6) * (0.75 + 0.25 * sin(t * 0.8));

  // Slow-motion snowfall drifting outside beyond the frosted pane
  float outSnow = snowField(p * 0.9, t * 0.55, 0.72);

  vec3 color = mix(sky, snowCol, inSnow);
  color = mix(color, vec3(0.03, 0.10, 0.13), inForest * 0.90);
  color = mix(color, vec3(0.015, 0.05, 0.075), trunks * 0.80);
  color += vec3(0.75, 0.52, 0.28) * farWarmth * 0.22 + vec3(0.78, 0.88, 0.96) * outSnow * 0.35;
  return vec4(color, 0.55);
}

// 3. Macro flame edge (stove): extreme close-up of ethereal slow-motion firelight & embers — no logs or firebox
vec4 stove(vec2 p, float t) {
  float drift = t * 0.075;
  vec2 q = vec2(p.x * 1.15, p.y * 0.85 - drift);
  float w1 = fbm(q * 1.55 + vec2(u_seed * 5.0, 0.0));
  float w2 = fbm(q * 2.75 + vec2(w1 * 1.6, -t * 0.05));
  float w3 = fbm(vec2(p.x * 2.1 + w2 * 1.25, p.y * 1.6 - drift * 1.3 + u_seed * 9.0));

  float waveA = sin(p.x * 1.85 + p.y * 0.9 - t * 0.09 + w1 * 3.6) * 0.36;
  float waveB = sin(p.x * 1.25 - p.y * 0.7 - t * 0.065 + w2 * 3.2 + 2.1) * 0.42;
  float ribbonA = exp(-abs(p.y + 0.18 - waveA) * 2.4) * (0.55 + 0.45 * w2);
  float ribbonB = exp(-abs(p.y - 0.16 - waveB) * 2.8) * (0.45 + 0.55 * w3);

  float baseHeat = smoothstep(0.95, -0.95, p.y + (w1 - 0.5) * 0.45);
  float flameEdge = clamp(ribbonA * 0.78 + ribbonB * 0.58 + baseHeat * w3 * 0.55, 0.0, 1.0);
  float brightCrest = smoothstep(0.56, 0.96, flameEdge) * (0.65 + 0.35 * sin(t * 0.22 + w2 * 5.0));

  vec2 eq = vec2(p.x * 5.2 + sin(t * 0.11 + p.y * 2.2) * 0.4, p.y * 5.2 - t * 0.09 + u_seed * 11.0);
  vec2 ei = floor(eq);
  vec2 ef = fract(eq) - 0.5;
  float ember = step(0.94, hash(ei + 3.1)) * smoothstep(0.22, 0.03, length(ef)) * (0.5 + 0.5 * sin(t * 0.42 + hash(ei) * 6.28));

  vec3 deepBg = vec3(0.06, 0.025, 0.02);
  vec3 crimson = vec3(0.58, 0.14, 0.04);
  vec3 amber = vec3(0.92, 0.44, 0.10);
  vec3 gold = vec3(1.0, 0.78, 0.36);

  vec3 color = mix(deepBg, crimson, clamp(baseHeat * 0.75 + flameEdge * 0.5, 0.0, 1.0));
  color = mix(color, amber, smoothstep(0.22, 0.78, flameEdge));
  color = mix(color, gold, brightCrest * 0.72);
  color += vec3(1.0, 0.72, 0.30) * ember * 0.75;

  float breath = 0.92 + 0.08 * sin(t * 0.28 + w1 * 2.0);
  color *= breath;
  float energy = clamp(0.14 + baseHeat * 0.25 + flameEdge * 0.68 + brightCrest * 0.28 + ember * 0.5, 0.0, 0.95);
  return vec4(color, energy);
}

// 4. Lapland Aurora (Revontulet): slow ethereal emerald, arctic teal, and violet curtains over a clean distant fell
vec4 aurora(vec2 p, float t) {
  float waveA = sin(p.x * 2.1 + t * 0.11 + u_seed * 6.0) * 0.22 + 0.18 * sin(p.x * 4.3 - t * 0.075);
  float waveB = sin(p.x * 1.6 - t * 0.085 + u_seed * 11.0) * 0.28 + 0.15;
  float bandA = exp(-abs(p.y - waveA - 0.18) * 3.8);
  float bandB = exp(-abs(p.y - waveB - 0.34) * 4.6);
  float rays = 0.55 + 0.45 * fbm(vec2(p.x * 7.5 + t * 0.05, p.y * 1.4 - t * 0.035 + u_seed * 4.0));
  float curtainA = bandA * rays * smoothstep(-0.35, 0.55, p.y);
  float curtainB = bandB * (0.5 + 0.5 * fbm(vec2(p.x * 5.2 - t * 0.045, p.y * 2.0))) * smoothstep(-0.2, 0.7, p.y);

  vec3 emerald = vec3(0.14, 0.95, 0.58);
  vec3 teal = vec3(0.12, 0.68, 0.85);
  vec3 violet = vec3(0.72, 0.28, 0.88);
  vec3 light = mix(emerald, teal, smoothstep(0.1, 0.65, p.y)) * curtainA * 1.15
             + mix(teal, violet, smoothstep(0.25, 0.85, p.y)) * curtainB * 0.9;

  float fell = -0.62 + 0.14 * sin(p.x * 1.35 + u_seed * 5.0) + 0.04 * cos(p.x * 2.9);
  float inFell = smoothstep(fell + 0.04, fell - 0.03, p.y);
  float snowRim = smoothstep(0.06, 0.0, abs(p.y - fell)) * 0.48;
  float flakes = snowField(p, t * 0.75, 0.42);

  vec3 color = mix(light + vec3(0.03, 0.07, 0.11), vec3(0.04, 0.10, 0.12), inFell * 0.85);
  color += vec3(0.55, 0.92, 0.85) * snowRim * (0.4 + curtainA) + vec3(0.88, 0.96, 1.0) * flakes * 0.52;
  float energy = clamp(0.12 + curtainA * 0.92 + curtainB * 0.72 + snowRim * 0.45 + flakes * 0.48, 0.0, 1.0);
  return vec4(color, energy);
}

// 5. Starlight (Joulutähti): radiant Christmas Star and winter stardust mist over a quiet far horizon
vec4 starlight(vec2 p, float t) {
  vec2 s = vec2((hash(vec2(u_seed, 3.0)) - 0.5) * 0.38, 0.30 + 0.12 * hash(vec2(u_seed, 7.0)));
  vec2 d = p - s;
  float r = length(d);
  float pulse = 0.92 + 0.08 * sin(t * 0.32);

  float beam1 = exp(-abs(d.x) * 20.0) * exp(-abs(d.y) * 1.55) + exp(-abs(d.y) * 20.0) * exp(-abs(d.x) * 1.9);
  vec2 dr = turn(0.785398) * d;
  float beam2 = (exp(-abs(dr.x) * 28.0) * exp(-abs(dr.y) * 3.1) + exp(-abs(dr.y) * 28.0) * exp(-abs(dr.x) * 3.1)) * 0.52;
  float core = exp(-r * 5.2) * 0.95 + exp(-r * 1.55) * 0.42;
  float star = (core + beam1 * 0.78 + beam2) * pulse;

  vec2 mw = turn(0.45) * p;
  float dustWave = exp(-pow((mw.y - 0.12 * sin(mw.x * 1.6 + t * 0.08)) * 2.4, 2.0))
                 * fbm(vec2(mw.x * 2.4 + t * 0.03 + u_seed * 6.0, mw.y * 3.2));

  float horizon = -0.68 + 0.09 * sin(p.x * 1.2 + u_seed * 4.0) + 0.03 * cos(p.x * 2.7);
  float inGround = smoothstep(horizon + 0.05, horizon - 0.04, p.y);
  float rim = smoothstep(0.06, 0.0, abs(p.y - horizon)) * 0.38;

  vec3 sky = mix(vec3(0.04, 0.10, 0.19), vec3(0.02, 0.05, 0.12), clamp((p.y + 1.0) * 0.5, 0.0, 1.0));
  sky += vec3(0.24, 0.36, 0.54) * dustWave * 0.45;
  float flakes = snowField(p, t * 0.55, 0.48);

  vec3 color = sky + mix(vec3(0.95, 0.72, 0.38), vec3(1.0, 0.95, 0.82), clamp(core, 0.0, 1.0)) * star * 0.88;
  color = mix(color, vec3(0.03, 0.07, 0.11), inGround * 0.85);
  color += vec3(0.76, 0.84, 0.94) * rim * (0.5 + 0.5 * pulse) + vec3(0.86, 0.93, 1.0) * flakes * 0.55;
  float energy = clamp(0.12 + dustWave * 0.35 + star * 0.78 + rim * 0.4 + flakes * 0.45, 0.0, 0.95);
  return vec4(color, energy);
}

void main() {
  vec2 p = (gl_FragCoord.xy - 0.5 * u_resolution) / min(u_resolution.x, u_resolution.y) * 2.0;
  float t = u_time;
  if (u_scene < 0.5) gl_FragColor = forest(p, t);
  else if (u_scene < 1.5) gl_FragColor = windowLandscape(p, t);
  else if (u_scene < 2.5) gl_FragColor = stove(p, t);
  else if (u_scene < 3.5) gl_FragColor = aurora(p, t);
  else gl_FragColor = starlight(p, t);
}
`

const api = createSpaceRenderer({
  canvas: document.getElementById('space'),
  scenes,
  sceneFragment,
  nightBg: [0.027, 0.078, 0.071],
  dotGain: 0.55,
  initialSeed: 0.24,
  frostForScene: (name) => (name === 'window' ? 1.0 : 0.0),
  starsForScene: (name) => (name === 'window' || name === 'stove' ? 0.0 : 1.0),
  onSceneChange(active, all) {
    document.documentElement.dataset.scene = active
    dispatchEvent(new CustomEvent('joulu:scene', { detail: { scene: active, scenes: all } }))
  },
})

window.space = api
