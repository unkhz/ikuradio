// Serene Nordic winter mood backgrounds for `ikuradio · joulu`, powered by the
// shared multi-pass WebGL engine (`/shaders.js`). Each of the 24 Advent doors
// reveals its own unique slow-motion optical background — naive dot-art in front,
// timeless slow-motion light physics behind, zero foreground scribbles:
//   0  forest:     far-away misty snowy hills under pale moonlight & slow snow
//   1  window:     optical dendritic frosted glass over a Gaussian-blurred twilight landscape
//   2  stove:      extreme macro close-up of slow-motion flame edges & embers
//   3  aurora:     Lapland revontulet (emerald, teal & violet curtains) over a distant fell
//   4  starlight:  radiant Joulutähti & winter stardust over a quiet far horizon
//   5  bokeh:      out-of-focus Christmas lights (kuusenvalot) in slow depth-of-field parallax
//   6  kaamos:     Lapland polar blue hour (sininen hetki) over a frozen horizon
//   7  halo:       subzero 22-degree ice-crystal moon halo, light pillar & diamond dust
//   8  embers:     macro late-night birch coals (hiillos) breathing softly in dark ash
//   9  steam:      slow-motion curling warm sauna/glögi vapor backlit in freezing air
//   10 drift:      long silky horizontal snow spindrift ribbons (tuisku) in slow motion
//   11 blackice:   looking down through dark frozen lake ice (musta jää) at bubbles & caustics
//   12 glacier:    sub-surface glacial crevasse blue light filtering through arctic ice strata
//   13 candle:     macro golden beeswax flame halo breathing softly in dark winter air
//   14 snowfall:   hypnotic multi-depth slow-motion macro bokeh snowflakes in deep night
//   15 frostbloom: warm candlelit amber windowpane refracted through dendritic frosted glass
//   16 moonbow:    pale nocturnal lunar rainbow arc suspended in freezing silver mist
//   17 polar:      ultra-slow circumpolar starlight trails wheeling around Polaris
//   18 hearth:     indirect warm terracotta firelight dancing softly across dark stone shadows
//   19 icicle:     vertical prism light-refraction columns of melting crystal ice & droplets
//   20 tundra:     vast pale moonlit snow desert beneath sweeping violet high winter clouds
//   21 thaw:       slow-motion concentric ripples on dark icy winter water catching starlight
//   22 lichen:     macro frost-rimmed silver-jade arctic lichen & hoarfrost crystal shimmer
//   23 vellamo:    deep dark winter Baltic sea swells rolling beneath pale silver moon-glitter
//
// ?scene=<name> pins one scene (dev/QA only); ?time=<seconds> freezes time; ?frost=<0..1> overrides frosted glass.

import { createSpaceRenderer } from '/shaders.js'

const scenes = [
  'forest',
  'window',
  'stove',
  'aurora',
  'starlight',
  'bokeh',
  'kaamos',
  'halo',
  'embers',
  'steam',
  'drift',
  'blackice',
  'glacier',
  'candle',
  'snowfall',
  'frostbloom',
  'moonbow',
  'polar',
  'hearth',
  'icicle',
  'tundra',
  'thaw',
  'lichen',
  'vellamo',
]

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
vec2 hash2(vec2 p) {
  return vec2(
    fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453),
    fract(sin(dot(p, vec2(269.5, 183.3))) * 43758.5453)
  );
}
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
float ridged(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) {
    float n = 1.0 - abs(noise(p) * 2.0 - 1.0);
    v += a * n * n;
    p = p * 2.08 + 11.4;
    a *= 0.5;
  }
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

// 0. Far-away misty snowy wilderness hills under pale winter moonlight
vec4 forest(vec2 p, float t) {
  float skyH = clamp((p.y + 1.0) * 0.5, 0.0, 1.0);
  vec3 sky = mix(vec3(0.08, 0.19, 0.26), vec3(0.02, 0.05, 0.11), skyH);

  vec2 moonPos = vec2(0.42 - u_seed * 0.45, 0.52);
  float moonHalo = exp(-length(p - moonPos) * 2.2) * 0.5 + exp(-length(p - moonPos) * 6.5) * 0.55;
  float mistCloud = fbm(vec2(p.x * 1.6 + t * 0.02 + u_seed * 5.0, p.y * 2.2 - t * 0.01));
  sky += vec3(0.55, 0.72, 0.84) * moonHalo * (0.65 + 0.35 * mistCloud);

  float rFar = -0.18 + 0.14 * sin(p.x * 1.15 + u_seed * 6.0) + 0.05 * cos(p.x * 2.6 + 1.2);
  float rMid = -0.40 + 0.12 * sin(p.x * 1.45 - u_seed * 4.0 + 2.1) + 0.04 * sin(p.x * 3.1);
  float rLow = -0.64 + 0.09 * sin(p.x * 1.8 + u_seed * 8.0 + 0.7) + 0.03 * cos(p.x * 3.8);

  float farMask = smoothstep(rFar + 0.07, rFar - 0.05, p.y);
  float midMask = smoothstep(rMid + 0.06, rMid - 0.04, p.y);
  float lowMask = smoothstep(rLow + 0.05, rLow - 0.04, p.y);

  float valleyMist = fbm(vec2(p.x * 2.0 - t * 0.022 + u_seed * 3.0, p.y * 3.4))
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

// 1. Far-away Nordic winter twilight scene viewed through optical frosted glass
vec4 windowLandscape(vec2 p, float t) {
  float cloudDrift = fbm(vec2(p.x * 1.1 + t * 0.016 + u_seed * 5.0, p.y * 1.4));
  vec3 sky = mix(vec3(0.24, 0.36, 0.45), vec3(0.38, 0.50, 0.60), smoothstep(-0.1, 0.85, p.y));
  sky += vec3(0.06, 0.08, 0.10) * (cloudDrift - 0.5);

  float snowLine = -0.44 + 0.05 * sin(p.x * 1.6 + u_seed * 4.0);
  float inSnow = smoothstep(snowLine + 0.04, snowLine - 0.04, p.y);
  vec3 snowCol = mix(vec3(0.34, 0.44, 0.54), vec3(0.22, 0.32, 0.42), smoothstep(snowLine, -1.0, p.y));

  float canopyTop = 0.04 + 0.14 * sin(p.x * 2.4 + u_seed * 7.0) + 0.09 * fbm(vec2(p.x * 5.5 + u_seed * 9.0, 1.0));
  float inForest = smoothstep(canopyTop + 0.06, canopyTop - 0.06, p.y) * smoothstep(snowLine - 0.05, snowLine + 0.08, p.y);

  float trunks = 0.0;
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float tx = -0.85 + fi * 0.56 + (hash(vec2(fi, u_seed * 3.0)) - 0.5) * 0.22;
    float sway = sin(t * 0.08 + fi * 1.9) * 0.012;
    float lean = (hash(vec2(fi + 5.0, u_seed)) - 0.5) * 0.12 * p.y;
    float width = 0.09 + 0.06 * hash(vec2(fi + 9.0, u_seed));
    trunks = max(trunks, smoothstep(width + 0.08, width * 0.25, abs(p.x - tx + sway + lean)));
  }

  vec2 farGlowPos = vec2((u_seed - 0.5) * 0.5, snowLine + 0.08);
  float farWarmth = exp(-length(p - farGlowPos) * 3.6) * (0.78 + 0.22 * sin(t * 0.28));
  float outSnow = snowField(p * 0.9, t * 0.85, 0.72);

  vec3 color = mix(sky, snowCol, inSnow);
  color = mix(color, vec3(0.03, 0.10, 0.13), inForest * 0.90);
  color = mix(color, vec3(0.015, 0.05, 0.075), trunks * 0.80);
  color += vec3(0.75, 0.52, 0.28) * farWarmth * 0.22 + vec3(0.78, 0.88, 0.96) * outSnow * 0.35;
  return vec4(color, 0.55);
}

// 2. Macro flame edge (stove): extreme close-up of ethereal slow-motion firelight & embers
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

// 3. Lapland Aurora (Revontulet): slow ethereal emerald, arctic teal, and violet curtains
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

// 4. Starlight (Joulutähti): radiant Christmas Star and winter stardust mist over a quiet far horizon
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
  float dustWave = exp(-pow((mw.y - 0.12 * sin(mw.x * 1.6 + t * 0.04)) * 2.4, 2.0))
                 * fbm(vec2(mw.x * 2.4 + t * 0.018 + u_seed * 6.0, mw.y * 3.2));

  float horizon = -0.68 + 0.09 * sin(p.x * 1.2 + u_seed * 4.0) + 0.03 * cos(p.x * 2.7);
  float inGround = smoothstep(horizon + 0.05, horizon - 0.04, p.y);
  float rim = smoothstep(0.06, 0.0, abs(p.y - horizon)) * 0.38;

  vec3 sky = mix(vec3(0.04, 0.10, 0.19), vec3(0.02, 0.05, 0.12), clamp((p.y + 1.0) * 0.5, 0.0, 1.0));
  sky += vec3(0.24, 0.36, 0.54) * dustWave * 0.45;
  float flakes = snowField(p, t * 0.6, 0.48);

  vec3 color = sky + mix(vec3(0.95, 0.72, 0.38), vec3(1.0, 0.95, 0.82), clamp(core, 0.0, 1.0)) * star * 0.88;
  color = mix(color, vec3(0.03, 0.07, 0.11), inGround * 0.85);
  color += vec3(0.76, 0.84, 0.94) * rim * (0.5 + 0.5 * pulse) + vec3(0.86, 0.93, 1.0) * flakes * 0.55;
  float energy = clamp(0.12 + dustWave * 0.35 + star * 0.78 + rim * 0.4 + flakes * 0.45, 0.0, 0.95);
  return vec4(color, energy);
}

// 5. Out-of-focus Christmas lights (bokeh / kuusenvalot): creamy circular optical bokeh discs in slow parallax
vec4 bokeh(vec2 p, float t) {
  vec3 color = mix(vec3(0.02, 0.045, 0.045), vec3(0.04, 0.035, 0.03), clamp((p.y + 1.0) * 0.5, 0.0, 1.0));
  float energy = 0.10;

  for (int layer = 0; layer < 3; layer++) {
    float fl = float(layer);
    float scale = 1.6 + fl * 1.15;
    vec2 drift = vec2(sin(t * (0.04 + fl * 0.015) + fl * 2.1) * 0.14, -t * (0.012 + fl * 0.008));
    vec2 q = (p + drift) * scale + vec2(u_seed * 9.0 + fl * 4.3, fl * 7.1);
    vec2 cell = floor(q);
    vec2 f = fract(q);

    for (int y = -1; y <= 1; y++) {
      for (int x = -1; x <= 1; x++) {
        vec2 g = vec2(float(x), float(y));
        vec2 id = cell + g;
        vec2 rnd = hash2(id + fl * 17.3);
        if (hash(id * 1.7 + fl * 5.0) < 0.46) continue;

        vec2 center = g + 0.18 + 0.64 * rnd;
        vec2 d = f - center;
        float r = length(d);
        float rad = (0.36 - fl * 0.06) * (0.65 + 0.55 * rnd.x);
        float softness = 0.14 + (2.0 - fl) * 0.06;
        // Creamy defocused lens disc with a whisper of bright optical edge ring
        float disc = smoothstep(rad + softness, rad - softness * 0.7, r);
        float ring = smoothstep(softness * 1.1, 0.0, abs(r - rad * 0.82)) * 0.28;
        float glow = exp(-r * (2.6 + fl * 0.9)) * 0.35;

        float twinkle = 0.72 + 0.28 * sin(t * (0.22 + 0.35 * rnd.y) + rnd.x * 6.2832);
        float huePick = hash(id * 3.1 + fl * 11.7);
        vec3 orbCol = vec3(1.0, 0.76, 0.34); // warm candle gold
        if (huePick < 0.22) orbCol = vec3(0.92, 0.26, 0.24); // deep cranberry ruby
        else if (huePick < 0.48) orbCol = vec3(0.98, 0.52, 0.18); // warm amber
        else if (huePick > 0.84) orbCol = vec3(0.84, 0.92, 0.98); // frosty ice white

        float intensity = (disc * 0.55 + ring + glow) * twinkle * (0.48 + fl * 0.16);
        color += orbCol * intensity;
        energy += intensity * 0.72;
      }
    }
  }
  return vec4(color, clamp(energy, 0.0, 0.95));
}

// 6. Polar blue hour (kaamos / sininen hetki): Lapland twilight horizon gradient & slow high ice clouds
vec4 kaamos(vec2 p, float t) {
  float horizon = -0.34 + 0.03 * sin(p.x * 0.9 + u_seed * 4.0);
  float above = clamp((p.y - horizon) / (1.0 - horizon), 0.0, 1.0);
  float below = clamp((horizon - p.y) / (1.0 + horizon), 0.0, 1.0);

  // Authentic Lapland polar blue-hour vertical spectrum
  vec3 zenith = vec3(0.02, 0.045, 0.13);
  vec3 cobalt = vec3(0.07, 0.18, 0.38);
  vec3 violet = vec3(0.28, 0.20, 0.38);
  vec3 peach = vec3(0.76, 0.44, 0.34);

  vec3 sky = mix(peach, violet, smoothstep(0.0, 0.22, above));
  sky = mix(sky, cobalt, smoothstep(0.18, 0.58, above));
  sky = mix(sky, zenith, smoothstep(0.50, 0.98, above));

  // Slow drifting stratospheric nacreous/ice clouds catching low twilight
  float cloud1 = fbm(vec2(p.x * 1.4 + t * 0.014 + u_seed * 6.0, p.y * 3.8 - t * 0.005));
  float cloud2 = fbm(vec2(p.x * 2.6 - t * 0.01 + u_seed * 11.0, p.y * 5.2));
  float cloudBand = smoothstep(0.42, 0.82, cloud1 * 0.65 + cloud2 * 0.35) * smoothstep(0.02, 0.35, above) * smoothstep(0.92, 0.35, above);
  sky += mix(vec3(0.55, 0.38, 0.56), vec3(0.88, 0.58, 0.44), smoothstep(0.45, 0.05, above)) * cloudBand * 0.42;

  // Vast quiet frozen lake / expanse below softly mirroring the twilight glow
  float ripple = fbm(vec2(p.x * 3.0 + t * 0.012, below * 10.0 + u_seed * 5.0));
  vec3 iceSurface = mix(peach * 0.42, cobalt * 0.28, smoothstep(0.0, 0.55, below));
  iceSurface = mix(iceSurface, vec3(0.02, 0.05, 0.10), smoothstep(0.35, 0.95, below));
  iceSurface += vec3(0.42, 0.32, 0.38) * ripple * exp(-below * 3.5) * 0.35;

  float isSky = smoothstep(horizon - 0.03, horizon + 0.03, p.y);
  float horizonGlow = exp(-abs(p.y - horizon) * 14.0) * (0.85 + 0.15 * sin(t * 0.18 + p.x * 1.2));
  vec3 color = mix(iceSurface, sky, isSky) + vec3(0.86, 0.56, 0.42) * horizonGlow * 0.38;
  float energy = clamp(0.14 + horizonGlow * 0.65 + cloudBand * 0.45 + smoothstep(0.7, 0.0, above) * 0.35, 0.0, 0.92);
  return vec4(color, energy);
}

// 7. Subzero moon halo & diamond dust (halo / pakkashalo): 22-degree ice-crystal optics
vec4 halo(vec2 p, float t) {
  vec2 c = vec2((hash(vec2(u_seed, 4.0)) - 0.5) * 0.26, 0.18 + 0.10 * hash(vec2(u_seed, 9.0)));
  vec2 d = p - c;
  float r = length(d);
  float breath = 0.92 + 0.08 * sin(t * 0.24);

  // Soft diffused winter moon core through freezing ice fog
  float moon = exp(-r * 6.0) * 0.85 + exp(-r * 2.1) * 0.35;
  // Real 22-degree atmospheric ice-crystal halo ring (warm inner edge, cool arctic blue outer)
  float haloR = 0.66;
  float ring = exp(-pow((r - haloR) * 9.5, 2.0)) * (0.78 + 0.22 * fbm(vec2(atan(d.y, d.x) * 3.0 + t * 0.04, r * 4.0)));
  float innerWarm = exp(-pow((r - (haloR - 0.04)) * 14.0, 2.0));
  // Subtle lateral moon-dogs (parhelia / sivukuut) on the horizontal crystal plane
  float dogL = exp(-length(d - vec2(-haloR, 0.0)) * 5.2);
  float dogR = exp(-length(d - vec2(haloR, 0.0)) * 5.2);
  float dogs = (dogL + dogR) * 0.55;
  // Tall whisper-soft vertical light pillar from suspended plate ice crystals
  float pillar = exp(-abs(d.x) * 14.0) * exp(-abs(d.y) * 1.15) * 0.48;

  // Microscopic slow-drifting diamond dust sparkles in -25 C air
  vec2 dq = vec2(p.x * 11.0 + sin(t * 0.12 + p.y * 2.0) * 0.3, p.y * 11.0 + t * 0.03 + u_seed * 7.0);
  vec2 di = floor(dq);
  vec2 df = fract(dq) - 0.5;
  float dustSpark = step(0.955, hash(di + 5.1)) * smoothstep(0.24, 0.03, length(df))
                  * pow(0.5 + 0.5 * sin(t * (0.45 + 0.6 * hash(di * 2.1)) + hash(di) * 6.28), 3.0);

  vec3 bg = mix(vec3(0.03, 0.08, 0.16), vec3(0.015, 0.04, 0.10), clamp((p.y + 1.0) * 0.5, 0.0, 1.0));
  vec3 haloCol = vec3(0.56, 0.78, 0.94) * ring * 0.78 + vec3(0.92, 0.74, 0.52) * innerWarm * 0.30;
  vec3 color = bg + vec3(0.90, 0.94, 1.0) * (moon + pillar) * 0.72 * breath
             + haloCol * breath + vec3(0.92, 0.86, 0.76) * dogs * breath
             + vec3(0.88, 0.96, 1.0) * dustSpark * 0.85;
  float energy = clamp(0.12 + moon * 0.72 + ring * 0.68 + dogs * 0.55 + pillar * 0.45 + dustSpark * 0.7, 0.0, 0.95);
  return vec4(color, energy);
}

// 8. Late-night birch coals (embers / hiillos): macro charcoal bed pulsing softly with slow stove drafts
vec4 embers(vec2 p, float t) {
  vec2 q = p * 2.6 + vec2(u_seed * 7.0, u_seed * 3.0);
  vec2 warp = vec2(fbm(q * 0.6 + 1.2), fbm(q * 0.6 + 5.7)) - 0.5;
  vec2 sp = q + warp * 0.55;
  vec2 cell = floor(sp);
  vec2 f = fract(sp);

  float f1 = 8.0, f2 = 8.0;
  vec2 bestId = vec2(0.0);
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(float(x), float(y));
      vec2 id = cell + g;
      vec2 o = 0.15 + 0.70 * hash2(id + u_seed * 11.0);
      float dist = length(g + o - f);
      if (dist < f1) { f2 = f1; f1 = dist; bestId = id; }
      else if (dist < f2) { f2 = dist; }
    }
  }
  // Glowing fissures between dark birch charcoal chunks
  float crack = smoothstep(0.22, 0.015, f2 - f1);
  float deepCrack = smoothstep(0.08, 0.005, f2 - f1);
  float ashGrain = fbm(p * 10.0 + u_seed * 5.0);

  // Slow invisible draft wave sweeping across the coal bed, gently brightening & cooling embers
  float draft = 0.5 + 0.5 * sin(p.x * 1.45 - p.y * 0.75 - t * 0.14 + fbm(p * 1.5 + t * 0.03) * 3.4);
  float cellPulse = 0.68 + 0.32 * sin(t * 0.22 + hash(bestId) * 6.2832);
  float heat = clamp(crack * (0.45 + 0.65 * draft) * cellPulse, 0.0, 1.0);
  float hotHeart = clamp(deepCrack * (0.35 + 0.75 * draft) * cellPulse, 0.0, 1.0);

  vec3 charcoal = vec3(0.045, 0.028, 0.026) * (0.7 + 0.6 * ashGrain);
  vec3 ruby = vec3(0.68, 0.11, 0.03);
  vec3 copper = vec3(0.96, 0.40, 0.09);
  vec3 gold = vec3(1.0, 0.76, 0.30);

  vec3 color = mix(charcoal, ruby, smoothstep(0.08, 0.55, heat));
  color = mix(color, copper, smoothstep(0.45, 0.90, heat));
  color = mix(color, gold, hotHeart * 0.78);
  // Subtle warm ambient ember bloom over the surrounding dark ash
  color += vec3(0.45, 0.12, 0.03) * draft * (1.0 - crack) * 0.22;
  float energy = clamp(0.10 + heat * 0.78 + hotHeart * 0.35 + draft * 0.12, 0.0, 0.94);
  return vec4(color, energy);
}

// 9. Backlit winter vapor (steam / höyry): slow-motion curling warm sauna or glögi mist
vec4 steam(vec2 p, float t) {
  vec2 q = vec2(p.x * 1.05, p.y * 0.95 - t * 0.045);
  // Double domain-warped curl-like vapor flow rising in dreamy slow motion
  vec2 w1 = vec2(
    fbm(q * 1.6 + vec2(u_seed * 5.0, 1.3)),
    fbm(q * 1.6 + vec2(4.7, u_seed * 5.0))
  ) - 0.5;
  vec2 w2 = vec2(
    fbm(q * 2.4 + w1 * 2.1 + vec2(0.0, -t * 0.03)),
    fbm(q * 2.4 + w1 * 2.1 + vec2(3.1, -t * 0.025))
  ) - 0.5;
  float plumeA = fbm(q * 2.0 + w2 * 2.2 + vec2(u_seed * 9.0, 0.0));
  float plumeB = ridged(vec2(p.x * 1.7 + w2.x * 1.8, p.y * 1.5 - t * 0.055 + w2.y * 1.5));

  float vapor = smoothstep(0.28, 0.82, plumeA * 0.62 + plumeB * 0.38);
  // Warm golden backlight from lower center cooling into wintry slate-blue mist toward outer edges
  float backLight = exp(-length(p - vec2(0.0, -0.45)) * 1.15);
  float wisps = smoothstep(0.48, 0.90, plumeB) * vapor;

  vec3 darkAir = vec3(0.03, 0.05, 0.065);
  vec3 coolMist = vec3(0.26, 0.42, 0.52);
  vec3 warmGlow = vec3(0.88, 0.58, 0.28);
  vec3 creamRim = vec3(0.96, 0.84, 0.64);

  vec3 mistCol = mix(coolMist, warmGlow, clamp(backLight * 0.88, 0.0, 1.0));
  vec3 color = mix(darkAir, mistCol, vapor * 0.72) + creamRim * wisps * (0.28 + 0.55 * backLight) * 0.55;
  float energy = clamp(0.12 + vapor * 0.58 + wisps * 0.42 + backLight * 0.18, 0.0, 0.92);
  return vec4(color, energy);
}

// 10. Slow-motion snow spindrift (drift / tuisku): silky horizontal moonlit snow ribbons
vec4 driftScene(vec2 p, float t) {
  vec3 sky = mix(vec3(0.07, 0.16, 0.25), vec3(0.02, 0.05, 0.11), clamp((p.y + 1.0) * 0.5, 0.0, 1.0));

  // Four sweeping horizontal spindrift waves blowing lazily sideways in slow motion
  float ribbons = 0.0;
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float baseY = -0.68 + fi * 0.34;
    float speed = 0.055 + fi * 0.018;
    float wave = sin(p.x * (1.2 + fi * 0.35) - t * speed + fi * 2.1 + u_seed * 6.0) * (0.16 - fi * 0.02)
               + 0.08 * sin(p.x * 2.6 - t * speed * 1.4 + fi * 4.0);
    float band = exp(-abs(p.y - baseY - wave) * (4.2 + fi * 0.9));
    float texture = fbm(vec2(p.x * (2.8 + fi) - t * speed * 2.2 + u_seed * 5.0, p.y * 5.5 + fi * 3.0));
    ribbons += band * (0.35 + 0.65 * texture) * (0.62 - fi * 0.08);
  }
  ribbons = clamp(ribbons, 0.0, 1.0);

  // Gently angled slow-motion windblown snow crystals
  vec2 sp = vec2(p.x - t * 0.045, p.y + t * 0.018);
  float windSnow = snowField(sp, t * 0.55, 0.72);

  vec3 color = sky + mix(vec3(0.36, 0.56, 0.74), vec3(0.80, 0.90, 0.98), ribbons) * ribbons * 0.72
             + vec3(0.86, 0.94, 1.0) * windSnow * 0.58;
  float energy = clamp(0.14 + ribbons * 0.78 + windSnow * 0.52, 0.0, 0.95);
  return vec4(color, energy);
}

// 11. Frozen lake black ice (blackice / musta jää): deep arctic water, slow caustics & frozen air bubbles
vec4 blackice(vec2 p, float t) {
  // Deep dark lake water gradient beneath thick clear black ice
  float depthGrad = clamp(1.0 - length(p * vec2(0.65, 0.85)) * 0.55, 0.0, 1.0);
  vec3 water = mix(vec3(0.015, 0.045, 0.075), vec3(0.04, 0.15, 0.21), depthGrad);

  // Slow underwater light caustics refracting gently through the thick ice slab
  vec2 cw = vec2(fbm(p * 1.8 + vec2(t * 0.025, 0.0)), fbm(p * 1.8 + vec2(0.0, -t * 0.02) + 4.1));
  float caustic = pow(ridged(p * 2.8 + cw * 1.3 + u_seed * 6.0), 2.2);

  // Delicate pale hairline fracture veins suspended in the black ice
  vec2 vp = p * 2.2 + vec2(u_seed * 5.0, -u_seed * 4.0);
  float veinA = pow(ridged(vp + vec2(fbm(vp * 1.5) * 0.55)), 6.0);
  float veinB = pow(ridged(turn(0.95) * vp * 1.45 + 3.2), 7.0);
  float cracks = clamp(veinA * 0.75 + veinB * 0.55, 0.0, 1.0);

  // 3 depth layers of pale frozen trapped air-bubble discs drifting imperceptibly with slow view parallax
  float bubbles = 0.0;
  for (int layer = 0; layer < 3; layer++) {
    float fl = float(layer);
    float scale = 3.2 + fl * 2.4;
    vec2 drift = vec2(sin(t * 0.03 + fl * 1.8) * 0.06, cos(t * 0.025 + fl * 2.3) * 0.05) * (1.0 - fl * 0.25);
    vec2 bq = (p + drift) * scale + vec2(u_seed * 13.0 + fl * 5.7, fl * 9.3);
    vec2 bi = floor(bq);
    vec2 bf = fract(bq) - 0.5;
    vec2 off = (hash2(bi + fl * 19.0) - 0.5) * 0.55;
    float has = step(0.68 + fl * 0.05, hash(bi * 2.3 + fl * 7.1));
    float rad = (0.14 - fl * 0.025) * (0.55 + 0.75 * hash(bi + 3.3));
    float d = length(bf - off);
    float disc = smoothstep(rad + 0.04, rad - 0.02, d);
    float rim = smoothstep(0.035, 0.0, abs(d - rad * 0.85)) * 0.5;
    bubbles += has * (disc * 0.65 + rim) * (0.85 - fl * 0.24);
  }
  bubbles = clamp(bubbles, 0.0, 1.0);

  vec3 color = water + vec3(0.14, 0.46, 0.56) * caustic * 0.68
             + vec3(0.56, 0.82, 0.92) * cracks * 0.52
             + vec3(0.76, 0.90, 0.98) * bubbles * 0.75;
  float energy = clamp(0.14 + caustic * 0.52 + cracks * 0.45 + bubbles * 0.68, 0.0, 0.94);
  return vec4(color, energy);
}

// 12. Glacial ice cave (glacier / jääluola): deep sub-surface arctic cyan light & translucent strata
vec4 glacier(vec2 p, float t) {
  vec2 q = turn(-0.22) * p;
  float warp = fbm(vec2(q.x * 1.4 + t * 0.014 + u_seed * 5.0, q.y * 1.9 - t * 0.01));
  float strata = sin(q.y * 5.2 + warp * 4.4 - t * 0.04) * 0.5 + 0.5;
  float ridgeA = pow(ridged(vec2(q.x * 2.1 + warp * 0.9, q.y * 2.6 + u_seed * 7.0)), 2.2);
  float ridgeB = pow(ridged(vec2(q.x * 3.8 - t * 0.012, q.y * 1.8 + warp * 1.2)), 3.0);

  // Overhead crevasse shaft of pale glacial skylight diffusing downward
  float shaft = exp(-pow((p.x - 0.12 * sin(t * 0.06 + u_seed * 6.0)) * 1.35, 2.0)) * smoothstep(-0.85, 0.95, p.y);
  float scatter = clamp(strata * 0.38 + ridgeA * 0.55 + shaft * 0.52, 0.0, 1.0);

  vec3 abyss = vec3(0.015, 0.045, 0.095);
  vec3 cerulean = vec3(0.06, 0.28, 0.44);
  vec3 glacialCyan = vec3(0.28, 0.68, 0.80);
  vec3 paleIce = vec3(0.72, 0.92, 0.98);

  vec3 color = mix(abyss, cerulean, smoothstep(0.12, 0.72, scatter));
  color = mix(color, glacialCyan, smoothstep(0.42, 0.92, scatter * (0.65 + 0.45 * shaft)));
  color += paleIce * ridgeB * (0.28 + 0.55 * shaft) * 0.62;
  float energy = clamp(0.13 + scatter * 0.58 + ridgeB * 0.36 + shaft * 0.18, 0.0, 0.92);
  return vec4(color, energy);
}

// 13. Macro beeswax candle halo (candle / kynttilä): quiet breathing concentric golden aura in dark pine air
vec4 candle(vec2 p, float t) {
  float swayX = sin(t * 0.26 + u_seed * 6.0) * 0.035 + sin(t * 0.61) * 0.012;
  float breath = 0.92 + 0.08 * sin(t * 0.38 + sin(t * 0.17) * 1.4);
  vec2 c = vec2(swayX, -0.06 + 0.02 * cos(t * 0.21));
  vec2 d = p - c;
  // Slightly elongated upward convective warmth plume
  vec2 plumeD = vec2(d.x * 1.18, (d.y - 0.14) * 0.72);
  float r = length(d);
  float rp = length(plumeD);

  float shimmer = fbm(vec2(p.x * 2.2 + sin(t * 0.15) * 0.25, p.y * 2.0 - t * 0.06 + u_seed * 8.0));
  float core = exp(-r * 5.4) * 0.82 * breath;
  float midHalo = exp(-rp * 2.15) * (0.58 + 0.22 * shimmer) * breath;
  float outerVeil = exp(-rp * 0.95) * (0.34 + 0.24 * shimmer);
  // Concentric delicate optical diffraction corona around the flame
  float corona = exp(-pow((r - 0.52) * 7.5, 2.0)) * 0.24 * breath;

  // Floating slow-motion warm golden dust motes rising lazily in the candlelight
  vec2 mq = vec2(p.x * 7.5 + sin(t * 0.09 + p.y * 2.4) * 0.35, p.y * 7.5 - t * 0.035 + u_seed * 11.0);
  vec2 mi = floor(mq);
  vec2 mf = fract(mq) - 0.5;
  float mote = step(0.945, hash(mi + 4.7)) * smoothstep(0.22, 0.03, length(mf))
             * (0.45 + 0.55 * sin(t * 0.36 + hash(mi * 2.3) * 6.28)) * exp(-rp * 0.7);

  vec3 darkPine = vec3(0.025, 0.045, 0.04);
  vec3 warmAmber = vec3(0.76, 0.38, 0.11);
  vec3 beeswax = vec3(0.98, 0.74, 0.32);
  vec3 creamCore = vec3(1.0, 0.94, 0.76);

  vec3 color = darkPine + warmAmber * outerVeil * 0.65 + beeswax * (midHalo * 0.72 + corona) + creamCore * core * 0.68;
  color += vec3(1.0, 0.86, 0.52) * mote * 0.85;
  float energy = clamp(0.11 + outerVeil * 0.35 + midHalo * 0.55 + core * 0.45 + mote * 0.5, 0.0, 0.92);
  return vec4(color, energy);
}

// 14. Pure slow-motion macro snowfall (snowfall / lumisade): hypnotic deep-field bokeh flakes
vec4 snowfall(vec2 p, float t) {
  vec3 bg = mix(vec3(0.035, 0.085, 0.145), vec3(0.015, 0.035, 0.085), clamp((p.y + 1.0) * 0.5, 0.0, 1.0));
  float mist = fbm(vec2(p.x * 1.4 + t * 0.012 + u_seed * 4.0, p.y * 1.8 + t * 0.018));
  vec3 color = bg + vec3(0.08, 0.16, 0.25) * mist * 0.45;
  float energy = 0.12 + mist * 0.14;

  // 4 depth planes from giant creamy defocused foreground flakes to crisp far crystals
  for (int layer = 0; layer < 4; layer++) {
    float fl = float(layer);
    float scale = 1.9 + fl * 2.1;
    float fall = 0.032 + (3.0 - fl) * 0.016;
    float sway = sin(t * (0.08 + fl * 0.025) + p.y * (1.2 + fl * 0.4) + fl * 2.3) * (0.16 - fl * 0.025);
    vec2 q = vec2(p.x + sway + u_seed * 7.0 + fl * 3.1, p.y + t * fall) * scale;
    vec2 cell = floor(q);
    vec2 f = fract(q) - 0.5;
    vec2 rnd = hash2(cell + fl * 19.0);
    float present = step(0.66 - fl * 0.04, hash(cell * 1.9 + fl * 8.3));
    vec2 off = (rnd - 0.5) * 0.58;
    float d = length(f - off);
    float rad = (0.28 - fl * 0.045) * (0.65 + 0.5 * rnd.x);
    float blur = 0.14 - fl * 0.028;
    float flake = present * smoothstep(rad + blur, max(0.01, rad - blur), d);
    float glint = 0.72 + 0.28 * sin(t * (0.25 + 0.35 * rnd.y) + rnd.x * 6.2832);
    vec3 col = mix(vec3(0.76, 0.88, 0.98), vec3(0.95, 0.97, 1.0), fl / 3.0);
    float weight = (0.34 + fl * 0.12) * glint;
    color += col * flake * weight;
    energy += flake * weight * 0.72;
  }
  return vec4(color, clamp(energy, 0.0, 0.93));
}

// 15. Warm frosted candlelit window (frostbloom / kuuraikkuna): amber & crimson interior behind dendritic ice glass
vec4 frostbloom(vec2 p, float t) {
  float drift = fbm(vec2(p.x * 1.2 + t * 0.015 + u_seed * 6.0, p.y * 1.4 - t * 0.01));
  vec3 wall = mix(vec3(0.14, 0.06, 0.05), vec3(0.24, 0.13, 0.08), smoothstep(-0.9, 0.8, p.y));
  wall += vec3(0.08, 0.04, 0.02) * (drift - 0.5);

  // Three soft defocused warm interior light pools (candlelight & hearth glow behind frosted glass)
  vec2 p1 = vec2(-0.42 + 0.08 * sin(t * 0.11 + u_seed * 5.0), -0.18 + 0.05 * cos(t * 0.09));
  vec2 p2 = vec2(0.36 + 0.07 * cos(t * 0.13 + 1.4), 0.16 + 0.06 * sin(t * 0.10));
  vec2 p3 = vec2(0.02 + 0.06 * sin(t * 0.08 + 2.8), -0.45);

  float g1 = exp(-length(p - p1) * 1.9) * (0.85 + 0.15 * sin(t * 0.28));
  float g2 = exp(-length(p - p2) * 2.1) * (0.85 + 0.15 * cos(t * 0.24 + 1.1));
  float g3 = exp(-length(p - p3) * 1.6) * (0.82 + 0.18 * sin(t * 0.19 + 2.3));

  vec3 color = wall
             + vec3(0.95, 0.62, 0.24) * g1 * 0.68
             + vec3(0.84, 0.34, 0.22) * g2 * 0.55
             + vec3(0.98, 0.78, 0.42) * g3 * 0.52;
  return vec4(color, 0.58);
}

// 16. Lunar rainbow in freezing mist (moonbow / kuunsateenkaari): pale nocturnal prismatic arc
vec4 moonbow(vec2 p, float t) {
  float skyH = clamp((p.y + 1.0) * 0.5, 0.0, 1.0);
  vec3 sky = mix(vec3(0.04, 0.09, 0.15), vec3(0.015, 0.035, 0.08), skyH);

  vec2 center = vec2((u_seed - 0.5) * 0.2, -0.58);
  vec2 d = p - center;
  float r = length(d);
  float arcMask = smoothstep(-0.35, 0.25, p.y);
  float mist = fbm(vec2(p.x * 1.6 + t * 0.016 + u_seed * 4.0, p.y * 2.2 - t * 0.009));

  // Subtle pastel lunar spectrum across a wide misty bow
  float rOuter = 0.96 + 0.02 * sin(t * 0.12);
  float redBand = exp(-pow((r - (rOuter + 0.05)) * 11.0, 2.0));
  float goldBand = exp(-pow((r - rOuter) * 12.0, 2.0));
  float mintBand = exp(-pow((r - (rOuter - 0.05)) * 12.0, 2.0));
  float violetBand = exp(-pow((r - (rOuter - 0.10)) * 11.0, 2.0));

  vec3 bow = vec3(0.72, 0.42, 0.48) * redBand * 0.55
           + vec3(0.86, 0.78, 0.58) * goldBand * 0.62
           + vec3(0.46, 0.78, 0.74) * mintBand * 0.62
           + vec3(0.50, 0.44, 0.76) * violetBand * 0.52;
  bow *= arcMask * (0.58 + 0.42 * mist) * (0.9 + 0.1 * sin(t * 0.18 + atan(d.y, d.x + 0.0001) * 2.0));

  // Soft silver ground fog below
  float groundFog = smoothstep(0.05, -0.85, p.y) * (0.45 + 0.55 * mist);
  vec3 color = sky + bow + vec3(0.24, 0.36, 0.46) * groundFog * 0.42;
  float bowEnergy = (redBand + goldBand + mintBand + violetBand) * arcMask * 0.38;
  float energy = clamp(0.12 + bowEnergy + groundFog * 0.32, 0.0, 0.90);
  return vec4(color, energy);
}

// 17. Circumpolar winter sky (polar / pohjantähti): ultra-slow star trails wheeling around Polaris
vec4 polar(vec2 p, float t) {
  vec2 pole = vec2((u_seed - 0.5) * 0.28, 0.24 + (hash(vec2(u_seed, 2.1)) - 0.5) * 0.16);
  vec2 d = p - pole;
  float r = length(d);
  float ang = atan(d.y, d.x + 0.0001);

  vec3 zenith = mix(vec3(0.025, 0.06, 0.14), vec3(0.01, 0.025, 0.075), clamp((p.y + 1.0) * 0.5, 0.0, 1.0));
  // Subtle rotating winter zodiacal mist
  vec2 rotP = turn(t * 0.008) * d;
  float veil = fbm(rotP * 2.4 + u_seed * 6.0) * exp(-r * 0.85);

  // Concentric delicate circular star-trail arcs orbiting slowly
  float trails = 0.0;
  vec3 trailTint = vec3(0.0);
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float ringScale = 14.0 + fi * 11.0;
    float rr = r * ringScale;
    float ringId = floor(rr);
    float rf = fract(rr) - 0.5;
    float hasRing = step(0.60 + fi * 0.06, hash(vec2(ringId, fi * 7.3 + u_seed * 13.0)));
    float arcOff = hash(vec2(ringId * 1.7, fi * 11.1)) * 6.283185 + t * (0.022 + fi * 0.006);
    float arcPhase = fract((ang - arcOff) / 6.283185);
    float arcLen = 0.12 + 0.24 * hash(vec2(ringId * 2.9, fi * 3.7));
    float arcFade = smoothstep(0.0, 0.03, arcPhase) * smoothstep(arcLen, 0.0, arcPhase);
    float line = smoothstep(0.18, 0.02, abs(rf)) * hasRing * arcFade * smoothstep(0.04, 0.14, r);
    float warmPick = hash(vec2(ringId * 4.1, fi + 1.3));
    vec3 tint = mix(vec3(0.68, 0.84, 1.0), vec3(0.98, 0.84, 0.62), smoothstep(0.55, 0.9, warmPick));
    trails += line * (0.72 - fi * 0.16);
    trailTint += tint * line * (0.72 - fi * 0.16);
  }

  float polaris = exp(-r * 11.0) * 0.95 + exp(-r * 3.2) * 0.35;
  vec3 color = zenith + vec3(0.14, 0.24, 0.42) * veil * 0.45 + trailTint * 0.82
             + vec3(0.95, 0.94, 0.88) * polaris * (0.9 + 0.1 * sin(t * 0.3));
  float energy = clamp(0.11 + veil * 0.28 + trails * 0.72 + polaris * 0.65, 0.0, 0.92);
  return vec4(color, energy);
}

// 18. Indirect hearth bounce light (hearth / takkatuli): gentle firelight washing across dark stone shadows
vec4 hearth(vec2 p, float t) {
  float stone = fbm(p * 3.6 + vec2(u_seed * 8.0, 2.4));
  float grain = fbm(p * 9.5 + u_seed * 3.0);

  // Slow undulating firelight wash cast from lower-left across shadowed winter masonry
  float pulseA = 0.82 + 0.18 * sin(t * 0.32 + sin(t * 0.13) * 1.8);
  float pulseB = 0.85 + 0.15 * cos(t * 0.24 + p.x * 1.4 - t * 0.07);
  vec2 src = vec2(-0.55 + 0.12 * sin(t * 0.19), -0.62 + 0.08 * cos(t * 0.23));
  float wash = exp(-length((p - src) * vec2(0.75, 0.92)) * 1.15) * pulseA;

  // Soft convective shadow waves dancing across the wall texture
  float shadowWave = fbm(vec2(p.x * 1.6 + sin(t * 0.09) * 0.4, p.y * 1.4 - t * 0.045 + u_seed * 5.0));
  float caust = smoothstep(0.28, 0.82, shadowWave) * wash * pulseB;

  vec3 darkStone = vec3(0.035, 0.025, 0.025) * (0.75 + 0.5 * stone);
  vec3 terracotta = vec3(0.56, 0.22, 0.10);
  vec3 warmOchre = vec3(0.90, 0.54, 0.22);

  vec3 color = mix(darkStone, terracotta, clamp(wash * 0.75, 0.0, 1.0));
  color = mix(color, warmOchre, clamp(caust * 0.72 * (0.7 + 0.3 * grain), 0.0, 1.0));
  float energy = clamp(0.10 + wash * 0.45 + caust * 0.48, 0.0, 0.90);
  return vec4(color, energy);
}

// 19. Crystal icicle prism refraction (icicle / jääpuikko): vertical glacial light shafts & slow melting pearls
vec4 icicle(vec2 p, float t) {
  vec3 bg = mix(vec3(0.025, 0.07, 0.12), vec3(0.015, 0.035, 0.07), clamp((p.y + 1.0) * 0.5, 0.0, 1.0));
  float prisms = 0.0;
  vec3 refracted = vec3(0.0);

  for (int i = 0; i < 5; i++) {
    float fi = float(i);
    float cx = -0.82 + fi * 0.41 + (hash(vec2(fi, u_seed * 5.0)) - 0.5) * 0.14;
    float w = 0.09 + 0.05 * hash(vec2(fi + 3.0, u_seed * 7.0));
    float taper = mix(1.2, 0.45, clamp((0.8 - p.y) * 0.55, 0.0, 1.0));
    float dx = abs(p.x - cx);
    float body = smoothstep(w * taper + 0.06, 0.0, dx);
    float ripple = 0.5 + 0.5 * sin(p.y * (10.0 + fi * 2.0) + fbm(vec2(p.x * 4.0, p.y * 3.0)) * 3.0 - t * 0.12);
    float sheen = smoothstep(w * taper * 0.4, 0.0, abs(dx - w * taper * 0.35)) * (0.45 + 0.55 * ripple);

    // Subtle slow descending droplet pearl inside each prism column
    float dropY = 0.95 - fract(t * (0.032 + fi * 0.007) + hash(vec2(fi, 9.1))) * 1.95;
    float pearl = exp(-length(vec2((p.x - cx) * 3.0, p.y - dropY)) * 8.5);

    vec3 col = mix(vec3(0.42, 0.74, 0.90), vec3(0.90, 0.86, 0.78), sheen * 0.45);
    col += vec3(0.95, 0.88, 0.72) * pearl * 0.95;
    float contrib = body * (0.28 + 0.42 * ripple) + sheen * 0.48 + pearl * 0.65;
    refracted += col * contrib * 0.48;
    prisms += contrib * 0.42;
  }

  vec3 color = bg + refracted;
  float energy = clamp(0.12 + prisms * 0.72, 0.0, 0.92);
  return vec4(color, energy);
}

// 20. Moonlit arctic tundra (tundra / tunturi): vast silent snow plain under sweeping violet winter cirrus
vec4 tundra(vec2 p, float t) {
  float horizon = -0.22 + 0.05 * sin(p.x * 0.85 + u_seed * 5.0) + 0.02 * cos(p.x * 2.1);
  float above = clamp((p.y - horizon) / (1.0 - horizon), 0.0, 1.0);
  float below = clamp((horizon - p.y) / (1.0 + horizon), 0.0, 1.0);

  vec3 skyLow = vec3(0.16, 0.14, 0.28);
  vec3 skyMid = vec3(0.07, 0.09, 0.22);
  vec3 skyHigh = vec3(0.02, 0.035, 0.10);
  vec3 sky = mix(skyLow, skyMid, smoothstep(0.0, 0.45, above));
  sky = mix(sky, skyHigh, smoothstep(0.40, 0.95, above));

  // Sweeping high-altitude silver-violet cirrus wisps
  float cirrus = fbm(vec2(p.x * 1.3 - t * 0.014 + u_seed * 6.0, p.y * 4.5 + sin(p.x * 1.1) * 0.4));
  float cirrusBand = smoothstep(0.46, 0.86, cirrus) * smoothstep(0.04, 0.35, above) * smoothstep(0.92, 0.42, above);
  sky += vec3(0.52, 0.44, 0.66) * cirrusBand * 0.48;

  // Vast undulating pale moonlit snow expanse with wind-sculpted sastrugi ripples
  float sastrugi = fbm(vec2(p.x * 2.8 + t * 0.008 + u_seed * 3.0, below * 9.0));
  vec3 snowPlain = mix(vec3(0.24, 0.26, 0.38), vec3(0.05, 0.07, 0.14), smoothstep(0.0, 0.9, below));
  snowPlain += vec3(0.45, 0.50, 0.66) * smoothstep(0.42, 0.82, sastrugi) * (1.0 - below * 0.6) * 0.35;

  float isSky = smoothstep(horizon - 0.035, horizon + 0.035, p.y);
  float horizonMist = exp(-abs(p.y - horizon) * 11.0) * (0.72 + 0.28 * cirrus);
  vec3 color = mix(snowPlain, sky, isSky) + vec3(0.62, 0.58, 0.76) * horizonMist * 0.34;
  float energy = clamp(0.13 + cirrusBand * 0.46 + horizonMist * 0.44 + (1.0 - isSky) * sastrugi * 0.32, 0.0, 0.90);
  return vec4(color, energy);
}

// 21. Winter meltwater ripples (thaw / sula): slow concentric rings on pitch-black icy water catching starlight
vec4 thaw(vec2 p, float t) {
  vec3 water = mix(vec3(0.015, 0.035, 0.055), vec3(0.03, 0.075, 0.105), clamp(1.0 - length(p) * 0.6, 0.0, 1.0));
  float rings = 0.0;
  vec2 grad = vec2(0.0);

  // 4 slow recurring droplet wave rings expanding calmly across dark mirror water
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float cycle = 9.0 + fi * 2.3;
    float phase = fract(t / cycle + hash(vec2(fi, u_seed * 7.0)));
    float epoch = floor(t / cycle + hash(vec2(fi, u_seed * 7.0)));
    vec2 center = (hash2(vec2(epoch + fi * 13.0, u_seed * 17.0 + fi)) - 0.5) * vec2(1.4, 1.1);
    vec2 d = p - center;
    float r = length(d);
    float front = phase * 1.45;
    float env = exp(-pow((r - front) * 5.2, 2.0)) * (1.0 - phase) * smoothstep(0.0, 0.08, phase);
    float wave = sin((r - front) * 26.0) * env;
    rings += abs(wave) * 0.72;
    grad += normalize(d + vec2(0.0001)) * wave * 0.45;
  }

  // Reflected soft silver moon & warm golden star glints distorted by the water ripples
  vec2 rp = p + grad * 0.18;
  float shimmer = fbm(vec2(rp.x * 2.6 + t * 0.01, rp.y * 2.6 - t * 0.008 + u_seed * 4.0));
  float moonRefl = exp(-length((rp - vec2(0.18, 0.25)) * vec2(1.2, 0.9)) * 1.7) * (0.55 + 0.45 * shimmer);
  float starSpark = pow(smoothstep(0.55, 0.96, fbm(rp * 7.5 + u_seed * 9.0)), 3.0) * (0.35 + 0.65 * rings);

  vec3 color = water
             + vec3(0.32, 0.58, 0.72) * moonRefl * 0.55
             + vec3(0.68, 0.84, 0.94) * rings * 0.68
             + vec3(0.98, 0.84, 0.54) * starSpark * 0.75;
  float energy = clamp(0.11 + moonRefl * 0.36 + rings * 0.68 + starSpark * 0.45, 0.0, 0.92);
  return vec4(color, energy);
}

// 22. Frosted arctic lichen (lichen / jäkälä): macro silver-jade cellular velvet rimmed with hoarfrost shimmer
vec4 lichen(vec2 p, float t) {
  vec2 q = p * 2.8 + vec2(u_seed * 6.0, -u_seed * 4.0);
  vec2 warp = vec2(fbm(q * 0.7 + vec2(t * 0.008, 0.0)), fbm(q * 0.7 + vec2(0.0, -t * 0.007) + 3.4)) - 0.5;
  vec2 sp = q + warp * 0.65;
  vec2 cell = floor(sp);
  vec2 f = fract(sp);

  float f1 = 8.0, f2 = 8.0;
  vec2 bestId = vec2(0.0);
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(float(x), float(y));
      vec2 id = cell + g;
      vec2 o = 0.16 + 0.68 * hash2(id + u_seed * 13.0);
      float dist = length(g + o - f);
      if (dist < f1) { f2 = f1; f1 = dist; bestId = id; }
      else if (dist < f2) { f2 = dist; }
    }
  }
  float rim = smoothstep(0.24, 0.02, f2 - f1);
  float velvet = fbm(p * 6.5 + warp * 1.4 + u_seed * 3.0);
  float shimmer = 0.5 + 0.5 * sin(t * 0.24 + hash(bestId) * 6.2832 + p.x * 1.5);
  float frostDust = smoothstep(0.62, 0.95, velvet) * rim * (0.55 + 0.45 * shimmer);

  vec3 deepMoss = vec3(0.025, 0.065, 0.06);
  vec3 sage = vec3(0.14, 0.34, 0.30);
  vec3 silverFrost = vec3(0.68, 0.86, 0.84);
  vec3 rimeGlint = vec3(0.90, 0.96, 0.94);

  vec3 color = mix(deepMoss, sage, smoothstep(0.15, 0.78, velvet * 0.65 + (1.0 - f1) * 0.45));
  color = mix(color, silverFrost, rim * (0.48 + 0.35 * shimmer));
  color += rimeGlint * frostDust * 0.62;
  float energy = clamp(0.11 + velvet * 0.24 + rim * 0.52 + frostDust * 0.42, 0.0, 0.90);
  return vec4(color, energy);
}

// 23. Winter Baltic sea swells (vellamo / talvimeri): deep dark rolling swells & pale silver moon-glitter
vec4 vellamo(vec2 p, float t) {
  float horizon = 0.16 + 0.02 * sin(p.x * 0.7 + u_seed * 4.0);
  float above = clamp((p.y - horizon) / (1.0 - horizon), 0.0, 1.0);
  float below = clamp((horizon - p.y) / (1.0 + horizon), 0.0, 1.0);

  vec3 nightSky = mix(vec3(0.05, 0.12, 0.19), vec3(0.015, 0.035, 0.08), above);
  vec2 moon = vec2((u_seed - 0.5) * 0.32, 0.58);
  float moonGlow = exp(-length(p - moon) * 2.5) * 0.62 + exp(-length(p - moon) * 7.5) * 0.45;
  nightSky += vec3(0.62, 0.76, 0.88) * moonGlow;

  // Perspective-compressed slow dark ocean swells rolling toward the viewer
  float depth = 1.0 / (below + 0.14);
  float waveA = sin(p.x * 2.2 + depth * 1.4 - t * 0.22 + fbm(vec2(p.x * 1.8, depth * 0.4 - t * 0.04)) * 2.6);
  float waveB = sin(p.x * 3.8 - depth * 0.9 - t * 0.16 + u_seed * 6.0);
  float swell = 0.5 + 0.5 * (waveA * 0.65 + waveB * 0.35);

  // Silver moon-path glitter sparkling slowly across wave crests
  float pathX = exp(-pow((p.x - moon.x) * (2.6 - below * 1.2), 2.0));
  float glitter = pow(smoothstep(0.45, 0.98, swell), 3.0) * pathX * (0.55 + 0.45 * sin(t * 0.42 + depth * 3.1));

  vec3 seaDeep = vec3(0.015, 0.045, 0.065);
  vec3 seaCrest = vec3(0.07, 0.20, 0.26);
  vec3 sea = mix(seaDeep, seaCrest, swell * (0.45 + 0.55 * (1.0 - below * 0.5)));
  sea += vec3(0.76, 0.88, 0.96) * glitter * 0.88;

  float isSky = smoothstep(horizon - 0.025, horizon + 0.025, p.y);
  float mistBand = exp(-abs(p.y - horizon) * 14.0) * 0.28;
  vec3 color = mix(sea, nightSky, isSky) + vec3(0.42, 0.60, 0.72) * mistBand;
  float energy = clamp(0.11 + isSky * moonGlow * 0.52 + (1.0 - isSky) * (swell * 0.28 + glitter * 0.75) + mistBand, 0.0, 0.92);
  return vec4(color, energy);
}

void main() {
  vec2 p = (gl_FragCoord.xy - 0.5 * u_resolution) / min(u_resolution.x, u_resolution.y) * 2.0;
  float t = u_time;
  if (u_scene < 0.5) gl_FragColor = forest(p, t);
  else if (u_scene < 1.5) gl_FragColor = windowLandscape(p, t);
  else if (u_scene < 2.5) gl_FragColor = stove(p, t);
  else if (u_scene < 3.5) gl_FragColor = aurora(p, t);
  else if (u_scene < 4.5) gl_FragColor = starlight(p, t);
  else if (u_scene < 5.5) gl_FragColor = bokeh(p, t);
  else if (u_scene < 6.5) gl_FragColor = kaamos(p, t);
  else if (u_scene < 7.5) gl_FragColor = halo(p, t);
  else if (u_scene < 8.5) gl_FragColor = embers(p, t);
  else if (u_scene < 9.5) gl_FragColor = steam(p, t);
  else if (u_scene < 10.5) gl_FragColor = driftScene(p, t);
  else if (u_scene < 11.5) gl_FragColor = blackice(p, t);
  else if (u_scene < 12.5) gl_FragColor = glacier(p, t);
  else if (u_scene < 13.5) gl_FragColor = candle(p, t);
  else if (u_scene < 14.5) gl_FragColor = snowfall(p, t);
  else if (u_scene < 15.5) gl_FragColor = frostbloom(p, t);
  else if (u_scene < 16.5) gl_FragColor = moonbow(p, t);
  else if (u_scene < 17.5) gl_FragColor = polar(p, t);
  else if (u_scene < 18.5) gl_FragColor = hearth(p, t);
  else if (u_scene < 19.5) gl_FragColor = icicle(p, t);
  else if (u_scene < 20.5) gl_FragColor = tundra(p, t);
  else if (u_scene < 21.5) gl_FragColor = thaw(p, t);
  else if (u_scene < 22.5) gl_FragColor = lichen(p, t);
  else gl_FragColor = vellamo(p, t);
}
`

const frostedScenes = new Set(['window', 'frostbloom'])
const outdoorSkyScenes = new Set(['forest', 'aurora', 'starlight', 'kaamos', 'halo', 'drift', 'moonbow', 'polar', 'tundra', 'vellamo'])

const api = createSpaceRenderer({
  canvas: document.getElementById('space'),
  scenes,
  sceneFragment,
  nightBg: [0.027, 0.078, 0.071],
  dotGain: 0.55,
  initialSeed: 0.24,
  frostForScene: (name) => (frostedScenes.has(name) ? 1.0 : 0.0),
  starsForScene: (name) => (outdoorSkyScenes.has(name) ? 1.0 : 0.0),
  // Each Advent door (Song 1..24) reveals its own distinct winter background with zero collisions
  sceneForSong: (song, list) => Number((BigInt(song) - 1n) % BigInt(list.length)),
  onSceneChange(active, all) {
    document.documentElement.dataset.scene = active
    dispatchEvent(new CustomEvent('joulu:scene', { detail: { scene: active, scenes: all } }))
  },
})

window.space = api
