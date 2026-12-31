// Space, as the receiver hears it: what lies around a lost radio adrift
// online, powered by the shared multi-pass WebGL engine (`/shaders.js`).
//
// Each Song tunes to one of thirty cosmic scenes, a deterministic camera
// zoom & position within it, and a place in deep space by its number alone.
// Most Songs frame intimate close-ups or dramatic medium views; pulling all the
// way out to see the whole phenomenon suspended in deep starlight is rare (~10%).
// `?scene=<name>` pins a scene, `?zoom=<0.5..3.5>` pins zoom, `?time=<seconds>`
// freezes time, and `?frost=<0..1>` overlays the optical frosted-glass shader.

import { createSpaceRenderer } from '/shaders.js'

const scenes = [
  'cloud',
  'pillars',
  'sunrise',
  'early',
  'formation',
  'nebula',
  'atmosphere',
  'blackhole',
  'pulsar',
  'supercluster',
  'embergalaxy',
  'centaurus',
  'anomalous',
  'lion',
  'beacon',
  'darkmatter',
  'ghost',
  'einstein',
  'supernova',
  'ringed',
  'binary',
  'quasar',
  'comet',
  'starburst',
  'aurora',
  'eclipse',
  'wormhole',
  'crabshell',
  'transit',
  'orrery',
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
uniform float u_zoom;
uniform vec2 u_pan;

// how much of the far stars show: a planet or black hole in front of them hides them
float gCover = 1.0;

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
  for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + 17.1; a *= 0.5; }
  return v;
}
float fbm4(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.04 + 13.7; a *= 0.5; }
  return v;
}
mat2 turn(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }

// James Webb 6-point hexagonal + fainter horizontal diffraction spikes around a bright star
float webbSpike(vec2 d, float len, float sharp) {
  float r = length(d);
  float s = 0.0;
  for (int i = 0; i < 3; i++) {
    float ang = float(i) * 1.0471975; // 60 deg
    vec2 dir = vec2(cos(ang), sin(ang));
    float perp = abs(d.x * dir.y - d.y * dir.x);
    float along = abs(dot(d, dir));
    s += exp(-perp * sharp) * exp(-along / len);
  }
  // Subtle horizontal strut spike
  s += 0.42 * exp(-abs(d.y) * sharp * 1.15) * exp(-abs(d.x) / (len * 0.72));
  return s * smoothstep(len * 2.4, 0.0, r);
}

// =========================================================================
// ORIGINAL 7 SCENES
// =========================================================================

vec4 cloud(vec2 p, float t) {
  vec2 q = turn(0.6 + u_seed * 1.4) * p + vec2(t * 0.0015, 0.0) + u_seed * 7.0 + u_place;
  float band = fbm(q * 0.8);
  float dust = smoothstep(0.48, 0.72, fbm(q * 1.7 + 4.0)) * 0.75;
  float grain = 0.55 + 0.7 * noise(q * 38.0);
  float haze = (0.46 + 0.24 * band) * (1.0 - dust) * grain;
  float warmth = smoothstep(0.45, 0.75, fbm(q * 1.1 - 2.0));
  float blush = smoothstep(0.62, 0.8, fbm(q * 2.2 + 9.0)) * (1.0 - dust) * 0.25;
  vec3 color = mix(vec3(0.62, 0.7, 0.85), vec3(0.85, 0.75, 0.6), warmth) * haze * 1.15 + vec3(0.8, 0.4, 0.55) * blush * 0.7;
  return vec4(color, haze + blush * 0.3);
}

vec4 pillars(vec2 p, float t) {
  vec2 w = p + vec2(t * 0.002, 0.0);
  float glow = fbm(w * 1.3 + u_seed * 5.0 + u_place);
  float wisps = fbm(w * 3.5 - u_seed * 2.0 + u_place);
  float light = (0.35 + 0.9 * smoothstep(0.3, 0.8, glow)) * smoothstep(-1.3, 0.6, p.y) * (0.7 + 0.5 * wisps);
  vec3 nebula = mix(vec3(0.12, 0.5, 0.58), vec3(1.0, 0.66, 0.34), smoothstep(0.35, 0.8, glow + 0.2 * wisps));
  float density = 0.0;
  float head = 0.0;
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float x = -0.7 + fi * 0.62 + (hash(vec2(fi, u_seed * 7.0)) - 0.5) * 0.25;
    float top = -0.15 + 0.55 * hash(vec2(fi + 3.0, u_seed * 11.0)) - fi * 0.08;
    float along = clamp((p.y + 1.3) / (top + 1.3), 0.0, 1.0);
    float width = mix(0.2 + 0.04 * fi, 0.06, along);
    float rough = 0.06 * (fbm(vec2(p.y * 5.0, fi * 3.0 + u_seed)) - 0.5);
    float side = abs(p.x - x - 0.08 * along + rough) - width;
    float column = smoothstep(0.04, -0.03, side) * step(p.y, top);
    float cap = smoothstep(width + 0.03, width - 0.04, length((p - vec2(x + 0.08, top)) * vec2(1.0, 1.4)));
    float body = max(column, cap) * (0.75 + 0.25 * fbm(p * 7.0 + fi * 4.0));
    density = max(density, body);
    head = max(head, cap * smoothstep(top - 0.1, top + 0.05, p.y) + smoothstep(0.02, 0.0, abs(side)) * 0.5 * along * step(p.y, top));
  }
  vec3 color = nebula * light * (1.0 - 0.94 * density) + vec3(1.0, 0.82, 0.58) * head * light * 0.9;
  return vec4(color, light * (1.0 - 0.94 * density) + head * light * 0.7);
}

vec4 sunrise(vec2 p, float t) {
  vec2 pr = turn((u_seed - 0.5) * 0.5) * p;
  float R = 3.6 + 0.8 * hash(vec2(u_seed, 3.0));
  vec2 c = vec2(0.0, -R - 0.85 + 0.7 * hash(vec2(u_seed, 1.0)));
  float dist = length(pr - c) - R;
  float sx = (hash(vec2(u_seed, 8.0)) - 0.5) * 1.3;
  vec2 s = vec2(sx, c.y + sqrt(R * R - sx * sx));
  float g = length(pr - s);
  float sky = exp(-g * 1.4) * 0.62 + exp(-g * 6.5) * 0.85 + smoothstep(0.1, 0.0, g);
  float along = exp(-abs(pr.x - sx) * 1.7);
  float rim = smoothstep(0.035, 0.0, abs(dist)) * along;
  float halo = exp(-max(dist, 0.0) * 16.0) * exp(-abs(pr.x - sx) * 1.1) * 0.7;
  float air = 0.05 * (1.0 - smoothstep(0.0, 1.8, max(dist, 0.0)));
  float outside = smoothstep(-0.01, 0.015, dist);
  float amount = (sky * outside + rim * 1.2 + halo * outside) + air * outside;
  vec3 color = mix(vec3(1.0, 0.62, 0.2), vec3(1.0, 0.92, 0.55), clamp(sky + rim, 0.0, 1.0)) * amount
             + vec3(0.1, 0.12, 0.22) * air * outside;
  gCover = outside * (1.0 - clamp(sky * 1.3, 0.0, 1.0));
  return vec4(color, clamp(amount, 0.0, 1.0));
}

vec4 early(vec2 p, float t) {
  vec2 q = p * 1.6 + u_place + vec2(t * 0.001, 0.0);
  float broad = fbm(q * 0.9 + u_seed * 3.0);
  float grain = fbm(q * 6.0 + 11.0);
  float clump = smoothstep(0.42, 0.8, fbm(q * 2.6 + 5.0));
  float glow = (0.2 + 0.8 * broad) * (0.65 + 0.55 * grain);
  vec2 gq = q * 15.0;
  vec2 gi = floor(gq);
  vec2 gf = fract(gq) - 0.5 - (vec2(hash(gi), hash(gi + 9.1)) - 0.5) * 0.4;
  float galaxy = step(0.92, hash(gi + 3.7)) * smoothstep(0.38, 0.0, length(gf));
  vec3 deep = vec3(0.5, 0.05, 0.05);
  vec3 warm = vec3(1.0, 0.36, 0.14);
  vec3 color = mix(deep, warm, clump * 0.8 + 0.2 * grain) * glow * 2.1 + vec3(1.0, 0.55, 0.32) * galaxy * 1.3;
  return vec4(color, glow * 1.0 + galaxy * 0.6);
}

vec4 formation(vec2 p, float t) {
  vec2 q = p * 1.4 + u_place + vec2(t * 0.0012, 0.0);
  vec2 w = q + 0.6 * vec2(fbm(q + 2.0), fbm(q + 7.0));
  float fil = pow(1.0 - abs(2.0 * fbm(w * 1.5 + u_seed * 4.0) - 1.0), 3.0);
  float haze = fbm(w * 0.8 - 5.0);
  float knot = smoothstep(0.66, 0.86, fbm(w * 3.4 + 13.0));
  vec3 color = mix(vec3(0.3, 0.07, 0.85), vec3(0.88, 0.2, 0.95), haze) * (0.3 * haze + 1.25 * fil)
             + vec3(0.78, 0.85, 1.0) * knot * 1.1;
  return vec4(color, 0.12 + 0.55 * fil + 0.6 * knot + 0.2 * haze);
}

vec4 greenNebula(vec2 p, float t) {
  vec2 q = p * 1.2 + u_place + vec2(t * 0.0012, 0.0);
  vec2 w = q + 0.8 * vec2(fbm(q * 0.9 + 1.0), fbm(q * 0.9 + 6.0));
  float gas = fbm(w * 1.1 + u_seed * 5.0);
  float lanes = smoothstep(0.5, 0.72, fbm(w * 2.4 + 3.0));
  float glow = smoothstep(0.25, 0.85, gas) * (1.0 - 0.85 * lanes);
  vec3 color = mix(vec3(0.02, 0.32, 0.3), vec3(0.35, 1.0, 0.55), glow) * (0.3 + 1.2 * glow);
  color += vec3(0.7, 0.2, 0.45) * smoothstep(0.7, 0.9, fbm(w * 2.0 - 8.0)) * (1.0 - lanes) * 0.35;
  return vec4(color, 0.1 + 0.8 * glow);
}

vec4 atmosphere(vec2 p, float t) {
  vec2 pr = turn((u_seed - 0.5) * 1.0 + 0.2) * p;
  float R = 5.0 + 1.5 * hash(vec2(u_seed, 2.0));
  vec2 c = vec2((hash(vec2(u_seed, 4.0)) - 0.5) * 1.6, -R - 0.3 + 0.6 * hash(vec2(u_seed, 1.0)));
  float dist = length(pr - c) - R;
  float above = max(dist, 0.0);
  float below = max(-dist, 0.0);
  float outside = smoothstep(-0.015, 0.02, dist);
  float rim = (exp(-above * 16.0) * 0.9 + exp(-above * 4.0) * 0.38 + exp(-above * 1.3) * 0.1) * outside;
  float edge = smoothstep(0.045, 0.0, abs(dist)) * 0.9;
  float clouds = fbm(vec2(pr.x * 1.3, dist * 6.0) + u_place * 0.2 + u_seed * 9.0);
  float surface = (1.0 - outside) * exp(-below * 1.1) * (0.2 + 1.0 * clouds) * 0.85;
  vec3 color = vec3(0.1, 0.42, 1.0) * (rim + surface) + vec3(0.62, 0.86, 1.0) * edge * 0.7;
  gCover = outside * (1.0 - clamp(rim * 0.8, 0.0, 1.0));
  return vec4(color, clamp(rim + surface * 0.9 + edge, 0.0, 1.0));
}

// =========================================================================
// NEW SCENES: BLACK HOLE, PULSAR, SUPERCLUSTER
// =========================================================================

// 7: In the glow of a black hole — event horizon shadow, razor photon ring,
// gravitationally lensed upper/lower accretion arches, Doppler-beamed plasma disk.
vec4 blackhole(vec2 p, float t) {
  vec2 center = vec2((u_seed - 0.5) * 0.35, (hash(vec2(u_seed, 2.1)) - 0.5) * 0.22);
  vec2 q = turn((u_seed - 0.5) * 0.45 - 0.16) * (p - center);
  float r = length(q);
  float R0 = 0.27;
  float ang = atan(q.y, q.x + 1e-6);

  // Event horizon shadow
  float shadow = smoothstep(R0 + 0.02, R0 - 0.015, r);

  // Razor-thin glowing photon ring hugging the shadow
  float photonRing = exp(-abs(r - (R0 + 0.016)) * 42.0) * 1.25;
  float innerGlow = exp(-max(r - R0, 0.0) * 5.2) * smoothstep(R0 - 0.02, R0 + 0.03, r) * 0.52;

  // Gravitationally lensed upper & lower arches (warped back of the accretion disk)
  float archR = R0 + 0.14 + 0.045 * sin(ang * 2.0);
  float archBand = exp(-abs(r - archR) * 10.5) * (0.55 + 0.45 * abs(sin(ang)));
  float archSwirl = 0.58 + 0.42 * fbm4(vec2(ang * 3.0 - t * 0.14, r * 9.0) + u_seed * 4.0);
  float lensedArch = archBand * archSwirl * smoothstep(R0 - 0.01, R0 + 0.05, r) * 1.15;

  // Equatorial accretion disk sweeping in front of the shadow across both sides
  vec2 dq = vec2(q.x * 0.85, q.y * 4.0);
  float dr = length(dq);
  float diskMask = smoothstep(R0 * 0.8, R0 * 1.25, dr) * exp(-max(dr - R0 * 1.15, 0.0) * 1.25);
  float diskThickness = exp(-abs(q.y) * (10.5 + 5.5 * smoothstep(0.35, 1.3, abs(q.x))));
  float diskSwirl = 0.48 + 0.52 * fbm4(vec2(dr * 7.5 - t * 0.22, atan(dq.y, dq.x + 1e-6) * 2.5 + dr * 3.2) + u_seed * 6.0);
  // Front disk passes over the shadow on the lower half
  float frontOver = smoothstep(0.06, -0.05, q.y) * smoothstep(1.25, 0.2, abs(q.x));
  float disk = diskMask * diskThickness * diskSwirl * 1.55;

  // Relativistic Doppler beaming: brighter white-gold approaching left, rich ember-orange receding right
  float doppler = clamp(0.88 - 0.34 * (q.x / (r + 0.25)), 0.54, 1.32);

  // Combine front disk over shadow, lensed arches & photon ring around shadow
  float backLight = (photonRing + innerGlow * 1.3 + lensedArch) * (1.0 - shadow * 0.96);
  float totalDisk = disk * (1.0 - shadow * (1.0 - frontOver));
  float energy = clamp((backLight + totalDisk) * doppler, 0.0, 1.35);

  vec3 ember = vec3(0.95, 0.32, 0.06);
  vec3 gold = vec3(1.0, 0.74, 0.26);
  vec3 hot = vec3(1.0, 0.96, 0.84);
  vec3 col = mix(ember, gold, clamp(energy * 0.88 + 0.18 * doppler, 0.0, 1.0));
  col = mix(col, hot, smoothstep(0.75, 1.28, energy + photonRing * 0.45));

  // Warm ambient relativistic glow around the whole horizon
  float ambient = exp(-r * 1.35) * 0.34 * (1.0 - shadow);
  col = col * energy + vec3(0.98, 0.50, 0.16) * ambient;

  gCover = (1.0 - shadow) * (1.0 - clamp(energy * 0.9, 0.0, 0.92));
  return vec4(col, clamp(energy * 0.92 + ambient, 0.0, 1.0));
}

// 8: Pulsar — blazing neutron star with sweeping twin lighthouse jets & dipole arcs
vec4 pulsar(vec2 p, float t) {
  vec2 center = vec2((u_seed - 0.5) * 0.35, (hash(vec2(u_seed, 5.2)) - 0.5) * 0.28);
  vec2 q = p - center;
  float r = length(q);

  // Slow graceful lighthouse spin
  float spin = t * 0.28 + u_seed * 6.2832;
  vec2 rot = turn(-spin) * q;
  float theta = atan(rot.y, rot.x + 1e-6);

  // Twin relativistic beams along the rotated x-axis
  float beamAxis = abs(rot.y);
  float beamWidth = 0.03 + 0.13 * abs(rot.x);
  float coreBeam = exp(-beamAxis * beamAxis / (beamWidth * beamWidth * 0.38)) * exp(-abs(rot.x) * 0.85);
  float outerCone = exp(-beamAxis * beamAxis / (beamWidth * beamWidth * 3.2)) * exp(-abs(rot.x) * 0.55) * 0.42;
  float jetNoise = 0.65 + 0.35 * fbm4(vec2(abs(rot.x) * 6.0 - t * 1.4, rot.y * 8.0) + u_seed * 3.0);
  float jets = (coreBeam + outerCone) * jetNoise;

  // Curved magnetic dipole field lines (r = L * sin^2(theta))
  float s2 = sin(theta) * sin(theta);
  float L = r / max(s2, 0.06);
  float shells = pow(0.5 + 0.5 * cos(L * 14.0 - t * 0.4), 7.0) * smoothstep(0.14, 0.35, r) * exp(-r * 1.45) * smoothstep(0.15, 0.7, s2);

  // Shimmering pulsar wind nebula (Crab-like turquoise & violet clouds)
  vec2 w = q * 1.8 + 0.45 * vec2(fbm4(q * 2.0 + t * 0.03), fbm4(q * 2.0 + 4.0));
  float pwn = smoothstep(0.32, 0.82, fbm4(w * 1.7 + u_seed * 5.0)) * exp(-r * 1.35) * 0.62;

  // Pulsing neutron star core
  float pulse = 0.88 + 0.12 * sin(t * 3.2);
  float starCore = (exp(-r * 22.0) * 1.35 + exp(-r * 6.5) * 0.55) * pulse;
  float spike = webbSpike(q, 0.36, 48.0) * 0.45 * pulse;

  vec3 col = vec3(0.12, 0.55, 0.78) * pwn
           + vec3(0.45, 0.25, 0.92) * shells * 0.85
           + mix(vec3(0.18, 0.75, 1.0), vec3(0.88, 0.97, 1.0), clamp(coreBeam, 0.0, 1.0)) * jets * 1.15
           + vec3(0.85, 0.98, 1.0) * (starCore + spike);
  float energy = clamp(pwn * 0.65 + shells * 0.7 + jets * 0.95 + starCore + spike * 0.6, 0.0, 1.0);
  return vec4(col, energy);
}

// 9: Supercluster "closeup" — luminous cosmic web filaments, dense cluster nodes,
// countless tiny tilted galaxies & deep dark cosmic voids.
vec4 supercluster(vec2 p, float t) {
  vec2 q = p * 1.65 + u_place * 0.25 + vec2(t * 0.0014, -t * 0.0008);
  vec2 warp = 0.35 * vec2(fbm4(q * 0.9 + u_seed * 3.0), fbm4(q * 0.9 + 5.7));
  vec2 qw = q + warp;

  // Voronoi cellular web: d1 = distance to nearest cluster node, d2 - d1 = filament ridge
  vec2 cell = floor(qw);
  vec2 f = fract(qw);
  float d1 = 8.0, d2 = 8.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(float(x), float(y));
      vec2 o = 0.15 + 0.7 * hash2(cell + g + floor(u_seed * 37.0));
      float d = length(g + o - f);
      if (d < d1) { d2 = d1; d1 = d; }
      else if (d < d2) { d2 = d; }
    }
  }
  float fil = exp(-(d2 - d1) * 9.5) * (0.45 + 0.55 * fbm4(qw * 3.2 + 2.0));
  float node = exp(-d1 * 4.4) * 1.15;
  float bridge = exp(-d1 * 1.9) * 0.32;

  // Tiny resolved member galaxies clustered tightly along nodes & filaments
  vec2 gq = qw * 12.0;
  vec2 gi = floor(gq);
  vec2 gf = fract(gq) - 0.5;
  vec2 rnd = hash2(gi + 19.3);
  vec2 goff = (rnd - 0.5) * 0.52;
  vec2 gd = turn(rnd.x * 6.2832) * (gf - goff);
  float ell = length(vec2(gd.x, gd.y * (1.4 + 1.8 * rnd.y)));
  float densityMask = clamp(node * 1.4 + fil * 1.1, 0.0, 1.0);
  float gal = step(0.68 - 0.38 * densityMask, hash(gi + 7.1)) * smoothstep(0.28, 0.02, ell);
  vec3 galCol = mix(vec3(1.0, 0.78, 0.45), vec3(0.68, 0.82, 1.0), hash(gi + 23.4));

  vec3 webCol = mix(vec3(0.32, 0.22, 0.72), vec3(1.0, 0.68, 0.36), clamp(node * 1.1 + 0.25 * fil, 0.0, 1.0));
  vec3 col = webCol * (fil * 0.72 + node * 0.95 + bridge * 0.5) + galCol * gal * 1.05;
  float energy = clamp(fil * 0.6 + node * 0.85 + bridge * 0.35 + gal * 0.75, 0.0, 1.0);
  return vec4(col, energy);
}

// =========================================================================
// 7 JAMES WEBB INSPIRATIONS
// =========================================================================

// 10: Inspired by NGC 1385 (Chandra + Hubble + Webb) — flocculent spiral galaxy:
// powder-blue stellar clouds interlaced with fiery crimson-orange & bright gold dust knots.
vec4 embergalaxy(vec2 p, float t) {
  vec2 q = turn(0.35 + (u_seed - 0.5) * 0.6) * p;
  vec2 disk = vec2(q.x * 0.82, q.y * 1.05);
  float r = length(disk);
  float ang = atan(disk.y, disk.x + 1e-6) - t * 0.015;

  // Loose flocculent spiral swirl
  vec2 sp = vec2(cos(ang + r * 2.2), sin(ang + r * 2.2)) * r;
  vec2 w = sp * 2.4 + 0.65 * vec2(fbm4(sp * 2.2 + u_seed * 4.0), fbm4(sp * 2.2 + 8.3));
  float env = smoothstep(1.18, 0.22, r);
  float stellar = smoothstep(0.28, 0.78, fbm4(w * 1.6)) * env;

  // Fragmented fiery crimson & gold star-forming filaments curling through the blue haze
  float ridge = pow(1.0 - abs(2.0 * fbm4(w * 2.4 + 3.1) - 1.0), 3.2) * env;
  float knots = smoothstep(0.62, 0.84, fbm4(w * 4.8 + 11.7)) * env;
  float core = exp(-r * 3.1) * (0.72 + 0.28 * fbm4(w * 3.0));

  vec3 blueStars = vec3(0.36, 0.52, 0.88) * stellar * 0.88;
  vec3 crimsonDust = vec3(0.95, 0.18, 0.10) * ridge * 1.15;
  vec3 goldKnots = vec3(1.0, 0.78, 0.32) * knots * (0.7 + 0.9 * ridge) * 1.55;
  vec3 silverCore = vec3(0.88, 0.84, 0.86) * core * 0.95;

  vec3 col = blueStars + crimsonDust + goldKnots + silverCore;
  float energy = clamp(stellar * 0.58 + ridge * 0.65 + knots * 0.72 + core * 0.8, 0.0, 1.0);
  return vec4(col, energy);
}

// 11: Inspired by Centaurus A (Chandra + IXPE + ESO + Webb) — warped dark dust lane
// glowing electric magenta, blinding white-rose core, ice-blue X-ray jet & giant sapphire lobe.
vec4 centaurus(vec2 p, float t) {
  vec2 q = turn(-0.48 + (u_seed - 0.5) * 0.25) * p;
  float r = length(q);

  // Elliptical galaxy glow
  float ellGlow = exp(-length(vec2(q.x * 0.85, q.y * 1.15)) * 1.85) * 0.75;
  float core = exp(-r * 7.2) * 1.35;

  // Warped diagonal dust lane along q.x with electric magenta-violet ionized rims
  float warp = 0.07 * sin(q.x * 3.2 + u_seed * 4.0) + 0.05 * (fbm4(q * 4.5 + u_seed * 3.0) - 0.5);
  float laneY = abs(q.y - warp);
  float laneLen = smoothstep(1.05, 0.35, abs(q.x));
  float darkLane = smoothstep(0.14, 0.02, laneY) * laneLen * (0.65 + 0.35 * fbm4(q * 8.0));
  float magentaRim = exp(-abs(laneY - 0.07) * 18.0) * laneLen * (0.45 + 0.55 * fbm4(q * 6.5 + 2.0));

  // Piercing ice-blue relativistic X-ray jet shooting perpendicular (+q.y)
  float jetWidth = 0.025 + 0.09 * max(q.y, 0.0);
  float jet = step(0.0, q.y) * exp(-q.x * q.x / (jetWidth * jetWidth)) * exp(-q.y * 1.25)
            * (0.6 + 0.4 * fbm4(vec2(q.x * 9.0, q.y * 5.0 - t * 0.25)));

  // Giant ghostly sapphire radio lobe bubble in the opposite direction (-q.y, +q.x)
  vec2 lobeC = vec2(0.12, -0.68);
  vec2 ld = (q - lobeC) * vec2(0.95, 1.05);
  float lr = length(ld + 0.08 * (fbm4(q * 3.0 + 9.0) - 0.5));
  float lobeRim = exp(-abs(lr - 0.38) * 12.0) * smoothstep(-0.22, -0.45, q.y) * 0.65;
  float lobeFill = smoothstep(0.42, 0.05, lr) * (0.28 + 0.32 * fbm4(q * 4.0)) * 0.55;

  vec3 col = vec3(0.88, 0.72, 0.82) * ellGlow * (1.0 - 0.85 * darkLane)
           + vec3(0.88, 0.16, 0.94) * magentaRim * 1.25
           + vec3(0.42, 0.72, 1.0) * jet * 1.15
           + vec3(0.16, 0.38, 0.95) * (lobeRim + lobeFill)
           + vec3(1.0, 0.94, 0.98) * core;
  float energy = clamp(ellGlow * (1.0 - 0.75 * darkLane) + magentaRim * 0.85 + jet * 0.9 + (lobeRim + lobeFill) * 0.7 + core, 0.0, 1.0);
  return vec4(col, energy);
}

// 12: Inspired by NGC 4258 (Chandra + Hubble + Webb) — sweeping tilted spiral with
// blazing warm white-pink core, coral-rose arm pearls & ghostly cobalt-violet anomalous arms.
vec4 anomalous(vec2 p, float t) {
  vec2 q = turn(0.55 + (u_seed - 0.5) * 0.3) * p;
  vec2 disk = vec2(q.x * 0.72, q.y * 1.65);
  float r = length(disk);
  float ang = atan(disk.y, disk.x + 1e-6) - t * 0.012;

  // Grand-design two-armed tilted spiral
  float spiralPhase = ang * 2.0 - log(r + 0.12) * 3.4 + u_seed * 2.0;
  float arms = pow(0.5 + 0.5 * cos(spiralPhase), 2.4) * smoothstep(1.35, 0.18, r);
  float dustDetail = fbm4(disk * 5.2 + vec2(cos(ang), sin(ang)) * 1.5);
  float armLight = arms * (0.45 + 0.75 * dustDetail);
  float coralPearls = smoothstep(0.68, 0.88, fbm4(disk * 9.0 + 4.0)) * arms * 1.3;

  // Blazing white-pink elongated nucleus
  float core = exp(-length(vec2(q.x * 1.5, q.y * 2.4)) * 3.6) * 1.35;
  float halo = exp(-r * 1.7) * 0.42;

  // Ghostly cobalt-violet "anomalous" X-ray gas arms curving out across the disk
  float anomPhase = ang * 2.0 - r * 1.45 - 1.05;
  float anom = pow(0.5 + 0.5 * cos(anomPhase), 3.6) * smoothstep(0.12, 0.42, r) * exp(-r * 0.85)
             * (0.55 + 0.45 * fbm4(q * 3.2 - 3.0));

  vec3 col = vec3(0.76, 0.68, 0.82) * (armLight * 0.85 + halo)
           + vec3(1.0, 0.24, 0.48) * coralPearls * 1.45
           + vec3(0.30, 0.36, 1.0) * anom * 1.35
           + vec3(1.0, 0.9, 0.96) * core;
  float energy = clamp(armLight * 0.68 + halo * 0.5 + coralPearls * 0.72 + anom * 0.88 + core, 0.0, 1.0);
  return vec4(col, energy);
}

// 13: Inspired by Lion Nebula (Webb Mid + Near-IR) — concentric planetary nebula:
// lacy pink-white braided inner shell, fluffy ice-blue radial outer halo & spiked central star.
vec4 lion(vec2 p, float t) {
  vec2 center = vec2((u_seed - 0.5) * 0.28, (hash(vec2(u_seed, 4.4)) - 0.5) * 0.22);
  vec2 q = p - center;
  float r = length(q);
  float ang = atan(q.y, q.x + 1e-6);

  // Outer radial ice-blue & soft lavender ionization halo with cometary radial streaks
  float rays = 0.55 + 0.45 * fbm4(vec2(ang * 7.5 + sin(r * 4.0) * 0.3, r * 4.5 - t * 0.04) + u_seed * 5.0);
  float outerEdge = 0.66 + 0.06 * sin(ang * 5.0 + u_seed * 6.0) + 0.04 * fbm4(vec2(ang * 4.0, 2.0));
  float outerHalo = smoothstep(outerEdge + 0.14, outerEdge - 0.12, r) * smoothstep(0.18, 0.38, r) * rays * 0.85;
  float knotRing = exp(-abs(r - 0.42) * 14.0) * smoothstep(0.5, 0.85, fbm4(vec2(ang * 14.0, r * 9.0))) * 0.9;

  // Inner braided pink-white luminous shell
  float innerR = 0.24 + 0.03 * sin(ang * 3.0 + 1.1) + 0.025 * (fbm4(q * 8.0 + u_seed * 3.0) - 0.5);
  float innerShell = exp(-abs(r - innerR) * 20.0) * (0.65 + 0.35 * fbm4(q * 14.0));
  float innerCavity = smoothstep(innerR + 0.05, 0.02, r) * (0.4 + 0.5 * fbm4(q * 9.0 + 7.0)) * 0.65;

  // Central sparkling star with crisp Webb spikes
  float star = exp(-r * 24.0) * 1.2 + webbSpike(q, 0.22, 65.0) * 0.7;

  vec3 col = mix(vec3(0.28, 0.54, 0.82), vec3(0.68, 0.62, 0.94), clamp(1.0 - r * 1.2, 0.0, 1.0)) * outerHalo
           + vec3(0.86, 0.84, 1.0) * knotRing
           + mix(vec3(0.96, 0.54, 0.78), vec3(1.0, 0.92, 0.96), clamp(innerShell, 0.0, 1.0)) * (innerShell * 1.25 + innerCavity * 0.65)
           + vec3(0.5, 0.62, 0.92) * smoothstep(0.15, 0.0, r) * 0.35
           + vec3(1.0, 0.95, 1.0) * star;
  float energy = clamp(outerHalo * 0.7 + knotRing * 0.75 + innerShell * 0.95 + innerCavity * 0.5 + star, 0.0, 1.0);
  return vec4(col, energy);
}

// 14: Inspired by MIRI "A beacon of light in swirls of dust" — sapphire spiral dust
// whirlpool studded with amber protostar knots, pierced by bold 6-point golden Webb spikes.
vec4 beacon(vec2 p, float t) {
  vec2 center = vec2((u_seed - 0.5) * 0.2, (hash(vec2(u_seed, 9.1)) - 0.5) * 0.16);
  vec2 q = p - center;
  float r = length(q);
  float ang = atan(q.y, q.x + 1e-6) - t * 0.014;

  // Swirling multi-arm sapphire dust filaments
  float swirlAng = ang + log(r + 0.14) * 3.1;
  vec2 sp = vec2(cos(swirlAng), sin(swirlAng)) * r;
  float dust = fbm4(sp * 3.4 + u_seed * 4.0);
  float fil = pow(1.0 - abs(2.0 * fbm4(sp * 5.2 + 2.5) - 1.0), 2.4);
  float disk = smoothstep(1.38, 0.12, r) * (0.35 + 0.65 * dust + 0.55 * fil);

  // Warm amber protostar knots along the spiral arms
  float warmKnots = smoothstep(0.62, 0.86, fbm4(sp * 8.5 + 11.0)) * smoothstep(1.2, 0.08, r);
  float innerGlow = exp(-r * 3.2) * 1.15;

  // Signature MIRI golden-amber 6-point + horizontal diffraction spikes from the central beacon
  float spikes = webbSpike(turn(0.5236) * q, 1.25, 28.0) * 1.35;
  float core = exp(-r * 16.0) * 1.45;

  vec3 blueDust = mix(vec3(0.10, 0.30, 0.85), vec3(0.38, 0.68, 1.0), clamp(fil * 0.75 + dust * 0.35, 0.0, 1.0)) * disk * 0.88;
  vec3 amberGlow = mix(vec3(1.0, 0.42, 0.08), vec3(1.0, 0.78, 0.32), clamp(innerGlow + spikes * 0.45, 0.0, 1.0));
  vec3 col = blueDust + amberGlow * (warmKnots * 1.25 + innerGlow * 0.95 + spikes * 0.95) + vec3(1.0, 0.95, 0.84) * core;
  float energy = clamp(disk * 0.66 + warmKnots * 0.72 + innerGlow * 0.78 + spikes * 0.82 + core, 0.0, 1.0);
  return vec4(col, energy);
}

// 15: Inspired by NASA Dark Matter Map — ultra-deep star-and-galaxy field veiled by
// luminous cerulean-cyan dark-matter density halos pooling around unseen mass.
vec4 darkmatter(vec2 p, float t) {
  vec2 q = p * 1.4 + u_place * 0.18 + vec2(t * 0.001, 0.0);

  // Soft bioluminescent cerulean dark-matter density pools
  vec2 cell = floor(q * 1.25);
  vec2 f = fract(q * 1.25);
  float dm = 0.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(float(x), float(y));
      vec2 id = cell + g;
      vec2 rnd = hash2(id + floor(u_seed * 41.0));
      float present = step(0.38, hash(id + 3.1));
      float d = length(g + 0.16 + 0.68 * rnd - f);
      float rad = 0.46 + 0.36 * rnd.x;
      dm += present * exp(-(d * d) / (rad * rad * 0.55)) * (0.55 + 0.55 * rnd.y);
    }
  }
  dm *= 0.75 + 0.35 * fbm4(q * 2.2 + u_seed * 3.0);
  float filamentHaze = smoothstep(0.34, 0.82, fbm4(q * 1.4 - 4.0)) * 0.42;

  // Dense field of tiny distant background galaxies
  vec2 gq = q * 16.0;
  vec2 gi = floor(gq);
  vec2 gf = fract(gq) - 0.5 - (hash2(gi + 5.0) - 0.5) * 0.55;
  float tiny = step(0.76, hash(gi + 13.7)) * smoothstep(0.28, 0.02, length(gf));

  // Crisp 6-point JWST foreground stars
  vec2 sq = q * 2.4;
  vec2 si = floor(sq);
  vec2 sf = fract(sq) - 0.5 - (hash2(si + 29.1) - 0.5) * 0.45;
  float hasStar = step(0.72, hash(si + 71.3));
  float fgStar = hasStar * (exp(-length(sf) * 20.0) * 1.25 + webbSpike(sf, 0.3, 56.0) * 0.9);

  vec3 dmCol = mix(vec3(0.05, 0.40, 0.85), vec3(0.28, 0.86, 1.0), clamp(dm * 0.95, 0.0, 1.0));
  vec3 col = dmCol * (dm * 1.15 + filamentHaze) + vec3(0.86, 0.92, 1.0) * tiny * 0.85 + vec3(0.92, 0.97, 1.0) * fgStar;
  float energy = clamp(dm * 0.95 + filamentHaze * 0.72 + tiny * 0.65 + fgStar, 0.0, 1.0);
  return vec4(col, energy);
}

// 16: Inspired by "Helpful Cosmic Ghost" (Webb) — towering golden-ochre billowing
// dust veil with luminous pearl-white crest cavity, deep indigo/teal backdrop & magenta stars.
vec4 ghost(vec2 p, float t) {
  vec2 q = p + vec2(t * 0.0015, 0.0);
  vec2 warp = 0.22 * vec2(fbm4(q * 2.2 + u_seed * 4.0), fbm4(q * 2.2 + 7.1));
  vec2 qw = q + warp;

  // Ambient cosmic backdrop: burnt sienna upper-left, rich teal right, deep midnight indigo below
  float bgN = fbm4(qw * 1.4 + u_place * 0.15 + u_seed * 3.0);
  vec3 bgCol = mix(vec3(0.10, 0.22, 0.46), vec3(0.14, 0.56, 0.62), smoothstep(-0.35, 0.85, p.x + 0.3 * bgN));
  bgCol = mix(bgCol, vec3(0.84, 0.26, 0.12), smoothstep(0.25, -0.75, p.x) * smoothstep(-0.35, 0.85, p.y) * (0.45 + 0.55 * bgN));
  float bgEnergy = 0.34 + 0.34 * bgN;

  // Sculpted ghostly golden dust shroud rising from bottom-center
  float cx = (u_seed - 0.5) * 0.25 - 0.04;
  float hood = length((qw - vec2(cx, 0.14)) * vec2(1.2, 1.0));
  float robe = abs(qw.x - cx + 0.12 * sin(qw.y * 2.6)) - mix(0.46, 0.22, clamp((qw.y + 1.0) * 0.7, 0.0, 1.0));
  float veil = max(smoothstep(0.44, 0.08, hood), smoothstep(0.08, -0.14, robe) * smoothstep(0.32, -0.1, qw.y));
  // Wispy arm reaching out to the right
  float arm = exp(-length((qw - vec2(cx + 0.56, 0.08)) * vec2(1.4, 3.2)) * 4.0) * 0.9;
  float shroud = clamp(max(veil, arm) * (0.58 + 0.55 * fbm4(qw * 4.5 + 3.0)), 0.0, 1.0);
  float cavity = exp(-length((qw - vec2(cx + 0.02, 0.18)) * vec2(1.3, 1.15)) * 4.8) * shroud;

  vec3 goldDust = mix(vec3(0.90, 0.42, 0.10), vec3(1.0, 0.82, 0.34), clamp(shroud * 0.85 + 0.2 * fbm4(qw * 6.0), 0.0, 1.0));
  vec3 ghostCol = mix(goldDust, vec3(0.98, 0.96, 1.0), clamp(cavity * 1.45, 0.0, 0.95));

  // Vivid magenta-pink young stars + crisp blue Webb spiked stars
  vec2 sq = q * 5.8;
  vec2 si = floor(sq);
  vec2 sf = fract(sq) - 0.5 - (hash2(si + 14.2) - 0.5) * 0.52;
  float pinkStar = step(0.84, hash(si + 2.7)) * exp(-length(sf) * 11.5);
  float blueStar = step(0.9, hash(si + 9.3)) * (exp(-length(sf) * 15.0) + webbSpike(sf, 0.36, 54.0) * 0.85);

  vec3 col = mix(bgCol * bgEnergy * 1.5, ghostCol * (0.72 + 0.52 * shroud), smoothstep(0.12, 0.62, shroud))
           + vec3(1.0, 0.24, 0.85) * pinkStar * 1.25
           + vec3(0.58, 0.86, 1.0) * blueStar * 1.15;
  float energy = clamp(max(bgEnergy, shroud * 0.92) + pinkStar * 0.78 + blueStar * 0.82, 0.0, 1.0);
  return vec4(col, energy);
}

// =========================================================================
// 6 ADDITIONAL DEEP-SPACE PHENOMENA (23 SCENES TOTAL)
// =========================================================================

// 17: Gravitational Lens / Einstein Ring
vec4 einstein(vec2 p, float t) {
  vec2 center = vec2((u_seed - 0.5) * 0.26, (hash(vec2(u_seed, 6.6)) - 0.5) * 0.2);
  vec2 q = p - center;
  float r = length(q);
  float ang = atan(q.y, q.x + 1e-6) + t * 0.008;

  // Massive golden foreground elliptical lens galaxy + warm halo
  vec2 eq = turn(u_seed * 3.14) * q;
  float lensGal = exp(-length(vec2(eq.x * 1.15, eq.y * 1.5)) * 4.0) * 1.35;
  float lensHalo = exp(-r * 2.2) * 0.25;

  // Lensed background galaxy stretched into bright cyan-blue Einstein arcs
  float ringR = 0.48 + 0.03 * cos(ang * 2.0 + u_seed * 5.0);
  float arcMod = smoothstep(-0.45, 0.5, cos(ang * 2.0 - u_seed * 4.0) + 0.35 * sin(ang * 3.0));
  float einsteinArc = exp(-abs(r - ringR) * 19.0) * (0.35 + 0.95 * arcMod)
                    * (0.72 + 0.28 * fbm4(vec2(ang * 5.0, r * 12.0)));
  float outerArc = exp(-abs(r - (ringR + 0.25)) * 16.0) * smoothstep(0.35, 0.95, sin(ang - u_seed * 6.0)) * 0.72;

  vec3 col = mix(vec3(0.98, 0.64, 0.24), vec3(1.0, 0.94, 0.78), clamp(lensGal, 0.0, 1.0)) * (lensGal + lensHalo)
           + mix(vec3(0.20, 0.62, 1.0), vec3(0.78, 0.96, 1.0), clamp(einsteinArc, 0.0, 1.0)) * (einsteinArc * 1.45 + outerArc);
  float energy = clamp(lensGal * 0.9 + lensHalo + einsteinArc * 1.15 + outerArc * 0.85, 0.0, 1.0);
  return vec4(col, energy);
}

// 18: Supernova Remnant — limb-brightened shock shell with crimson & electric-cyan lace
vec4 supernova(vec2 p, float t) {
  vec2 center = vec2((u_seed - 0.5) * 0.25, (hash(vec2(u_seed, 3.3)) - 0.5) * 0.2);
  vec2 q = p - center;
  vec2 w = q + 0.14 * vec2(fbm4(q * 3.0 + u_seed * 5.0 + t * 0.01), fbm4(q * 3.0 + 7.2));
  float r = length(w);
  float R = 0.66;

  float shock = exp(-abs(r - R) * 15.0) * (0.55 + 0.45 * fbm4(w * 6.5));
  float inside = smoothstep(R + 0.06, R - 0.22, r);
  float lace = pow(1.0 - abs(2.0 * fbm4(w * 4.8 + u_seed * 3.0) - 1.0), 3.4) * inside;
  float hotFil = pow(1.0 - abs(2.0 * fbm4(w * 7.2 - 4.0) - 1.0), 4.0) * inside;

  vec3 col = vec3(0.16, 0.78, 1.0) * (shock * 1.15 + hotFil * 0.65)
           + mix(vec3(0.88, 0.16, 0.08), vec3(1.0, 0.66, 0.22), clamp(lace * 1.2, 0.0, 1.0)) * (lace * 1.15 + inside * 0.18);
  float energy = clamp(shock * 0.9 + lace * 0.85 + hotFil * 0.65 + inside * 0.15, 0.0, 1.0);
  return vec4(col, energy);
}

// 19: Ringed Gas Giant Limb — dark banded planet horizon & sweeping tilted icy rings
vec4 ringed(vec2 p, float t) {
  vec2 pr = turn((u_seed - 0.5) * 0.45 - 0.26) * p;
  float R = 1.15;
  vec2 c = vec2(-0.55 + (u_seed - 0.5) * 0.25, -0.68);
  vec2 d = pr - c;
  float r = length(d);
  float outside = smoothstep(R - 0.015, R + 0.015, r);

  // Tilted ring plane centered on the planet
  vec2 rq = vec2(d.x, d.y * 4.4);
  float rr = length(rq);
  float inRing = smoothstep(R * 1.18, R * 1.28, rr) * smoothstep(R * 2.45, R * 2.28, rr);
  float bands = 0.55 + 0.45 * sin(rr * 38.0 + u_seed * 4.0) * (0.7 + 0.3 * sin(rr * 85.0));
  // Cassini-style dark gap
  float gap = 1.0 - 0.85 * exp(-abs(rr - R * 1.78) * 32.0);
  // Planet shadow falling across the back-left side of the ring
  float ringFront = step(d.y, 0.0);
  float inShadow = (1.0 - ringFront) * smoothstep(0.15, -0.35, d.x);
  float ring = inRing * bands * gap * (1.0 - 0.88 * inShadow) * (ringFront > 0.5 ? 1.0 : outside);

  // Subtle sunlit crescent limb & banded atmosphere on the planet
  float lightSide = smoothstep(-0.35, 0.85, d.x / R + 0.35 * d.y / R);
  float cloudBands = 0.55 + 0.45 * fbm4(vec2(d.x * 1.4 + t * 0.004, d.y * 7.0) + u_seed * 3.0);
  float planet = (1.0 - outside) * lightSide * (0.28 + 0.52 * cloudBands);
  float limb = exp(-abs(r - R) * 28.0) * lightSide * 0.85;

  vec3 col = mix(vec3(0.48, 0.38, 0.28), vec3(0.95, 0.82, 0.62), cloudBands) * planet * 0.72
           + vec3(0.98, 0.88, 0.68) * limb
           + mix(vec3(0.68, 0.72, 0.82), vec3(0.98, 0.86, 0.68), bands) * ring * 0.85;
  float energy = clamp(planet * 0.65 + limb * 0.8 + ring * 0.85, 0.0, 1.0);
  gCover = outside * (1.0 - clamp(ring * 0.75, 0.0, 0.75));
  return vec4(col, energy);
}

// 20: Binary Stars — orbiting blue giant & amber companion linked by a plasma stream
vec4 binary(vec2 p, float t) {
  float orbit = t * 0.06 + u_seed * 6.2832;
  vec2 dir = vec2(cos(orbit), sin(orbit) * 0.62);
  vec2 a = -dir * 0.36;
  vec2 b = dir * 0.44;
  float da = length(p - a);
  float db = length(p - b);

  // Curved Roche-lobe mass transfer bridge arcing between the two stars
  vec2 mid = 0.5 * (a + b) + vec2(-dir.y, dir.x) * 0.14;
  vec2 q = p - mid;
  vec2 local = turn(-atan(dir.y, dir.x + 1e-6)) * (p - 0.5 * (a + b));
  float curveY = local.y - 0.14 * (1.0 - (local.x / 0.45) * (local.x / 0.45));
  float stream = exp(-curveY * curveY * 95.0) * smoothstep(0.48, 0.08, abs(local.x))
               * (0.55 + 0.45 * fbm4(local * 7.0 - vec2(t * 0.35, 0.0)));

  // Accretion swirl around the hot blue primary
  float angA = atan(p.y - a.y, p.x - a.x + 1e-6) - t * 0.18;
  float swirlA = exp(-abs(da - 0.18) * 13.0) * (0.5 + 0.5 * sin(angA * 2.0 + da * 12.0)) * 0.7;

  float starA = exp(-da * 11.0) * 1.25 + exp(-da * 3.8) * 0.48 + webbSpike(p - a, 0.32, 52.0) * 0.45;
  float starB = exp(-db * 13.0) * 1.15 + exp(-db * 4.5) * 0.42 + webbSpike(p - b, 0.24, 58.0) * 0.32;

  vec3 col = vec3(0.42, 0.78, 1.0) * (starA + swirlA)
           + vec3(1.0, 0.64, 0.24) * starB
           + mix(vec3(1.0, 0.58, 0.24), vec3(0.55, 0.85, 1.0), smoothstep(0.35, -0.35, local.x)) * stream * 0.95;
  float energy = clamp(starA + starB + swirlA * 0.7 + stream * 0.85, 0.0, 1.0);
  return vec4(col, energy);
}

// 21: Quasar Horizon — dazzling central quasar, dark equatorial torus & twin ionization cones
vec4 quasar(vec2 p, float t) {
  vec2 q = turn((u_seed - 0.5) * 0.7 + 0.22) * p;
  float r = length(q);

  // Twin broad ionization cones opening vertically (+y and -y)
  float coneSpread = 0.08 + 0.52 * abs(q.y);
  float cone = exp(-q.x * q.x / (coneSpread * coneSpread)) * exp(-abs(q.y) * 0.95)
             * (0.52 + 0.48 * fbm4(vec2(q.x * 3.2, q.y * 2.8 - sign(q.y) * t * 0.06) + u_seed * 4.0));

  // Dark dusty equatorial torus veiling the middle
  float torus = exp(-q.y * q.y * 26.0) * smoothstep(1.15, 0.15, abs(q.x)) * (0.55 + 0.45 * fbm4(q * 5.0 + 3.0));

  // Blinding quasar point core & fine diffraction rays
  float core = exp(-r * 16.0) * 1.45 + exp(-r * 4.2) * 0.45;
  float spikes = webbSpike(q, 0.75, 42.0) * 0.75;

  vec3 coneCol = mix(vec3(0.14, 0.68, 0.85), vec3(0.68, 0.34, 0.96), smoothstep(0.1, 1.1, abs(q.y)));
  vec3 col = coneCol * cone * (1.0 - 0.7 * torus)
           + vec3(0.75, 0.34, 0.14) * torus * exp(-r * 1.8) * 0.48
           + vec3(1.0, 0.94, 0.78) * (core + spikes);
  float energy = clamp(cone * (1.0 - 0.55 * torus) * 0.8 + core + spikes * 0.7, 0.0, 1.0);
  return vec4(col, energy);
}

// 22: Deep-Space Comet — glowing cyan coma, straight electric-blue ion tail & curved golden dust tail
vec4 comet(vec2 p, float t) {
  vec2 head = vec2(-0.38 + (u_seed - 0.5) * 0.22, -0.18 + (hash(vec2(u_seed, 7.7)) - 0.5) * 0.24);
  vec2 q = turn(-0.42 + (u_seed - 0.5) * 0.35) * (p - head);
  float r = length(q);

  // Straight electric-blue ion tail streaming along +q.x
  float ionW = 0.032 + 0.085 * max(q.x, 0.0);
  float ionTail = smoothstep(-0.04, 0.08, q.x) * exp(-q.y * q.y / (ionW * ionW)) * exp(-max(q.x, 0.0) * 0.72)
                * (0.62 + 0.38 * fbm4(vec2(q.x * 3.5 - t * 0.25, q.y * 9.0) + u_seed * 4.0));

  // Broader gently curved warm champagne-gold dust tail fanning beside the ion tail
  float curveY = q.y - 0.24 * max(q.x, 0.0) * max(q.x, 0.0);
  float dustW = 0.08 + 0.26 * max(q.x, 0.0);
  float dustTail = smoothstep(-0.04, 0.08, q.x) * exp(-curveY * curveY / (dustW * dustW)) * exp(-max(q.x, 0.0) * 0.65)
                 * (0.62 + 0.38 * fbm4(vec2(q.x * 2.4 - t * 0.08, curveY * 5.0) + 5.0));

  // Icy-teal coma & brilliant white nucleus
  float coma = exp(-r * 5.5) * 0.95;
  float nucleus = exp(-r * 20.0) * 1.4;

  vec3 col = vec3(0.18, 0.72, 1.0) * ionTail * 1.05
           + vec3(1.0, 0.80, 0.44) * dustTail * 1.05
           + vec3(0.45, 0.95, 0.98) * coma
           + vec3(1.0, 0.98, 0.95) * nucleus;
  float energy = clamp(ionTail * 0.88 + dustTail * 0.85 + coma * 0.9 + nucleus, 0.0, 1.0);
  return vec4(col, energy);
}

// 23: Messier 82 (M82) Starburst Galaxy — diagonal cyan-white optical disk (bottom-left
// to top-right) veined with warm rust-orange infrared dust lanes, dramatic bipolar
// hot-magenta & royal-indigo X-ray/H-alpha superwind plumes, a bright 4-point Hubble
// star to the right, and a glowing clockwise 35s radial sonification scan line from core.
vec4 starburst(vec2 p, float t) {
  float tilt = 0.52 + (u_seed - 0.5) * 0.08;
  // Positive turn aligns g.x along bottom-left -> top-right (matching NASA Hubble's M82 framing)
  vec2 g = turn(tilt) * p;
  float r = length(p);

  // Diagonal edge-on galactic disk (Hubble optical: luminous ice-cyan + white core)
  float diskThick = 0.145 + 0.085 * g.x * g.x;
  float diskEnv = exp(-(g.y * g.y) / (diskThick * diskThick)) * exp(-g.x * g.x * 1.45);
  float diskTex = fbm(vec2(g.x * 3.4, g.y * 10.5) + u_seed * 4.0);
  float diskLight = diskEnv * (0.68 + 0.72 * diskTex);

  // Warm rust-orange / burnt-sienna infrared dust filaments threading through the disk
  float dustFbm = fbm(vec2(g.x * 4.6 + 1.7, g.y * 12.5 - 2.3) + u_seed * 2.5);
  float dustVeins = smoothstep(0.42, 0.70, dustFbm) * exp(-g.y * g.y * 24.0) * exp(-g.x * g.x * 1.85);
  float dustAsym = smoothstep(0.55, -0.45, g.x) * 0.65 + 0.35; // richer warm rust on the lower-left wing
  float dustGlow = dustVeins * dustAsym;

  // Dramatic perpendicular starburst superwind plumes erupting upper-left & lower-right
  float ay = abs(g.y);
  float plumeW = 0.28 + 0.60 * ay;
  float drift = t * 0.012;
  float warp = (fbm4(vec2(g.x * 2.2, g.y * 2.0 - sign(g.y) * drift) + 6.4) - 0.5) * 0.32;
  float plumeEnv = exp(-((g.x + warp) * (g.x + warp)) / (plumeW * plumeW)) * exp(-ay * 0.85);
  float plumeFil1 = fbm(vec2(g.x * 3.6 + warp * 1.8, g.y * 3.2 - sign(g.y) * drift * 1.4) + u_seed * 5.0);
  float plumeFil2 = fbm4(vec2(g.x * 6.8, g.y * 5.6 - sign(g.y) * drift * 2.0) + 11.2);
  float plumeBody = plumeEnv * smoothstep(0.20, 0.78, plumeFil1 * 0.72 + plumeFil2 * 0.46);
  // Wispy outer royal-indigo / violet X-ray clouds reaching far perpendicular to the disk
  float outerXray = exp(-((g.x + warp * 1.35) * (g.x + warp * 1.35)) / ((plumeW * 1.4) * (plumeW * 1.4)))
                  * exp(-ay * 0.62) * smoothstep(0.38, 0.78, plumeFil1);

  vec3 hotMagenta = vec3(1.0, 0.16, 0.72);
  vec3 electricViolet = vec3(0.56, 0.18, 1.0);
  vec3 deepIndigo = vec3(0.18, 0.24, 0.92);
  vec3 plumeCol = mix(hotMagenta, electricViolet, smoothstep(0.16, 0.56, ay + (1.0 - plumeFil2) * 0.22));
  plumeCol = mix(plumeCol, deepIndigo, smoothstep(0.48, 1.02, ay));

  // Blinding starburst core
  float coreTight = exp(-r * 10.5) * 1.45;
  float coreHalo = exp(-r * 3.4) * 0.58;

  // Optical cyan-white disk with warm infrared rust filaments + vivid magenta/indigo superwind
  vec3 diskCol = mix(vec3(0.30, 0.86, 1.0), vec3(0.96, 0.99, 1.0), smoothstep(0.88, 0.10, abs(g.x)));
  vec3 col = plumeCol * plumeBody * 1.48
           + deepIndigo * outerXray * 0.82
           + diskCol * diskLight * (1.0 - 0.40 * dustGlow) * 1.24
           + vec3(1.0, 0.36, 0.10) * dustGlow * 1.28
           + vec3(1.0, 0.90, 0.98) * coreHalo
           + vec3(1.0, 0.99, 1.0) * coreTight;

  // Prominent foreground star to the right of M82 with crisp 4-point Hubble diffraction spikes
  vec2 starPos = vec2(0.58, 0.02);
  vec2 sd = p - starPos;
  float sr = length(sd);
  float spike4 = exp(-abs(sd.x) * 78.0) * exp(-abs(sd.y) / 0.22)
               + exp(-abs(sd.y) * 78.0) * exp(-abs(sd.x) / 0.22);
  float hubStar = exp(-sr * 34.0) * 1.6 + exp(-sr * 11.0) * 0.42 + spike4 * 0.88 * smoothstep(0.36, 0.0, sr);
  col += vec3(0.92, 0.97, 1.0) * hubStar;

  // Glowing clockwise 35-second radial sonification scan line anchored at M82's core
  float sweepAng = 1.5707963 - mod(t, 35.0) * (6.2831853 / 35.0);
  vec2 beamDir = vec2(cos(sweepAng), sin(sweepAng));
  float along = dot(p, beamDir);
  float perp = abs(p.x * beamDir.y - p.y * beamDir.x);
  float rayMask = smoothstep(-0.005, 0.03, along);
  float beamCore = exp(-perp * 240.0) * rayMask * exp(-max(along, 0.0) * 0.16);
  float beamHalo = exp(-perp * 36.0) * rayMask * exp(-max(along, 0.0) * 0.28);

  // Subtle counter-clockwise angular wake behind the clockwise scan line brightening swept filaments
  float pixAng = atan(p.y, p.x);
  float trail = mod(pixAng - sweepAng + 6.2831853, 6.2831853);
  float wake = exp(-trail * 7.5) * smoothstep(0.03, 0.14, r) * exp(-r * 0.45);
  col *= 1.0 + wake * 0.55;
  col += vec3(0.80, 0.72, 1.0) * wake * 0.16
       + vec3(0.82, 0.80, 1.0) * beamHalo * 0.52
       + vec3(1.0, 0.99, 1.0) * beamCore * 1.55;

  float energy = clamp(
    plumeBody * 1.0 + outerXray * 0.65 + diskLight * 0.95 + dustGlow * 0.8
    + coreHalo + coreTight + hubStar * 0.9 + beamCore + beamHalo * 0.55 + wake * 0.22,
    0.0,
    1.0
  );
  return vec4(col, energy);
}

// =========================================================================
// POST-10K NEW YEAR'S 6 SCENES (24..29)
// =========================================================================

// 24. AURORA: Planetary aurora borealis curtains seen from high orbit over a curved dark limb
vec4 aurora(vec2 p, float t) {
  vec2 limbCenter = vec2(0.0, -2.05);
  float limbRadius = 1.68;
  float distToLimb = length(p - limbCenter) - limbRadius;
  // Dark planet disk occludes background stars cleanly
  gCover = smoothstep(-0.015, 0.025, distToLimb);

  // Luminous pale cyan-blue orbital airglow hugging the curved horizon
  float airglow = exp(-max(distToLimb, 0.0) * 12.0) * step(-0.01, distToLimb) * 0.65;
  float rimSharp = exp(-abs(distToLimb) * 45.0) * 0.92;

  // Tall, dramatic undulating vertical aurora curtains sweeping high across the upper sky
  float alt = max(distToLimb, 0.0);
  float lon = atan(p.x - limbCenter.x, p.y - limbCenter.y);
  vec3 col = vec3(0.14, 0.62, 1.0) * airglow + vec3(0.48, 0.98, 1.0) * rimSharp;
  float energy = airglow * 0.65 + rimSharp * 0.8;

  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float phase = fi * 1.65 + u_seed * 6.2832;
    float sway = sin(lon * (4.6 + fi * 1.5) + t * (0.14 + fi * 0.03) + phase) * 0.16
               + cos(lon * (9.5 - fi * 1.2) - t * 0.09 + phase * 1.3) * 0.075;
    float baseAlt = 0.04 + fi * 0.11 + sway;
    float h = alt - baseAlt;
    float vertEnv = smoothstep(-0.04, 0.06, h) * exp(-max(h, 0.0) * (1.35 + fi * 0.25));
    // Bold vertical geomagnetic rays legible through the 6px dot-matrix grid
    float ray = 0.52 + 0.48 * sin(lon * (26.0 + fi * 9.0) + fbm4(vec2(lon * 5.0 + t * 0.08, alt * 2.4 + fi)) * 5.2);
    float fold = smoothstep(0.22, 0.78, fbm4(vec2(lon * 3.8 + fi * 2.1 - t * 0.04, h * 1.8 + u_seed * 4.0)));
    float ribbon = vertEnv * fold * (0.65 + 0.60 * ray) * smoothstep(-0.01, 0.02, distToLimb);

    vec3 lowGreen = vec3(0.10, 1.0, 0.52);
    vec3 midTeal = vec3(0.08, 0.94, 1.0);
    vec3 highViolet = vec3(0.92, 0.24, 1.0);
    vec3 c = mix(lowGreen, midTeal, smoothstep(0.10, 0.48, h));
    c = mix(c, highViolet, smoothstep(0.42, 0.95, h));
    float w = 0.95 - fi * 0.12;
    col += c * ribbon * w * 1.55;
    energy += ribbon * w * 1.15;
  }

  float planetSheen = (1.0 - gCover) * exp(-abs(distToLimb) * 8.0) * 0.22;
  col += vec3(0.08, 0.38, 0.52) * planetSheen;
  return vec4(col, clamp(energy, 0.0, 1.0));
}

// 25. ECLIPSE: Total solar eclipse with dipole streamers, ruby prominences & diamond-ring flare
vec4 eclipse(vec2 p, float t) {
  // Subtle upper-right offset keeps the blazing corona ring & diamond flare clear of center UI
  vec2 c = p - vec2(0.22, 0.20);
  float tilt = -0.35 + (u_seed - 0.5) * 0.45;
  vec2 q = turn(tilt) * c;
  float r = length(c);
  float moonR = 0.40;
  gCover = smoothstep(moonR - 0.012, moonR + 0.012, r);
  float outMask = smoothstep(moonR - 0.01, moonR + 0.02, r);

  float ang = atan(q.y, q.x);
  // Sweeping dipole coronal streamers along the solar equator + polar plumes
  float eqBand = exp(-abs(sin(ang)) * 2.1);
  float polarPlumes = pow(abs(sin(ang)), 3.6) * (0.52 + 0.48 * sin(ang * 22.0 + fbm4(vec2(ang * 4.5, r * 2.8)) * 2.8));
  float streamerNoise = fbm(vec2(cos(ang) * 2.0 + sin(ang) * 1.5, r * 2.4 - t * 0.025) + u_seed * 5.0);
  float coronaOuter = exp(-(r - moonR) * (1.45 - 0.72 * eqBand)) * outMask * (0.68 + 0.70 * streamerNoise) * (0.52 + 1.05 * eqBand);
  float coronaInner = exp(-(r - moonR) * 10.5) * outMask * 1.95;
  float polarGlow = exp(-(r - moonR) * 2.8) * outMask * polarPlumes * 0.72;

  // Fiery ruby-rose solar prominences arching along the dark limb
  float promAng1 = 2.15 + (u_seed - 0.5) * 0.4;
  float promAng2 = -1.65 + (u_seed - 0.5) * 0.4;
  float dA1 = abs(atan(sin(ang - promAng1), cos(ang - promAng1)));
  float dA2 = abs(atan(sin(ang - promAng2), cos(ang - promAng2)));
  float prom1 = exp(-dA1 * 11.0) * exp(-max(r - moonR, 0.0) * 18.0) * outMask * (0.75 + 0.4 * noise(vec2(ang * 16.0, r * 14.0)));
  float prom2 = exp(-dA2 * 13.0) * exp(-max(r - moonR, 0.0) * 20.0) * outMask;

  // Dazzling warm-gold diamond-ring flare perched on the upper-right lunar limb
  float ringAng = 0.58 + (u_seed - 0.5) * 0.35;
  vec2 jewelPos = vec2(cos(ringAng), sin(ringAng)) * (moonR + 0.01);
  vec2 jd = c - jewelPos;
  float jr = length(jd);
  float pulse = 0.92 + 0.08 * sin(t * 0.85 + u_seed * 6.0);
  float diamond = (exp(-jr * 20.0) * 1.95 + exp(-jr * 5.8) * 0.85 + webbSpike(jd, 0.48, 56.0) * 1.45) * pulse;

  vec3 col = vec3(0.54, 0.74, 1.0) * coronaOuter * 1.25
           + vec3(0.76, 0.88, 1.0) * polarGlow * 1.15
           + vec3(1.0, 0.92, 0.78) * coronaInner
           + vec3(1.0, 0.16, 0.42) * (prom1 * 1.85 + prom2 * 1.45)
           + vec3(1.0, 0.88, 0.62) * diamond;
  col *= smoothstep(moonR - 0.008, moonR + 0.008, r);
  col += vec3(1.0, 0.96, 0.84) * exp(-jr * 22.0) * 1.45 * pulse;

  float energy = clamp(coronaOuter + coronaInner + polarGlow + prom1 + prom2 + diamond, 0.0, 1.0);
  return vec4(col, energy);
}

// 26. WORMHOLE: Relativistic Einstein-ring throat revealing a warmer alien nebula within
vec4 wormhole(vec2 p, float t) {
  // Subtle upper-left offset frames the luminous Einstein throat & warm alien interior beside the mascot
  vec2 c = p - vec2(-0.22, 0.18);
  float r = length(c);
  float ang = atan(c.y, c.x);
  float throatR = 0.44;

  // Gravitational lensing funnel pulling glowing concentric cyan/amber starlight arcs around the throat
  float warp = 0.22 / (abs(r - throatR) + 0.09);
  float swirlAng = ang + warp * 0.62 - t * 0.06;
  vec2 outerUV = vec2(cos(swirlAng), sin(swirlAng)) * (r + 0.25 / (r + 0.25));
  float outerStreaks = fbm(vec2(swirlAng * 3.0 + u_seed * 4.0, log(max(r, 0.08)) * 4.4 - t * 0.05));
  float outerShell = smoothstep(throatR - 0.02, throatR + 0.05, r) * exp(-max(r - throatR, 0.0) * 0.95) * smoothstep(0.22, 0.78, outerStreaks);
  float tunnelRings = smoothstep(throatR + 0.04, throatR + 0.12, r) * exp(-max(r - throatR, 0.0) * 1.15)
                    * pow(0.5 + 0.5 * sin(log(max(r - throatR + 0.08, 0.04)) * 18.0 - t * 0.35), 4.0) * 0.62;

  // Crisp glowing concentric Einstein rings around the aperture edge
  float ring1 = exp(-abs(r - throatR) * 28.0) * 1.85;
  float ring2 = exp(-abs(r - (throatR + 0.095)) * 22.0) * 1.05 * (0.68 + 0.32 * sin(ang * 3.0 + t * 0.25));
  float ringHalo = exp(-abs(r - throatR) * 7.5) * 0.85;

  // Interior alien universe glimpsed THROUGH the wormhole throat: warm golden-rose nebula
  float insideMask = smoothstep(throatR + 0.015, throatR - 0.03, r);
  gCover = 1.0 - insideMask * 0.92;
  vec2 innerP = turn(t * 0.04 + u_seed * 3.0) * (c / max(throatR, 0.01));
  float inCloud = fbm(innerP * 2.2 + vec2(t * 0.03, -t * 0.02) + u_seed * 7.0);
  float inCore = exp(-length(innerP - vec2(0.14, -0.10)) * 2.8) * 1.05;
  vec3 innerCol = mix(vec3(0.58, 0.16, 0.42), vec3(1.0, 0.72, 0.24), smoothstep(0.22, 0.76, inCloud)) * (0.65 + 1.05 * inCloud)
                + vec3(1.0, 0.94, 0.76) * inCore;

  vec3 outerCol = mix(vec3(0.18, 0.48, 1.0), vec3(0.42, 0.96, 1.0), smoothstep(0.28, 0.76, fbm4(outerUV * 2.5)));
  vec3 col = outerCol * (outerShell * 1.48 + tunnelRings * 1.1)
           + vec3(0.46, 0.88, 1.0) * ringHalo
           + vec3(0.95, 0.99, 1.0) * ring1
           + vec3(1.0, 0.76, 0.36) * ring2
           + innerCol * insideMask * 1.32;

  float energy = clamp(outerShell + tunnelRings + ring1 + ring2 * 0.85 + ringHalo * 0.75 + insideMask * (0.55 + inCloud * 0.55), 0.0, 1.0);
  return vec4(col, energy);
}

// 27. CRABSHELL: Crab Nebula filamentary supernova cage around a glowing sapphire pulsar heart
vec4 crabshell(vec2 p, float t) {
  float tilt = 0.42 + (u_seed - 0.5) * 0.5;
  vec2 q = turn(tilt) * p;
  vec2 ell = vec2(q.x * 0.84, q.y * 1.12);
  float er = length(ell);
  float shapeNoise = (fbm4(ell * 2.6 + u_seed * 5.0) - 0.5) * 0.24;
  float shellMask = smoothstep(0.98, 0.26, er + shapeNoise);

  // Vivid web of ionized H-alpha & sulfur filaments (ridge fbm)
  float f1 = abs(fbm(q * 4.2 + vec2(t * 0.008, -t * 0.006) + u_seed * 6.0) - 0.5);
  float f2 = abs(fbm(q * 7.4 - vec2(t * 0.01, t * 0.008) + 9.3) - 0.5);
  float web1 = pow(clamp(1.0 - f1 * 4.6, 0.0, 1.0), 2.1) * shellMask;
  float web2 = pow(clamp(1.0 - f2 * 5.2, 0.0, 1.0), 2.4) * shellMask;
  float outerCage = (web1 * 1.25 + web2 * 0.98) * smoothstep(0.12, 0.48, er);

  // Electric sapphire-cyan synchrotron nebula pulsing in the cavity
  float synchTex = fbm4(q * 3.2 - vec2(t * 0.02, 0.0) + 3.1);
  float synch = exp(-er * 2.2) * (0.72 + 0.62 * synchTex);
  float wispRing = exp(-abs(er - 0.28 - 0.02 * sin(t * 0.6)) * 18.0) * 0.72;

  float beat = 0.84 + 0.16 * sin(t * 3.2);
  float pulsarCore = (exp(-length(p) * 24.0) * 1.7 + exp(-length(p) * 8.0) * 0.55) * beat;

  vec3 filCol = mix(vec3(1.0, 0.16, 0.26), vec3(1.0, 0.74, 0.14), smoothstep(0.22, 0.82, web2 + 0.28));
  vec3 synchCol = mix(vec3(0.14, 0.52, 1.0), vec3(0.46, 0.96, 1.0), synchTex);
  vec3 col = synchCol * synch * 1.38
           + vec3(0.62, 0.96, 1.0) * wispRing
           + filCol * outerCage * 1.82
           + vec3(0.96, 0.99, 1.0) * pulsarCore;

  float energy = clamp(synch * 0.92 + outerCage * 1.15 + wispRing * 0.68 + pulsarCore, 0.0, 1.0);
  return vec4(col, energy);
}

// 28. TRANSIT: Vast boiling red-giant photosphere crossed by a silhouetted ringed exoplanet
vec4 transit(vec2 p, float t) {
  // Huge boiling red-giant star centered off lower-left filling ~65% of the view
  vec2 starCenter = vec2(-0.42, -0.32);
  float starR = 1.18;
  vec2 sd = p - starCenter;
  float sr = length(sd);

  float starDisk = smoothstep(starR + 0.015, starR - 0.02, sr);
  float limbDark = pow(clamp(1.0 - (sr / starR) * (sr / starR), 0.0, 1.0), 0.36);
  // Boiling convective granulation cells drifting across the giant photosphere
  float boil = fbm(sd * 5.2 + vec2(t * 0.018, -t * 0.012) + u_seed * 6.0);
  float granules = fbm4(sd * 13.5 - vec2(t * 0.025, t * 0.015) + 4.2);
  float surface = clamp(0.45 + 0.65 * boil + 0.28 * granules, 0.0, 1.35);
  vec3 starCol = mix(vec3(0.86, 0.12, 0.04), vec3(1.0, 0.56, 0.10), smoothstep(0.32, 0.92, surface * limbDark));
  starCol = mix(starCol, vec3(1.0, 0.92, 0.58), smoothstep(0.82, 1.22, surface * limbDark));
  starCol *= starDisk * (0.48 + 0.82 * limbDark);

  // Fiery solar corona glowing just outside the giant star limb
  float starCorona = exp(-max(sr - starR, 0.0) * 6.8) * smoothstep(starR - 0.02, starR + 0.03, sr) * (0.65 + 0.45 * boil);
  vec3 coronaCol = vec3(1.0, 0.28, 0.08) * starCorona * 1.05;

  // Silhouetted ringed exoplanet gliding slowly across the fiery stellar face
  float drift = sin(t * 0.022 + u_seed * 6.2832) * 0.18;
  vec2 planetPos = vec2(0.08 + drift, 0.04 + drift * 0.38);
  vec2 pd = p - planetPos;
  float pr = length(pd);
  float planetR = 0.22;

  // Tilted dark exoplanet ring plane
  vec2 rp = turn(-0.34) * pd;
  float ringR = length(vec2(rp.x, rp.y * 3.6));
  float ringBand = smoothstep(0.29, 0.32, ringR) * smoothstep(0.49, 0.45, ringR) * (1.0 - smoothstep(0.385, 0.40, ringR) * smoothstep(0.415, 0.40, ringR));
  float behindPlanet = step(0.0, rp.y) * smoothstep(planetR + 0.008, planetR - 0.008, pr);
  float ringOcc = ringBand * (1.0 - behindPlanet) * 0.82;
  float planetOcc = smoothstep(planetR + 0.01, planetR - 0.01, pr);
  float totalOcc = max(planetOcc, ringOcc);

  // Occlude far stars behind both the giant star and the transiting planet
  gCover = (1.0 - starDisk) * (1.0 - planetOcc);

  // Luminous backlit turquoise-amber atmospheric scattering rim around the dark planet
  float atmoRim = exp(-abs(pr - planetR) * 58.0) * (0.85 + 0.35 * starDisk);
  vec3 atmoCol = mix(vec3(1.0, 0.62, 0.22), vec3(0.24, 0.92, 1.0), smoothstep(-0.15, 0.22, pd.x + pd.y)) * atmoRim * 1.45;
  // Subtle backlit shimmer along the ring edges
  float ringEdge = (exp(-abs(ringR - 0.31) * 55.0) + exp(-abs(ringR - 0.47) * 55.0)) * (1.0 - planetOcc) * 0.42;

  vec3 col = (starCol + coronaCol) * (1.0 - totalOcc * 0.96)
           + atmoCol
           + vec3(1.0, 0.72, 0.36) * ringEdge;
  float energy = clamp(starDisk * 0.92 + starCorona * 0.75 + atmoRim + ringEdge, 0.0, 1.0);
  return vec4(col, energy);
}

// 29. ORRERY: Celestial brass & starlight clockwork with Keplerian planetary pearls & wakes
vec4 orrery(vec2 p, float t) {
  // Subtle upper-left offset reveals the glowing brass sun clearly beside the mascot
  vec2 c = p - vec2(-0.18, 0.22);
  float tilt = -0.22 + (u_seed - 0.5) * 0.2;
  vec2 q = turn(tilt) * c;
  float squash = 1.55;
  vec2 eq = vec2(q.x, q.y * squash);
  float er = length(eq);
  float ang = atan(eq.y, eq.x);

  // Radiant golden mechanical sun
  float sunR = length(c);
  float sunCore = exp(-sunR * 13.0) * 1.9 + exp(-sunR * 4.2) * 0.72 + webbSpike(c, 0.34, 52.0) * 0.95;
  vec3 col = vec3(1.0, 0.88, 0.54) * sunCore;
  float energy = sunCore * 0.95;

  // Astrolabe brass meridian spokes legible across the dot-matrix grid
  float spoke = exp(-abs(sin(ang * 4.0)) * 32.0) * smoothstep(0.18, 0.28, er) * smoothstep(1.42, 1.18, er) * 0.28;
  col += vec3(0.82, 0.66, 0.36) * spoke;
  energy += spoke;

  // Five nested Keplerian brass/sapphire orbital tracks with distinct jewel-toned worlds
  for (int i = 0; i < 5; i++) {
    float fi = float(i);
    float rad = 0.30 + fi * 0.23;
    float track = exp(-abs(er - rad) * 38.0) * 0.82;
    vec3 trackCol = mix(vec3(1.0, 0.74, 0.28), vec3(0.36, 0.78, 1.0), fi / 4.0);
    col += trackCol * track;
    energy += track * 0.78;

    float speed = 0.32 / pow(rad, 1.35);
    float phase = fi * 2.15 + u_seed * 6.2832;
    float pAng = phase + t * speed;
    vec2 pearlEq = vec2(cos(pAng), sin(pAng)) * rad;
    vec2 pearlPos = turn(-tilt) * vec2(pearlEq.x, pearlEq.y / squash);
    float pr = length(c - pearlPos);
    float pearl = exp(-pr * (26.0 - fi * 1.6)) * 1.75 + exp(-pr * 9.5) * 0.52;

    float behind = mod(pAng - ang + 6.2831853, 6.2831853);
    float wake = exp(-abs(er - rad) * 28.0) * exp(-behind * 3.0) * 0.92;

    vec3 pearlCol = i == 0 ? vec3(1.0, 0.86, 0.42)
                  : i == 1 ? vec3(0.24, 0.96, 0.92)
                  : i == 2 ? vec3(1.0, 0.42, 0.24)
                  : i == 3 ? vec3(0.84, 0.48, 1.0)
                  : vec3(0.62, 0.90, 1.0);
    col += pearlCol * (pearl + wake * 0.88);
    energy += pearl * 0.92 + wake * 0.62;
  }

  return vec4(col, clamp(energy, 0.0, 1.0));
}

void main() {
  vec2 screenP = (gl_FragCoord.xy - 0.5 * u_resolution) / min(u_resolution.x, u_resolution.y) * 2.0;
  float zoom = max(u_zoom, 0.45);
  vec2 p = screenP / zoom + u_pan;
  float t = u_time;

  vec4 light;
  if (u_scene < 0.5) light = cloud(p, t);
  else if (u_scene < 1.5) light = pillars(p, t);
  else if (u_scene < 2.5) light = sunrise(p, t);
  else if (u_scene < 3.5) light = early(p, t);
  else if (u_scene < 4.5) light = formation(p, t);
  else if (u_scene < 5.5) light = greenNebula(p, t);
  else if (u_scene < 6.5) light = atmosphere(p, t);
  else if (u_scene < 7.5) light = blackhole(p, t);
  else if (u_scene < 8.5) light = pulsar(p, t);
  else if (u_scene < 9.5) light = supercluster(p, t);
  else if (u_scene < 10.5) light = embergalaxy(p, t);
  else if (u_scene < 11.5) light = centaurus(p, t);
  else if (u_scene < 12.5) light = anomalous(p, t);
  else if (u_scene < 13.5) light = lion(p, t);
  else if (u_scene < 14.5) light = beacon(p, t);
  else if (u_scene < 15.5) light = darkmatter(p, t);
  else if (u_scene < 16.5) light = ghost(p, t);
  else if (u_scene < 17.5) light = einstein(p, t);
  else if (u_scene < 18.5) light = supernova(p, t);
  else if (u_scene < 19.5) light = ringed(p, t);
  else if (u_scene < 20.5) light = binary(p, t);
  else if (u_scene < 21.5) light = quasar(p, t);
  else if (u_scene < 22.5) light = comet(p, t);
  else if (u_scene < 23.5) light = starburst(p, t);
  else if (u_scene < 24.5) light = aurora(p, t);
  else if (u_scene < 25.5) light = eclipse(p, t);
  else if (u_scene < 26.5) light = wormhole(p, t);
  else if (u_scene < 27.5) light = crabshell(p, t);
  else if (u_scene < 28.5) light = transit(p, t);
  else light = orrery(p, t);

  // Far stars occluded by planet limbs & black hole event horizons (gCover).
  // In the rare fully zoomed-out vista (u_zoom < 0.95), the surrounding deep-field
  // starscape opens up with richer multi-tinted starlight so the full-frame view feels special.
  float wideVista = smoothstep(0.96, 0.62, zoom);
  float spacing = 6.0 * u_dpr;
  vec2 cell = floor(gl_FragCoord.xy / spacing);
  vec2 shelf = vec2(floor(u_seed * 100.0));
  float starRoll = hash(cell + shelf);
  float starThresh = mix(0.9965, 0.9918, wideVista);
  float isStar = step(starThresh, starRoll);
  float starMag = mix(0.62, 1.0, smoothstep(starThresh, 0.9996, starRoll));
  float waver = 0.5 * sin(t * (0.2 + 0.5 * hash(cell * 5.7 + shelf)) + 6.2832 * hash(cell * 3.1 + shelf + 5.0))
              + 0.5 * sin(t * (0.07 + 0.2 * hash(cell * 8.3 + shelf)) + 6.2832 * hash(cell * 4.9 + shelf + 9.0));
  float stars = isStar * (0.7 + 0.22 * wideVista) * starMag * (0.85 + 0.15 * waver) * gCover;
  vec3 starTint = mix(vec3(0.85, 0.9, 1.0), mix(vec3(1.0, 0.86, 0.68), vec3(0.72, 0.88, 1.0), hash(cell * 11.3 + shelf)), wideVista * 0.75);
  gl_FragColor = vec4(light.rgb + starTint * stars, clamp(light.a + stars, 0.0, 1.0));
}
`

const HORIZON_SCENES = new Set(['sunrise', 'atmosphere', 'aurora'])
const PILLAR_SCENES = new Set(['pillars', 'ghost'])
const FIELD_SCENES = new Set(['cloud', 'early', 'formation', 'nebula', 'supercluster', 'darkmatter'])
const RING_CENTER_SCENES = new Set(['blackhole', 'lion', 'einstein', 'supernova', 'eclipse', 'wormhole'])
const CENTERED_SCENES = new Set(['starburst', 'crabshell', 'transit', 'orrery'])

/**
 * Deterministic per-Song camera zoom:
 * - ~10% rare fully zoomed-out grand vista (0.58..0.84) showing the whole object in deep starlight
 * - ~40% sweeping medium framing (1.15..1.75)
 * - ~50% intimate close-up (1.75..2.85) immersed inside filaments, rings, or accretion glow
 */
function zoomForSong(_song, u, sceneName) {
  if (sceneName === 'starburst') {
    // Keep M82's diagonal disk, perpendicular superwind plumes, Hubble star, and radar sweep in frame
    return 0.88 + u * 0.28
  }
  if (CENTERED_SCENES.has(sceneName)) {
    return 0.92 + u * 0.52
  }
  if (u < 0.1) {
    // Rare wide reveal (slightly gentler floor on infinite fields so features stay legible)
    const lo = FIELD_SCENES.has(sceneName) ? 0.68 : 0.58
    const hi = FIELD_SCENES.has(sceneName) ? 0.88 : 0.84
    return lo + (u / 0.1) * (hi - lo)
  }
  if (u < 0.5) {
    const k = (u - 0.1) / 0.4
    return 1.15 + k * 0.6
  }
  const k = (u - 0.5) / 0.5
  const hi = HORIZON_SCENES.has(sceneName) ? 2.35 : 2.85
  return 1.75 + k * (hi - 1.75)
}

/**
 * Deterministic per-Song camera position (`u_pan`) tailored to the active zoom
 * and scene geometry so close-ups always frame glowing structure and rare
 * zoomed-out vistas sit balanced inside the viewport.
 */
function panForSong(_song, ux, uy, zoom, sceneName) {
  const dx = ux * 2 - 1
  const dy = uy * 2 - 1

  // Rare zoomed-out vista (and centered showcase scenes): keep the whole cosmic object gracefully centered
  if (CENTERED_SCENES.has(sceneName)) {
    return [dx * 0.08, dy * 0.07]
  }
  if (zoom < 1.0) {
    if (sceneName === 'ringed') return [-0.22 + dx * 0.08, -0.22 + dy * 0.08]
    if (sceneName === 'comet') return [-0.05 + dx * 0.08, -0.04 + dy * 0.08]
    return [dx * 0.09, dy * 0.09]
  }

  const reach = Math.min(1, Math.max(0, (zoom - 1.0) / 1.8))

  if (FIELD_SCENES.has(sceneName)) {
    return [dx * 0.48 * reach, dy * 0.48 * reach]
  }
  if (HORIZON_SCENES.has(sceneName)) {
    return [dx * 0.42 * reach, dy * 0.14 * reach]
  }
  if (PILLAR_SCENES.has(sceneName)) {
    return [dx * 0.34 * reach, -0.05 + dy * 0.26 * reach]
  }
  if (sceneName === 'ringed') {
    // Close-ups graze the sunlit limb and sweeping Cassini rings
    return [-0.08 + dx * 0.34 * reach, -0.18 + dy * 0.28 * reach]
  }
  if (sceneName === 'comet') {
    // Follow the axis from icy coma out along the twin tails
    const along = (ux - 0.35) * 0.65 * reach
    return [-0.18 + along * 0.85, -0.1 + along * 0.35 + dy * 0.14 * reach]
  }
  if (RING_CENTER_SCENES.has(sceneName)) {
    // At deep close-up, gravitate onto the luminous ring/accretion rim rather than dead-center shadow
    const ang = ux * Math.PI * 2
    const rad = (0.14 + 0.28 * uy) * reach
    return [Math.cos(ang) * rad, Math.sin(ang) * rad]
  }
  // Galaxies, pulsar, binary, quasar: organic off-center framing around core & arms
  return [dx * 0.36 * reach, dy * 0.32 * reach]
}

window.space = createSpaceRenderer({
  canvas: document.getElementById('space'),
  scenes,
  sceneFragment,
  nightBg: [0.0, 0.0, 0.0],
  dotGain: 0.55,
  initialSeed: 0.37,
  initialZoom: 1.45,
  frostForScene: () => 0.0,
  starsForScene: () => 0.0,
  zoomForSong,
  panForSong,
})
