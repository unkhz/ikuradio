// Real-world Nordic Christmas scenes, drawn on ikuradio's six-pixel dot matrix behind
// the Joulu Receiver:
//   - forest:    snow-laden spruce forest at winter twilight with a warm cabin window
//   - window:    frozen crystalline ice flowers along a wooden cottage windowpane
//   - stove:     warm dancing fire & glowing embers inside a dark hearth / woodstove
//   - aurora:    Lapland revontulet (emerald, teal & violet curtains) over snowy fells
//   - starlight: radiant Christmas Star (Joulutähti) shining over snowy village roofs
//
// ?scene=<name> pins one scene; ?time=<seconds> freezes time for inspection.

const scenes = ['forest', 'window', 'stove', 'aurora', 'starlight']

const vertex = `attribute vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }`

const fragment = `
precision highp float;
uniform vec2 u_resolution;
uniform float u_time;
uniform float u_dpr;
uniform float u_scene;
uniform float u_seed;
uniform vec2 u_place;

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

// Layered drifting snowfall field shared by outdoor winter scenes
float snowField(vec2 p, float t, float density) {
  float total = 0.0;
  for (int layer = 0; layer < 3; layer++) {
    float fl = float(layer);
    float scale = 5.5 + fl * 4.5;
    float speed = 0.14 + fl * 0.08;
    float sway = sin(t * (0.4 + fl * 0.18) + p.y * 2.1 + fl * 3.1) * (0.12 - fl * 0.025);
    vec2 q = vec2(p.x + sway + fl * 1.7 + u_seed * 4.0, p.y + t * speed) * scale;
    vec2 cell = floor(q);
    vec2 f = fract(q) - 0.5;
    vec2 jitter = (vec2(hash(cell + fl * 11.0), hash(cell + fl * 29.0)) - 0.5) * 0.62;
    float present = step(1.0 - density * (0.15 - fl * 0.025), hash(cell * 1.3 + fl * 7.3));
    float flake = smoothstep(0.25 - fl * 0.04, 0.03, length(f - jitter));
    total += present * flake * (0.95 - fl * 0.24);
  }
  return clamp(total, 0.0, 1.0);
}

// Tiered Nordic spruce silhouette + snow-dusted upper bough caps
vec2 spruceLayer(vec2 p, float freq, float baseY, float height, float seedOff) {
  float x = p.x * freq + seedOff;
  float idx = floor(x);
  float fx = fract(x) - 0.5;
  float h = height * (0.72 + 0.56 * hash(vec2(idx, seedOff)));
  float topY = baseY + h;
  float rel = (topY - p.y) / max(h, 0.001);
  // Tiered bough notches along the cone so trees read unmistakably as spruces
  float tier = fract(rel * 4.5);
  float width = rel * (0.38 + 0.14 * tier);
  float inTree = step(0.0, rel) * step(p.y, topY) * smoothstep(width + 0.03, width - 0.02, abs(fx));
  float snowCap = inTree * smoothstep(0.45, 0.08, tier) * smoothstep(0.05, 0.25, rel);
  return vec2(inTree, snowCap);
}

// 1. Snowy spruce forest at Nordic twilight with a distant warm cabin window
vec4 forest(vec2 p, float t) {
  float skyH = clamp((p.y + 1.0) * 0.5, 0.0, 1.0);
  vec3 sky = mix(vec3(0.07, 0.17, 0.24), vec3(0.02, 0.05, 0.11), skyH);
  // Soft pale winter moon behind upper haze
  vec2 moonPos = vec2(0.55 - u_seed * 0.35, 0.58);
  float moon = exp(-length(p - moonPos) * 5.2) * 0.55 + smoothstep(0.11, 0.06, length(p - moonPos)) * 0.9;
  sky += vec3(0.75, 0.86, 0.96) * moon * 0.65;

  // Distant snowy hill and back treeline
  float hill = -0.52 + 0.1 * sin(p.x * 1.4 + u_seed * 6.0) + 0.04 * cos(p.x * 3.1);
  vec2 back = spruceLayer(p, 5.2, hill - 0.1, 0.42, u_seed * 11.0 + 3.0);
  // Foreground snow-laden spruces framing left and right
  vec2 mid = spruceLayer(p, 3.1, -0.82, 0.72, u_seed * 7.0 + 1.2);
  float ground = smoothstep(hill - 0.12, hill - 0.18, p.y);

  // Small glowing cottage window nestled in the clearing near center-left
  vec2 cab = vec2(-0.18 + (u_seed - 0.5) * 0.3, hill - 0.17);
  vec2 wd = abs(p - cab);
  float cabinGlow = exp(-length(p - cab) * 5.5) * 0.55;
  float win = step(wd.x, 0.055) * step(wd.y, 0.045) * (1.0 - step(wd.x, 0.008)) * (1.0 - step(wd.y, 0.008));

  vec3 color = sky;
  color = mix(color, vec3(0.04, 0.11, 0.13), back.x * 0.85);
  color += vec3(0.52, 0.68, 0.78) * back.y * 0.35;
  color = mix(color, vec3(0.16, 0.26, 0.32), ground * 0.75);
  color += vec3(0.95, 0.62, 0.24) * cabinGlow * (0.9 + 0.1 * sin(t * 2.2));
  color += vec3(1.0, 0.82, 0.42) * win * 1.25;
  color = mix(color, vec3(0.02, 0.07, 0.06), mid.x * 0.92);
  color += vec3(0.76, 0.86, 0.94) * mid.y * 0.65;

  float flakes = snowField(p, t, 1.0);
  color += vec3(0.92, 0.96, 1.0) * flakes * 0.9;
  float energy = clamp(0.14 + moon * 0.45 + back.y * 0.25 + mid.y * 0.5 + cabinGlow * 0.7 + win + flakes * 0.88, 0.0, 1.0);
  return vec4(color, energy);
}

// Geometric 6-fold crystalline ice flower rosette (symmetric snowflake crystal, never organic)
float iceRosette(vec2 q, float size) {
  float r = length(q) / size;
  if (r > 1.35) return 0.0;
  float a = atan(q.y, q.x);
  // Fold into 60-degree crystal symmetry
  float sector = abs(mod(a + 0.5236, 1.0472) - 0.5236);
  vec2 sp = vec2(cos(sector), sin(sector)) * r;
  // Main crystal spine + 3 crisp 60-degree feather barbs
  float spine = smoothstep(0.065, 0.01, abs(sp.y)) * smoothstep(1.05, 0.15, sp.x);
  float b1 = smoothstep(0.055, 0.01, abs(sp.y - (sp.x - 0.32) * 1.15)) * step(0.32, sp.x) * step(sp.x, 0.68);
  float b2 = smoothstep(0.05, 0.01, abs(sp.y - (sp.x - 0.58) * 1.15)) * step(0.58, sp.x) * step(sp.x, 0.88);
  float core = smoothstep(0.18, 0.04, r);
  return clamp(max(max(spine, core), max(b1, b2)) * smoothstep(1.15, 0.25, r), 0.0, 1.0);
}

// 2. Frozen ice flowers on a wooden cottage windowpane looking out to snowy night
vec4 windowPane(vec2 p, float t) {
  // Cold twilight blue night outside + gentle snow beyond the glass
  vec3 outside = mix(vec3(0.04, 0.12, 0.22), vec3(0.02, 0.06, 0.14), clamp((p.y + 1.0) * 0.5, 0.0, 1.0));
  float outSnow = snowField(p * 1.15, t * 0.7, 0.75);
  outside += vec3(0.75, 0.88, 1.0) * outSnow * 0.55;

  // Warm golden indoor candlelight reflecting softly near the lower center of the glass
  float warmth = exp(-length(p - vec2(0.0, -0.35)) * 1.6) * (0.88 + 0.12 * sin(t * 2.4));

  // Crisp 6-fold ice-flower crystals clustered neatly in the four pane corners
  float crystals = 0.0;
  crystals = max(crystals, iceRosette(p - vec2(-0.82, 0.68), 0.42));
  crystals = max(crystals, iceRosette(p - vec2(-0.52, 0.78), 0.24));
  crystals = max(crystals, iceRosette(p - vec2(0.84, 0.64), 0.38));
  crystals = max(crystals, iceRosette(p - vec2(0.56, 0.76), 0.22));
  crystals = max(crystals, iceRosette(p - vec2(-0.80, -0.66), 0.44));
  crystals = max(crystals, iceRosette(p - vec2(-0.48, -0.78), 0.25));
  crystals = max(crystals, iceRosette(p - vec2(0.82, -0.68), 0.40));
  crystals = max(crystals, iceRosette(p - vec2(0.52, -0.76), 0.23));
  // Subtle frost rim hugging the pane border
  float borderDist = min(min(abs(p.x), abs(p.y)), min(abs(abs(p.x) - 1.15), abs(abs(p.y) - 0.92)));
  float rime = smoothstep(0.20, 0.02, borderDist) * (0.35 + 0.35 * hash(floor(p * 18.0)));
  float shimmer = 0.85 + 0.15 * sin(t * 1.4 + p.x * 5.0 - p.y * 4.0);

  // Wooden window cross-mullions (clean dark timber bars dividing the four panes)
  float mullionX = smoothstep(0.055, 0.032, abs(p.x));
  float mullionY = smoothstep(0.055, 0.032, abs(p.y));
  float mullion = clamp(mullionX + mullionY, 0.0, 1.0);
  float sill = smoothstep(-0.84, -0.88, p.y);
  float wood = max(mullion, sill);

  vec3 frostCol = mix(vec3(0.45, 0.78, 0.94), vec3(0.92, 0.98, 1.0), crystals);
  vec3 color = outside + vec3(0.95, 0.68, 0.30) * warmth * 0.42 + frostCol * (crystals * 1.1 + rime * 0.45) * shimmer;
  // Subtle warm edge highlight on the wooden mullions
  vec3 woodCol = vec3(0.11, 0.07, 0.04) + vec3(0.24, 0.14, 0.06) * warmth;
  color = mix(color, woodCol, wood * 0.92);
  float energy = clamp(0.14 + outSnow * 0.4 + warmth * 0.38 + (crystals * 0.95 + rime * 0.4) * (1.0 - wood) + wood * 0.15, 0.0, 1.0);
  return vec4(color, energy);
}

// 3. Fire in the woodstove / hearth (takka / puuhella): arched opening, logs, dancing flames & rising sparks
vec4 stove(vec2 p, float t) {
  // Arched hearth opening centered in the lower two-thirds
  vec2 hp = p - vec2(0.0, -0.22);
  float archTop = 0.56 - 0.38 * hp.x * hp.x;
  float inOpening = smoothstep(0.68, 0.62, abs(hp.x))
                  * smoothstep(archTop + 0.04, archTop - 0.03, hp.y)
                  * smoothstep(-0.62, -0.56, hp.y);
  float archRim = smoothstep(0.08, 0.0, abs(hp.y - archTop)) * step(abs(hp.x), 0.72) * step(-0.58, hp.y);

  // Flickering fire tongues rising from the ember bed
  float sway = sin(t * 2.6 + hp.y * 4.5) * 0.08 + sin(t * 5.1 - hp.y * 6.0) * 0.035;
  vec2 fp = vec2(hp.x + sway * smoothstep(-0.5, 0.4, hp.y), hp.y + 0.48);
  float n1 = fbm(vec2(fp.x * 3.2, fp.y * 2.4 - t * 1.45 + u_seed * 4.0));
  float n2 = fbm(vec2(fp.x * 6.0 - 2.0, fp.y * 4.2 - t * 2.3));
  // Three natural flame licks across the birch logs
  float l1 = exp(-abs(fp.x + 0.22) * 5.2) * (0.72 + 0.35 * n1);
  float l2 = exp(-abs(fp.x) * 3.8) * (0.95 + 0.4 * n1);
  float l3 = exp(-abs(fp.x - 0.24) * 5.5) * (0.68 + 0.35 * n2);
  float flameHeight = (l1 + l2 + l3) * 0.68;
  float flame = smoothstep(flameHeight, flameHeight - 0.36, fp.y) * step(-0.08, fp.y);
  float hotCore = smoothstep(flameHeight * 0.55, 0.02, fp.y) * smoothstep(0.42, 0.04, abs(fp.x)) * (0.75 + 0.25 * n2);

  // Glowing ember coal bed + dark crossed birch log silhouettes at bottom of opening
  float embers = smoothstep(0.18, -0.06, fp.y) * (0.65 + 0.35 * sin(t * 2.0 + hp.x * 9.0 + n1 * 4.0));
  float log1 = smoothstep(0.055, 0.03, abs(fp.y - 0.08 - fp.x * 0.14)) * step(abs(fp.x), 0.44);
  float log2 = smoothstep(0.05, 0.025, abs(fp.y - 0.06 + fp.x * 0.16)) * step(abs(fp.x), 0.38);
  float logs = max(log1, log2);

  // Rising golden sparks inside the firebox
  vec2 sq = vec2(hp.x * 6.5 + sin(t * 0.8 + hp.y * 3.0) * 0.35, hp.y * 6.5 - t * 0.85);
  vec2 si = floor(sq);
  vec2 sf = fract(sq) - 0.5;
  float spark = step(0.90, hash(si + u_seed * 13.0)) * smoothstep(0.22, 0.03, length(sf)) * inOpening * step(-0.3, hp.y);

  // Fire colour ramp: deep crimson -> rich orange -> bright golden-white core
  vec3 fireCol = mix(vec3(0.88, 0.20, 0.04), vec3(1.0, 0.58, 0.12), clamp(flame * 1.1, 0.0, 1.0));
  fireCol = mix(fireCol, vec3(1.0, 0.92, 0.58), clamp(hotCore, 0.0, 1.0));
  vec3 emberCol = vec3(1.0, 0.32, 0.06) * embers;

  // Warm ambient firelight washing across the dark masonry surround
  float roomGlow = exp(-length(hp) * 1.45) * (0.85 + 0.15 * sin(t * 3.7) + 0.08 * sin(t * 7.1));
  vec3 surround = vec3(0.05, 0.04, 0.04) + vec3(0.45, 0.18, 0.06) * roomGlow + vec3(0.55, 0.25, 0.09) * archRim * 0.45;
  vec3 inside = vec3(0.04, 0.02, 0.015) + emberCol + fireCol * flame * 1.15;
  inside = mix(inside, vec3(0.08, 0.03, 0.02), logs * 0.82);
  inside += vec3(1.0, 0.78, 0.34) * spark * 1.2;

  vec3 color = mix(surround, inside, inOpening);
  float energy = clamp(0.10 + roomGlow * 0.32 + inOpening * (embers * 0.75 + flame * 0.95 + hotCore * 0.45) + spark * 0.8, 0.0, 1.0);
  return vec4(color, energy);
}

// 4. Lapland Aurora (Revontulet): emerald, arctic teal, and violet curtains over snowy fells & spruces
vec4 aurora(vec2 p, float t) {
  float waveA = sin(p.x * 2.1 + t * 0.26 + u_seed * 6.0) * 0.22 + 0.18 * sin(p.x * 4.3 - t * 0.18);
  float waveB = sin(p.x * 1.6 - t * 0.21 + u_seed * 11.0) * 0.28 + 0.15;
  float bandA = exp(-abs(p.y - waveA - 0.18) * 3.8);
  float bandB = exp(-abs(p.y - waveB - 0.34) * 4.6);
  float rays = 0.55 + 0.45 * fbm(vec2(p.x * 7.5 + t * 0.12, p.y * 1.4 - t * 0.08 + u_seed * 4.0));
  float curtainA = bandA * rays * smoothstep(-0.35, 0.55, p.y);
  float curtainB = bandB * (0.5 + 0.5 * fbm(vec2(p.x * 5.2 - t * 0.1, p.y * 2.0))) * smoothstep(-0.2, 0.7, p.y);

  vec3 emerald = vec3(0.14, 0.95, 0.58);
  vec3 teal = vec3(0.12, 0.68, 0.85);
  vec3 violet = vec3(0.72, 0.28, 0.88);
  vec3 light = mix(emerald, teal, smoothstep(0.1, 0.65, p.y)) * curtainA * 1.15
             + mix(teal, violet, smoothstep(0.25, 0.85, p.y)) * curtainB * 0.9;

  float fell = -0.60 + 0.15 * sin(p.x * 1.4 + u_seed * 5.0) + 0.05 * cos(p.x * 3.2);
  float inFell = smoothstep(fell + 0.03, fell - 0.02, p.y);
  float snowRim = smoothstep(0.05, 0.0, abs(p.y - fell)) * 0.55;
  vec2 trees = spruceLayer(p, 4.8, fell - 0.22, 0.32, u_seed * 9.0);
  float flakes = snowField(p, t * 0.7, 0.45);

  vec3 color = mix(light + vec3(0.03, 0.07, 0.11), vec3(0.04, 0.10, 0.12), inFell * 0.88);
  color = mix(color, vec3(0.02, 0.06, 0.06), trees.x * 0.9);
  color += vec3(0.55, 0.92, 0.85) * snowRim * (0.4 + curtainA) + vec3(0.88, 0.96, 1.0) * flakes * 0.55;
  float energy = clamp(0.12 + curtainA * 0.95 + curtainB * 0.75 + snowRim * 0.5 + flakes * 0.5, 0.0, 1.0);
  return vec4(color, energy);
}

// 5. Starlight (Joulutähti): radiant Christmas Star over quiet snowy village rooftops & church steeple
vec4 starlight(vec2 p, float t) {
  vec2 s = vec2((hash(vec2(u_seed, 3.0)) - 0.5) * 0.42, 0.34 + 0.12 * hash(vec2(u_seed, 7.0)));
  vec2 d = p - s;
  float r = length(d);
  float pulse = 0.9 + 0.1 * sin(t * 1.15);

  float beam1 = exp(-abs(d.x) * 26.0) * exp(-abs(d.y) * 1.65) + exp(-abs(d.y) * 26.0) * exp(-abs(d.x) * 2.1);
  vec2 dr = turn(0.785398) * d;
  float beam2 = (exp(-abs(dr.x) * 34.0) * exp(-abs(dr.y) * 3.4) + exp(-abs(dr.y) * 34.0) * exp(-abs(dr.x) * 3.4)) * 0.6;
  float core = exp(-r * 6.5) * 1.15 + exp(-r * 1.9) * 0.45;
  float star = (core + beam1 * 0.92 + beam2) * pulse;

  // Quiet snowy village skyline & church steeple along the bottom horizon
  float vx = p.x * 3.5 + u_seed * 4.0;
  float vi = floor(vx);
  float vf = fract(vx) - 0.5;
  float roofH = -0.66 + 0.10 * hash(vec2(vi, 2.0));
  float gable = roofH + max(0.0, 0.12 - abs(vf) * 0.32);
  // Steeple near center
  float steeple = -0.64 + max(0.0, 0.44 - abs(p.x + 0.05) * 3.2);
  float skyline = max(gable, steeple);
  float inVillage = smoothstep(skyline + 0.02, skyline - 0.02, p.y);
  float roofSnow = smoothstep(0.035, 0.0, abs(p.y - skyline)) * 0.75;
  // Warm cottage windows in the village
  vec2 wq = vec2(vx * 2.0, (p.y - roofH + 0.08) * 12.0);
  vec2 wi = floor(wq);
  vec2 wf = fract(wq) - 0.5;
  float win = step(0.68, hash(wi + 7.0)) * step(-0.92, p.y) * step(p.y, roofH - 0.02) * smoothstep(0.28, 0.06, length(wf));

  vec3 sky = mix(vec3(0.04, 0.10, 0.20), vec3(0.02, 0.05, 0.12), clamp((p.y + 1.0) * 0.5, 0.0, 1.0));
  float flakes = snowField(p, t * 0.6, 0.55);

  vec3 color = sky + mix(vec3(0.98, 0.72, 0.34), vec3(1.0, 0.96, 0.82), clamp(core, 0.0, 1.0)) * star;
  color = mix(color, vec3(0.03, 0.06, 0.09), inVillage * 0.9);
  color += vec3(0.84, 0.90, 0.98) * roofSnow + vec3(1.0, 0.76, 0.34) * win * 1.15 + vec3(0.86, 0.93, 1.0) * flakes * 0.6;
  float energy = clamp(0.14 + star * 0.85 + roofSnow * 0.5 + win * 0.95 + flakes * 0.5, 0.0, 1.0);
  return vec4(color, energy);
}

void main() {
  float spacing = 6.0 * u_dpr;
  vec2 cell = floor(gl_FragCoord.xy / spacing);
  vec2 centre = (cell + 0.5) * spacing;
  vec2 p = (centre - 0.5 * u_resolution) / min(u_resolution.x, u_resolution.y) * 2.0;
  float t = u_time;

  vec4 light;
  if (u_scene < 0.5) light = forest(p, t);
  else if (u_scene < 1.5) light = windowPane(p, t);
  else if (u_scene < 2.5) light = stove(p, t);
  else if (u_scene < 3.5) light = aurora(p, t);
  else light = starlight(p, t);

  // Soft individual dot twinkle so every dot feels like winter light
  float own = hash(cell * 1.7 + 41.0);
  float pace = 0.3 + 0.85 * hash(cell * 2.3 + 7.0);
  light.rgb *= 0.86 + 0.24 * (0.5 + 0.5 * sin(t * pace + own * 6.2832));

  // Crisp winter stars glittering in the upper sky (outdoor scenes only; skipped inside the stove)
  vec2 shelf = vec2(floor(u_seed * 100.0) + 17.0);
  float outdoor = step(0.5, abs(u_scene - 2.0));
  float isStar = outdoor * step(0.996, hash(cell + shelf)) * smoothstep(-0.35, 0.4, p.y);
  float waver = 0.5 + 0.5 * sin(t * (0.45 + 0.9 * hash(cell * 5.7 + shelf)) + 6.2832 * hash(cell * 3.1 + shelf));
  float stars = isStar * (0.45 + 0.55 * waver);

  vec3 color = light.rgb + vec3(1.0, 0.94, 0.8) * stars * 0.85;
  float energy = clamp(light.a + stars * 0.7, 0.0, 1.0);

  vec2 inCell = fract(gl_FragCoord.xy / spacing) - 0.5;
  float radius = mix(0.06, 0.39, clamp(energy * 1.15, 0.0, 1.0));
  float aa = 1.2 / spacing;
  float dot = 1.0 - smoothstep(radius - aa, radius + aa, length(inCell));
  // Keep background quiet enough that editorial serif lyrics stay effortlessly readable
  vec3 nightBg = vec3(0.027, 0.078, 0.071);
  vec3 finalColor = mix(nightBg, color * 0.62, dot);
  gl_FragColor = vec4(finalColor, 1.0);
}
`

const canvas = document.getElementById('space')
const gl = canvas?.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' })
const still = window.matchMedia('(prefers-reduced-motion: reduce)')
const params = new URLSearchParams(location.search)
const asked = params.get('scene')
let pinned = scenes.includes(asked) ? scenes.indexOf(asked) : undefined
const heldAt = params.has('time') && Number.isFinite(Number(params.get('time'))) ? Number(params.get('time')) : undefined

let uniforms
let scene = pinned ?? 0
let seed = 0.24
let place = [0, 0]
let frame
let last = 0
const started = performance.now()

function compile(type, source) {
  const shader = gl.createShader(type)
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader))
  return shader
}

function begin() {
  const program = gl.createProgram()
  gl.attachShader(program, compile(gl.VERTEX_SHADER, vertex))
  gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragment))
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program))
  gl.useProgram(program)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
  const at = gl.getAttribLocation(program, 'p')
  gl.enableVertexAttribArray(at)
  gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0)
  uniforms = Object.fromEntries(
    ['resolution', 'time', 'dpr', 'scene', 'seed', 'place'].map((name) => [name, gl.getUniformLocation(program, `u_${name}`)]),
  )
}

function fit() {
  const scale = Math.min(devicePixelRatio || 1, 1.5, Math.sqrt(2_000_000 / (innerWidth * innerHeight)))
  canvas.width = Math.round(innerWidth * scale)
  canvas.height = Math.round(innerHeight * scale)
  gl.viewport(0, 0, canvas.width, canvas.height)
  gl.uniform2f(uniforms.resolution, canvas.width, canvas.height)
  gl.uniform1f(uniforms.dpr, scale)
  draw()
}

function draw(now = performance.now()) {
  gl.uniform1f(uniforms.time, heldAt ?? (still.matches ? 0 : (now - started) / 1000))
  gl.uniform1f(uniforms.scene, scene)
  gl.uniform1f(uniforms.seed, seed)
  gl.uniform2f(uniforms.place, place[0], place[1])
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
}

function drift(now) {
  frame = requestAnimationFrame(drift)
  if (now - last < 50) return
  last = now
  draw(now)
}

function play() {
  cancelAnimationFrame(frame)
  if (heldAt === undefined && !still.matches && !document.hidden) frame = requestAnimationFrame(drift)
}

if (gl) {
  try {
    begin()
    fit()
    play()
    addEventListener('resize', fit)
    document.addEventListener('visibilitychange', play)
    still.addEventListener('change', () => {
      draw()
      play()
    })
  } catch (error) {
    console.warn(`joulu sky stays quiet: ${error.message}`)
  }
}

function mix(n) {
  n = Math.imul(n ^ (n >>> 16), 0x85ebca6b)
  n = Math.imul(n ^ (n >>> 13), 0xc2b2ae35)
  return (n ^ (n >>> 16)) >>> 0
}

function notifyScene() {
  const active = scenes[scene] ?? scenes[0]
  document.documentElement.dataset.scene = active
  dispatchEvent(new CustomEvent('joulu:scene', { detail: { scene: active, scenes } }))
}

window.space = {
  scenes,
  current() {
    return scenes[scene] ?? scenes[0]
  },
  setScene(name) {
    const idx = scenes.indexOf(name)
    if (idx < 0 || !uniforms) return
    pinned = idx
    scene = idx
    draw()
    notifyScene()
  },
  tune(song) {
    if (!uniforms) return
    const n = Number(BigInt(song) % 4294967291n) >>> 0
    const [a, b, c, d] = [mix(n + 1), mix(n + 0x9e3779b9), mix(n ^ 0x7f4a7c15), mix(n * 31 + 7)]
    seed = (a % 100000) / 100000
    place = [((b % 100000) / 100000 - 0.5) * 60, ((c % 100000) / 100000 - 0.5) * 60]
    if (pinned === undefined) scene = d % scenes.length
    draw()
    notifyScene()
  },
}

notifyScene()
