// Winter sky & Christmas light, drawn on ikuradio's six-pixel dot matrix behind
// the Joulu Receiver. Five Nordic Christmas scenes:
//   - snowfall:    drifting snow over dark pine silhouettes & glowing village windows
//   - aurora:      Lapland revontulet (emerald, teal & violet curtains) over snowy fells
//   - candlelight: warm kynttilänvalo & hearth embers framed by frosted spruce
//   - starlight:   Joulutähti (radiant Christmas Star) casting golden beams in frost
//   - frost:       crystalline ice ferns blooming across a candlelit winter windowpane
//
// ?scene=<name> pins one scene; ?time=<seconds> freezes time for inspection.

const scenes = ['snowfall', 'aurora', 'candlelight', 'starlight', 'frost']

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

// Layered drifting snowfall field shared by winter scenes
float snowField(vec2 p, float t, float density) {
  float total = 0.0;
  for (int layer = 0; layer < 3; layer++) {
    float fl = float(layer);
    float scale = 5.5 + fl * 4.5;
    float speed = 0.16 + fl * 0.09;
    float sway = sin(t * (0.45 + fl * 0.2) + p.y * 2.2 + fl * 3.1) * (0.14 - fl * 0.03);
    vec2 q = vec2(p.x + sway + fl * 1.7 + u_seed * 4.0, p.y + t * speed) * scale;
    vec2 cell = floor(q);
    vec2 f = fract(q) - 0.5;
    vec2 jitter = (vec2(hash(cell + fl * 11.0), hash(cell + fl * 29.0)) - 0.5) * 0.62;
    float present = step(1.0 - density * (0.16 - fl * 0.025), hash(cell * 1.3 + fl * 7.3));
    float flake = smoothstep(0.26 - fl * 0.04, 0.03, length(f - jitter));
    total += present * flake * (0.95 - fl * 0.24);
  }
  return clamp(total, 0.0, 1.0);
}

// 1. Snowfall over a dark Nordic pine ridge with warm village cottage windows
vec4 snowfall(vec2 p, float t) {
  // Deep winter midnight spruce-indigo sky gradient
  float skyH = clamp((p.y + 1.0) * 0.5, 0.0, 1.0);
  vec3 sky = mix(vec3(0.05, 0.16, 0.18), vec3(0.02, 0.06, 0.12), skyH);
  float clouds = fbm(p * 1.2 + vec2(t * 0.015, 0.0) + u_seed * 6.0);
  sky += vec3(0.06, 0.13, 0.16) * smoothstep(0.42, 0.82, clouds) * 0.6;

  // Jagged spruce treeline along the bottom horizon
  float ridge = -0.68 + 0.18 * fbm(vec2(p.x * 2.6 + u_seed * 10.0, 1.0));
  float pines = ridge + 0.08 * abs(sin(p.x * 16.0 + u_seed * 9.0)) * (0.6 + 0.4 * hash(vec2(floor(p.x * 16.0), 2.0)));
  float inTrees = smoothstep(pines + 0.03, pines - 0.02, p.y);

  // Warm golden cottage windows glowing along the snowline
  vec2 wq = vec2(p.x * 7.5 + u_seed * 5.0, (p.y - ridge + 0.09) * 14.0);
  vec2 wi = floor(wq);
  vec2 wf = fract(wq) - 0.5;
  float hasWindow = step(0.76, hash(wi + 19.0)) * step(-0.95, p.y) * step(p.y, ridge - 0.01);
  float glowWin = hasWindow * smoothstep(0.36, 0.08, length(wf)) * (0.8 + 0.2 * sin(t * 2.1 + hash(wi) * 6.28));

  // Soft golden moonlit snow haze behind the trees
  float horizonGlow = exp(-abs(p.y - ridge) * 4.5) * 0.25;
  vec3 base = sky + vec3(0.28, 0.22, 0.14) * horizonGlow;
  base = mix(base, vec3(0.02, 0.06, 0.05), inTrees * 0.88);
  base += vec3(1.0, 0.72, 0.32) * glowWin * 1.15;

  // Drifting snow across the whole night
  float flakes = snowField(p, t, 1.05);
  vec3 color = base + vec3(0.92, 0.96, 1.0) * flakes * 0.92;
  float energy = clamp(0.18 + horizonGlow * 0.6 + clouds * 0.22 * (1.0 - inTrees) + glowWin * 0.95 + flakes * 0.9, 0.0, 1.0);
  return vec4(color, energy);
}

// 2. Lapland Aurora (Revontulet): emerald, arctic teal, and violet curtains over snowy fells
vec4 aurora(vec2 p, float t) {
  float waveA = sin(p.x * 2.1 + t * 0.26 + u_seed * 6.0) * 0.22 + 0.18 * sin(p.x * 4.3 - t * 0.18);
  float waveB = sin(p.x * 1.6 - t * 0.21 + u_seed * 11.0) * 0.28 + 0.15;
  float bandA = exp(-abs(p.y - waveA - 0.18) * 3.8);
  float bandB = exp(-abs(p.y - waveB - 0.34) * 4.6);
  // Vertical shimmering rays inside the aurora curtain
  float rays = 0.55 + 0.45 * fbm(vec2(p.x * 7.5 + t * 0.12, p.y * 1.4 - t * 0.08 + u_seed * 4.0));
  float curtainA = bandA * rays * smoothstep(-0.35, 0.55, p.y);
  float curtainB = bandB * (0.5 + 0.5 * fbm(vec2(p.x * 5.2 - t * 0.1, p.y * 2.0))) * smoothstep(-0.2, 0.7, p.y);

  vec3 emerald = vec3(0.14, 0.95, 0.58);
  vec3 teal = vec3(0.12, 0.68, 0.85);
  vec3 violet = vec3(0.72, 0.28, 0.88);
  vec3 light = mix(emerald, teal, smoothstep(0.1, 0.65, p.y)) * curtainA * 1.15
             + mix(teal, violet, smoothstep(0.25, 0.85, p.y)) * curtainB * 0.9;

  // Snowy Lapland fells silhouette along the bottom
  float fell = -0.62 + 0.16 * sin(p.x * 1.4 + u_seed * 5.0) + 0.07 * fbm(vec2(p.x * 3.0, 2.0));
  float inFell = smoothstep(fell + 0.04, fell - 0.02, p.y);
  float snowRim = smoothstep(0.05, 0.0, abs(p.y - fell)) * 0.55;
  float flakes = snowField(p, t * 0.7, 0.45);

  vec3 color = mix(light + vec3(0.03, 0.07, 0.11), vec3(0.04, 0.1, 0.12), inFell * 0.85)
             + vec3(0.55, 0.92, 0.85) * snowRim * (0.4 + curtainA)
             + vec3(0.88, 0.96, 1.0) * flakes * 0.55;
  float energy = clamp(0.12 + curtainA * 0.95 + curtainB * 0.75 + snowRim * 0.5 + flakes * 0.5, 0.0, 1.0);
  return vec4(color, energy);
}

// 3. Candlelight (Kynttilänvalo): warm beeswax flames, crimson hearth glow, and frosted pine boughs
vec4 candlelight(vec2 p, float t) {
  vec3 color = vec3(0.04, 0.09, 0.08);
  float energy = 0.12;
  // Three soft floating candle halos at different heights
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float cx = -0.62 + fi * 0.62 + 0.12 * sin(u_seed * 9.0 + fi * 2.4);
    float cy = -0.32 + 0.26 * hash(vec2(fi + 1.0, u_seed * 7.0));
    float flicker = 0.88 + 0.12 * sin(t * (3.1 + fi * 1.3) + fi * 4.0) + 0.06 * sin(t * 7.4 + fi);
    vec2 d = p - vec2(cx, cy);
    float r = length(d * vec2(1.0, 0.82));
    float halo = (exp(-r * 2.2) * 0.55 + exp(-r * 6.5) * 0.72) * flicker;
    // Teardrop candle flame core
    vec2 fd = vec2(d.x * 2.6, (d.y - 0.05) * 1.3);
    float flame = smoothstep(0.24, 0.02, length(fd)) * flicker;
    color += vec3(0.95, 0.42, 0.16) * halo * 0.72 + vec3(1.0, 0.84, 0.45) * flame * 1.1;
    energy += halo * 0.65 + flame * 0.8;
  }
  // Gentle floating hearth embers rising upward
  vec2 eq = vec2(p.x * 5.0 + sin(t * 0.4 + p.y * 2.0) * 0.3, p.y * 5.0 - t * 0.25);
  vec2 ei = floor(eq);
  vec2 ef = fract(eq) - 0.5;
  float ember = step(0.91, hash(ei + u_seed * 13.0)) * smoothstep(0.22, 0.02, length(ef));
  color += vec3(1.0, 0.58, 0.24) * ember * 0.9;
  energy += ember * 0.65;

  // Deep spruce evergreen vignette framing the corners
  float bough = smoothstep(0.65, 1.35, length(p)) * (0.55 + 0.45 * fbm(p * 4.5 + u_seed * 3.0));
  color = mix(color, vec3(0.05, 0.2, 0.15), bough * 0.55);
  return vec4(color, clamp(energy, 0.0, 1.0));
}

// 4. Starlight (Joulutähti): radiant eight-pointed Bethlehem Christmas Star over polar snow
vec4 starlight(vec2 p, float t) {
  vec2 s = vec2((hash(vec2(u_seed, 3.0)) - 0.5) * 0.5, 0.28 + 0.16 * hash(vec2(u_seed, 7.0)));
  vec2 d = p - s;
  float r = length(d);
  float pulse = 0.9 + 0.1 * sin(t * 1.15);

  // Primary vertical/horizontal cross beams + secondary diagonal beams
  float beam1 = exp(-abs(d.x) * 26.0) * exp(-abs(d.y) * 1.65) + exp(-abs(d.y) * 26.0) * exp(-abs(d.x) * 2.1);
  vec2 dr = turn(0.785398) * d;
  float beam2 = (exp(-abs(dr.x) * 34.0) * exp(-abs(dr.y) * 3.4) + exp(-abs(dr.y) * 34.0) * exp(-abs(dr.x) * 3.4)) * 0.6;
  float core = exp(-r * 6.5) * 1.15 + exp(-r * 1.9) * 0.45;
  float star = (core + beam1 * 0.92 + beam2) * pulse;

  // Frosty indigo winter sky & distant pine-mist shimmer
  float mist = fbm(p * 1.8 + vec2(t * 0.01, 0.0) + u_place * 0.1);
  vec3 sky = mix(vec3(0.03, 0.08, 0.16), vec3(0.08, 0.2, 0.28), mist * 0.65);
  float flakes = snowField(p, t * 0.6, 0.55);

  vec3 color = sky + mix(vec3(0.98, 0.72, 0.34), vec3(1.0, 0.96, 0.82), clamp(core, 0.0, 1.0)) * star
             + vec3(0.85, 0.92, 1.0) * flakes * 0.6;
  float energy = clamp(0.14 + mist * 0.18 + star * 0.85 + flakes * 0.5, 0.0, 1.0);
  return vec4(color, energy);
}

// 5. Frost: crystalline ice ferns blooming across a candlelit winter windowpane
vec4 frost(vec2 p, float t) {
  vec2 q = turn((u_seed - 0.5) * 0.8) * p * 1.35 + u_place * 0.04;
  vec2 w = q + 0.45 * vec2(fbm(q * 1.4 + t * 0.02), fbm(q * 1.4 - t * 0.015 + 5.0));
  // Sharp ridge-noise ice needles
  float fern1 = pow(1.0 - abs(2.0 * fbm(w * 2.1 + u_seed * 4.0) - 1.0), 3.4);
  float fern2 = pow(1.0 - abs(2.0 * fbm(w * 4.2 + 9.0) - 1.0), 4.0);
  float edgeFrost = smoothstep(0.25, 1.25, length(p));
  float crystal = (fern1 * 0.85 + fern2 * 0.55) * (0.45 + 0.75 * edgeFrost);

  // Warm golden candle glow shining softly through the unfrosted center of the pane
  float centerWarmth = exp(-length(p) * 1.65) * (0.85 + 0.15 * sin(t * 1.6));
  vec3 iceColor = mix(vec3(0.28, 0.68, 0.82), vec3(0.9, 0.97, 1.0), clamp(crystal * 1.2, 0.0, 1.0));
  vec3 warmColor = vec3(0.95, 0.66, 0.28) * centerWarmth * 0.58;

  vec3 color = vec3(0.03, 0.09, 0.11) + warmColor + iceColor * crystal * 1.15;
  float energy = clamp(0.14 + crystal * 0.92 + centerWarmth * 0.45, 0.0, 1.0);
  return vec4(color, energy);
}

void main() {
  float spacing = 6.0 * u_dpr;
  vec2 cell = floor(gl_FragCoord.xy / spacing);
  vec2 centre = (cell + 0.5) * spacing;
  vec2 p = (centre - 0.5 * u_resolution) / min(u_resolution.x, u_resolution.y) * 2.0;
  float t = u_time;

  vec4 light;
  if (u_scene < 0.5) light = snowfall(p, t);
  else if (u_scene < 1.5) light = aurora(p, t);
  else if (u_scene < 2.5) light = candlelight(p, t);
  else if (u_scene < 3.5) light = starlight(p, t);
  else light = frost(p, t);

  // Soft individual dot twinkle so every dot feels like winter light through frosted glass
  float own = hash(cell * 1.7 + 41.0);
  float pace = 0.3 + 0.85 * hash(cell * 2.3 + 7.0);
  light.rgb *= 0.86 + 0.24 * (0.5 + 0.5 * sin(t * pace + own * 6.2832));

  // Crisp winter stars glittering in the upper sky
  vec2 shelf = vec2(floor(u_seed * 100.0) + 17.0);
  float isStar = step(0.996, hash(cell + shelf)) * smoothstep(-0.35, 0.4, p.y);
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
