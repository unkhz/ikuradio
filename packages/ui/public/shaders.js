// Shared WebGL multi-pass background renderer for ikuradio and themed Shows.
//
// Pipeline:
//   1. Scene pass -> offscreen RGBA texture (FBO A), rendering the smooth light field
//      and scene alpha/energy.
//   2. Optional optical Gaussian bokeh blur (FBO A <-> FBO B, 2-iteration separable
//      9-tap kernel at half resolution) when frosted glass is active (`frost > 0`).
//   3. Present pass -> screen:
//      - Normal mode (`frost == 0`): ikuradio's signature six-pixel dot matrix with
//        per-dot twinkle and far stars.
//      - Frosted glass mode (`frost > 0`): full-resolution procedural dendritic
//        ice-flower crystal height field, surface-normal optical refraction with subtle
//        chromatic dispersion, translucent frost scattering tinted by the blurred scene
//        behind the glass, and soft directional crystal facet sheen.
//
// Usable in both themed Shows (e.g. Joulu's `window` scene) and main `ikuradio`
// (via `?frost=1` or `window.space.setFrost(amount)`).

const quadVertex = `attribute vec2 p;
varying vec2 v_uv;
void main() {
  v_uv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}`

// Separable 9-tap Gaussian blur pass (run H then V, twice, for creamy optical bokeh)
const blurFragment = `precision highp float;
uniform sampler2D u_tex;
uniform vec2 u_texel;
uniform vec2 u_dir;
varying vec2 v_uv;
void main() {
  vec4 sum = texture2D(u_tex, v_uv) * 0.1633;
  vec2 step1 = u_dir * u_texel;
  sum += (texture2D(u_tex, v_uv + step1 * 1.45) + texture2D(u_tex, v_uv - step1 * 1.45)) * 0.1531;
  sum += (texture2D(u_tex, v_uv + step1 * 3.35) + texture2D(u_tex, v_uv - step1 * 3.35)) * 0.1224;
  sum += (texture2D(u_tex, v_uv + step1 * 5.30) + texture2D(u_tex, v_uv - step1 * 5.30)) * 0.0836;
  sum += (texture2D(u_tex, v_uv + step1 * 7.25) + texture2D(u_tex, v_uv - step1 * 7.25)) * 0.0493;
  sum += (texture2D(u_tex, v_uv + step1 * 9.20) + texture2D(u_tex, v_uv - step1 * 9.20)) * 0.0100;
  gl_FragColor = sum;
}`

// Present pass: dot matrix (when u_frost == 0) + full-res dendritic frosted glass (when u_frost > 0)
const presentFragment = `precision highp float;
uniform sampler2D u_sceneTex;
uniform sampler2D u_blurTex;
uniform vec2 u_resolution;
uniform float u_time;
uniform float u_dpr;
uniform float u_seed;
uniform float u_frost;
uniform float u_stars;
uniform float u_dotGain;
uniform vec3 u_nightBg;
varying vec2 v_uv;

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
  for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.06 + 11.3; a *= 0.5; }
  return v;
}
mat2 turn(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }

// One Voronoi layer of feathery dendritic frost-flower blooms (like real frozen windowpane ice).
// Each crystal nucleation cell radiates curved branching fern fronds with fine angled ice barbs
// that interlock seamlessly across neighbouring cells without any discrete star stamps.
vec2 frostLayer(vec2 p, float scale, float seedOff) {
  vec2 sp = p * scale;
  vec2 cell = floor(sp);
  vec2 f = fract(sp);
  float bestCrystal = 0.0;
  float bestSpine = 0.0;

  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(float(x), float(y));
      vec2 id = cell + g;
      vec2 rnd = hash2(id + seedOff);
      vec2 o = 0.14 + 0.72 * rnd;
      vec2 d = g + o - f;
      float r = length(d);
      if (r > 1.32) continue;

      float baseAng = rnd.x * 6.283185 + seedOff * 1.7;
      float ang = atan(d.y, d.x) - baseAng;
      // 5 to 7 gently curving primary fern fronds per crystal bloom
      float fronds = 5.0 + floor(rnd.y * 3.0);
      float curl = (rnd.x - 0.5) * 1.35;
      float sector = ang * fronds + r * curl * 2.6;
      // Sharp primary stem ridge inside each frond sector
      float stem = pow(max(0.0, cos(sector)), 4.0);
      // Angled chevron feather barbs branching outward along each primary stem
      float distFromStem = abs(sin(sector));
      float barbWave = 0.5 + 0.5 * cos(r * 34.0 - distFromStem * 14.0 + rnd.y * 6.28);
      float feather = smoothstep(0.68, 0.05, distFromStem) * pow(barbWave, 2.2);
      // Secondary finer crystalline sub-needles near the outer frond tips
      float micro = pow(0.5 + 0.5 * cos(r * 62.0 + distFromStem * 22.0), 3.0) * smoothstep(0.82, 0.12, distFromStem);
      // Organic lacy reach of this bloom
      float reach = 0.62 + 0.42 * rnd.y + 0.14 * sin(ang * 3.0 + rnd.x * 6.28);
      float env = smoothstep(reach, reach * 0.14, r) * smoothstep(0.01, 0.10, r);
      float crystal = env * clamp(stem * 0.72 + feather * 0.78 + micro * 0.36, 0.0, 1.0);
      float spine = env * clamp(stem * 0.85 + feather * 0.45, 0.0, 1.0);
      bestCrystal = max(bestCrystal, crystal);
      bestSpine = max(bestSpine, spine);
    }
  }
  return vec2(bestCrystal, bestSpine);
}

// Multi-scale continuous frost-flower crystal tapestry: returns (height/density, crisp ridge)
vec2 frostTapestry(vec2 p, float seed) {
  // Zoomed-in macro crystal scale so fronds sweep gently as atmospheric texture rather than busy clusters
  vec2 w = vec2(fbm(p * 1.35 + seed * 5.0), fbm(p * 1.35 + seed * 5.0 + 7.3)) - 0.5;
  vec2 q = p + w * 0.16;
  vec2 L1 = frostLayer(q, 1.35, seed * 13.0 + 1.1);
  vec2 L2 = frostLayer(turn(0.58) * q + vec2(3.7, -2.1), 2.55, seed * 19.0 + 4.3);
  vec2 L3 = frostLayer(turn(-0.82) * p + vec2(-1.9, 4.4), 5.1, seed * 29.0 + 8.7);
  float fineRime = fbm(p * 13.0 + w * 3.0 + seed * 11.0);

  // Combine overlapping scales so frost sweeps softly across the glass with airy refracted pockets
  float density = clamp(L1.x * 0.56 + L2.x * 0.44 + L3.x * 0.28 + fineRime * 0.14, 0.0, 1.0);
  float ridge = clamp(max(L1.y * 0.78, max(L2.y * 0.68, L3.y * 0.52)), 0.0, 1.0);
  // Gently richer frost density toward the outer perimeter, keeping center calm for lyrics
  float radial = smoothstep(0.18, 1.45, length(p * vec2(0.72, 0.92)));
  density = clamp(density * (0.72 + 0.34 * radial), 0.0, 1.0);
  return vec2(density, ridge);
}

vec4 sampleFrostedGlass(vec2 uv, vec2 p) {
  // Sample dendritic crystal height field + finite-difference surface normal
  float eps = 3.0 / min(u_resolution.x, u_resolution.y);
  vec2 c0 = frostTapestry(p, u_seed);
  vec2 cx = frostTapestry(p + vec2(eps, 0.0), u_seed);
  vec2 cy = frostTapestry(p + vec2(0.0, eps), u_seed);

  float h0 = c0.x * 0.65 + c0.y * 0.35;
  float hx = cx.x * 0.65 + cx.y * 0.35;
  float hy = cy.x * 0.65 + cy.y * 0.35;
  vec2 grad = vec2(hx - h0, hy - h0) / max(eps, 0.0001);
  vec3 N = normalize(vec3(-grad * 0.055, 1.0));

  // Optical refraction through the ice facets with subtle icy chromatic dispersion
  vec2 refractOff = N.xy * (0.045 + 0.035 * c0.x);
  vec2 disp = N.xy * 0.004;
  float r = texture2D(u_blurTex, clamp(uv + refractOff + disp, 0.004, 0.996)).r;
  float g = texture2D(u_blurTex, clamp(uv + refractOff, 0.004, 0.996)).g;
  float b = texture2D(u_blurTex, clamp(uv + refractOff - disp, 0.004, 0.996)).b;
  vec3 refracted = vec3(r, g, b);

  // Local luminance of the blurred scene behind the glass drives frost backlighting
  float bgLum = dot(refracted, vec3(0.299, 0.587, 0.114));

  // Translucent ice-crystal scattering: cool twilight frost tinted by the blurred scene behind the pane
  vec3 iceBacklit = mix(refracted * 1.25 + vec3(0.05, 0.09, 0.13), vec3(0.62, 0.78, 0.88), 0.32 + 0.34 * bgLum);
  float frostCover = smoothstep(0.18, 0.86, c0.x);
  vec3 glass = mix(refracted * 0.95, iceBacklit, frostCover * 0.62);

  // Subtle crystalline edges along the sweeping feathery fern spines + slow drifting winter sheen
  vec3 lightDir = normalize(vec3(0.38 * sin(u_time * 0.14) - 0.2, 0.55, 0.85));
  float spec = pow(max(dot(N, lightDir), 0.0), 12.0);
  float ridgeGlint = smoothstep(0.32, 0.92, c0.y) * (0.26 + 0.74 * spec) * (0.42 + 0.58 * bgLum);
  glass += vec3(0.76, 0.90, 0.98) * ridgeGlint * 0.42;

  float centerQuiet = 1.0 - 0.18 * exp(-dot(p, p) * 1.4);
  glass *= 0.85 * centerQuiet;
  float energy = clamp(0.14 + bgLum * 0.55 + frostCover * 0.34 + ridgeGlint * 0.38, 0.0, 0.95);
  return vec4(glass, energy);
}

void main() {
  // Every scene — including optical frosted glass — passes through ikuradio's six-pixel dot matrix
  float spacing = 6.0 * u_dpr;
  vec2 cell = floor(gl_FragCoord.xy / spacing);
  vec2 centre = (cell + 0.5) * spacing;
  vec2 cellUv = centre / u_resolution;
  vec2 cellP = (centre - 0.5 * u_resolution) / min(u_resolution.x, u_resolution.y) * 2.0;

  vec4 light;
  if (u_frost <= 0.001) {
    light = texture2D(u_sceneTex, cellUv);
  } else if (u_frost >= 0.999) {
    light = sampleFrostedGlass(cellUv, cellP);
  } else {
    light = mix(texture2D(u_sceneTex, cellUv), sampleFrostedGlass(cellUv, cellP), u_frost);
  }

  // Per-dot soft shimmer (slow, unhurried winter twinkle)
  float own = hash(cell * 1.7 + 41.0);
  float pace = 0.14 + 0.42 * hash(cell * 2.3 + 7.0);
  light.rgb *= 0.88 + 0.20 * (0.5 + 0.5 * sin(u_time * pace + own * 6.2832));

  // Crisp far winter / cosmic stars (controlled by u_stars uniform)
  vec2 shelf = vec2(floor(u_seed * 100.0) + 17.0);
  float isStar = u_stars * step(0.9962, hash(cell + shelf)) * smoothstep(-0.35, 0.4, cellP.y);
  float waver = 0.5 + 0.5 * sin(u_time * (0.4 + 0.85 * hash(cell * 5.7 + shelf)) + 6.2832 * hash(cell * 3.1 + shelf));
  float stars = isStar * (0.45 + 0.55 * waver);

  vec3 color = light.rgb + vec3(0.94, 0.94, 0.92) * stars * 0.82;
  float energy = clamp(light.a + stars * 0.65, 0.0, 1.0);

  vec2 inCell = fract(gl_FragCoord.xy / spacing) - 0.5;
  float radius = mix(0.06, 0.38, clamp(energy * 1.15, 0.0, 1.0));
  float aa = 1.2 / spacing;
  float dotMask = 1.0 - smoothstep(radius - aa, radius + aa, length(inCell));
  gl_FragColor = vec4(mix(u_nightBg, color * u_dotGain, dotMask), 1.0);
}`

function compileShader(gl, type, source) {
  const shader = gl.createShader(type)
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader))
  return shader
}

function linkProgram(gl, vsSource, fsSource) {
  const program = gl.createProgram()
  gl.attachShader(program, compileShader(gl, gl.VERTEX_SHADER, vsSource))
  gl.attachShader(program, compileShader(gl, gl.FRAGMENT_SHADER, fsSource))
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program))
  return program
}

function createTarget(gl, width, height) {
  const tex = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, tex)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
  const fbo = gl.createFramebuffer()
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo)
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0)
  gl.bindFramebuffer(gl.FRAMEBUFFER, null)
  return { fbo, tex, width, height }
}

function deleteTarget(gl, target) {
  if (!target) return
  gl.deleteFramebuffer(target.fbo)
  gl.deleteTexture(target.tex)
}

function mixHash(n) {
  n = Math.imul(n ^ (n >>> 16), 0x85ebca6b)
  n = Math.imul(n ^ (n >>> 13), 0xc2b2ae35)
  return (n ^ (n >>> 16)) >>> 0
}

/**
 * Creates a multi-pass WebGL space renderer with shared dot-matrix and optical
 * frosted-glass post-processing.
 */
export function createSpaceRenderer({
  canvas,
  scenes,
  sceneFragment,
  nightBg = [0.0, 0.0, 0.0],
  dotGain = 0.55,
  initialSeed = 0.37,
  initialZoom = 1.0,
  initialPan = [0, 0],
  frostForScene = () => 0,
  starsForScene = () => 1,
  sceneForSong,
  zoomForSong,
  panForSong,
  onSceneChange,
}) {
  const gl = canvas?.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' })
  const still = window.matchMedia('(prefers-reduced-motion: reduce)')
  const params = new URLSearchParams(location.search)
  const asked = params.get('scene')
  let pinned = scenes.includes(asked) ? scenes.indexOf(asked) : undefined
  const heldAt = params.has('time') && Number.isFinite(Number(params.get('time'))) ? Number(params.get('time')) : undefined
  let frostOverride =
    params.has('frost') && Number.isFinite(Number(params.get('frost')))
      ? Math.max(0, Math.min(1, Number(params.get('frost'))))
      : undefined
  let zoomOverride =
    params.has('zoom') && Number.isFinite(Number(params.get('zoom')))
      ? Math.max(0.45, Math.min(4.0, Number(params.get('zoom'))))
      : undefined

  let scene = pinned ?? 0
  let seed = initialSeed
  let place = [0, 0]
  let zoom = zoomOverride ?? initialZoom
  let pan = [initialPan[0] ?? 0, initialPan[1] ?? 0]
  let dpr = 1
  let frame
  let last = 0
  const started = performance.now()

  let quadBuffer
  let sceneProg
  let blurProg
  let presentProg
  let sceneLoc
  let blurLoc
  let presentLoc
  let sceneTarget
  let blurA
  let blurB

  function bindQuad(prog) {
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer)
    const at = gl.getAttribLocation(prog, 'p')
    gl.enableVertexAttribArray(at)
    gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0)
  }

  function begin() {
    quadBuffer = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)

    sceneProg = linkProgram(gl, quadVertex, sceneFragment)
    blurProg = linkProgram(gl, quadVertex, blurFragment)
    presentProg = linkProgram(gl, quadVertex, presentFragment)

    sceneLoc = Object.fromEntries(
      ['resolution', 'time', 'dpr', 'scene', 'seed', 'place', 'frost', 'zoom', 'pan'].map((n) => [n, gl.getUniformLocation(sceneProg, `u_${n}`)]),
    )
    blurLoc = Object.fromEntries(['tex', 'texel', 'dir'].map((n) => [n, gl.getUniformLocation(blurProg, `u_${n}`)]))
    presentLoc = Object.fromEntries(
      ['sceneTex', 'blurTex', 'resolution', 'time', 'dpr', 'seed', 'frost', 'stars', 'dotGain', 'nightBg'].map((n) => [
        n,
        gl.getUniformLocation(presentProg, `u_${n}`),
      ]),
    )
  }

  function rebuildTargets() {
    deleteTarget(gl, sceneTarget)
    deleteTarget(gl, blurA)
    deleteTarget(gl, blurB)
    const w = Math.max(2, canvas.width)
    const h = Math.max(2, canvas.height)
    const bw = Math.max(2, Math.round(w * 0.38))
    const bh = Math.max(2, Math.round(h * 0.38))
    sceneTarget = createTarget(gl, w, h)
    blurA = createTarget(gl, bw, bh)
    blurB = createTarget(gl, bw, bh)
  }

  function fit() {
    const scale = Math.min(devicePixelRatio || 1, 1.5, Math.sqrt(2_000_000 / (innerWidth * innerHeight)))
    dpr = scale
    canvas.width = Math.round(innerWidth * scale)
    canvas.height = Math.round(innerHeight * scale)
    rebuildTargets()
    draw()
  }

  function activeFrost() {
    return frostOverride !== undefined ? frostOverride : frostForScene(scenes[scene] ?? scenes[0], scene)
  }

  function unbindTextures() {
    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, null)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, null)
  }

  function runBlur(srcTex, dstTarget, dx, dy) {
    unbindTextures()
    gl.bindFramebuffer(gl.FRAMEBUFFER, dstTarget.fbo)
    gl.viewport(0, 0, dstTarget.width, dstTarget.height)
    gl.useProgram(blurProg)
    bindQuad(blurProg)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, srcTex)
    gl.uniform1i(blurLoc.tex, 0)
    gl.uniform2f(blurLoc.texel, 1 / dstTarget.width, 1 / dstTarget.height)
    gl.uniform2f(blurLoc.dir, dx, dy)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
  }

  function draw(now = performance.now()) {
    if (!sceneProg || !sceneTarget) return
    const t = heldAt ?? (still.matches ? 0 : (now - started) / 1000)
    const frost = activeFrost()
    const stars = starsForScene(scenes[scene] ?? scenes[0], scene)

    // Pass 1: Render scene light field into FBO (unbind textures first to prevent WebGL feedback loops)
    unbindTextures()
    gl.bindFramebuffer(gl.FRAMEBUFFER, sceneTarget.fbo)
    gl.viewport(0, 0, sceneTarget.width, sceneTarget.height)
    gl.useProgram(sceneProg)
    bindQuad(sceneProg)
    gl.uniform2f(sceneLoc.resolution, sceneTarget.width, sceneTarget.height)
    gl.uniform1f(sceneLoc.time, t)
    gl.uniform1f(sceneLoc.dpr, dpr)
    gl.uniform1f(sceneLoc.scene, scene)
    gl.uniform1f(sceneLoc.seed, seed)
    gl.uniform2f(sceneLoc.place, place[0], place[1])
    if (sceneLoc.frost) gl.uniform1f(sceneLoc.frost, frost)
    if (sceneLoc.zoom) gl.uniform1f(sceneLoc.zoom, zoomOverride ?? zoom)
    if (sceneLoc.pan) gl.uniform2f(sceneLoc.pan, pan[0], pan[1])
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)

    // Pass 2: 2-iteration separable Gaussian bokeh blur when frosted glass is active
    if (frost > 0.001) {
      runBlur(sceneTarget.tex, blurA, 1.0, 0.0)
      runBlur(blurA.tex, blurB, 0.0, 1.0)
      runBlur(blurB.tex, blurA, 1.35, 0.0)
      runBlur(blurA.tex, blurB, 0.0, 1.35)
    }

    // Pass 3: Present to screen through the shared six-pixel dot matrix
    unbindTextures()
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.useProgram(presentProg)
    bindQuad(presentProg)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, sceneTarget.tex)
    gl.uniform1i(presentLoc.sceneTex, 0)
    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, frost > 0.001 ? blurB.tex : sceneTarget.tex)
    gl.uniform1i(presentLoc.blurTex, 1)
    gl.uniform2f(presentLoc.resolution, canvas.width, canvas.height)
    gl.uniform1f(presentLoc.time, t)
    gl.uniform1f(presentLoc.dpr, dpr)
    gl.uniform1f(presentLoc.seed, seed)
    gl.uniform1f(presentLoc.frost, frost)
    gl.uniform1f(presentLoc.stars, stars)
    gl.uniform1f(presentLoc.dotGain, dotGain)
    gl.uniform3f(presentLoc.nightBg, nightBg[0], nightBg[1], nightBg[2])
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    unbindTextures()
  }

  let paused = false

  function drift(now) {
    frame = requestAnimationFrame(drift)
    if (now - last < 50) return
    last = now
    draw(now)
  }

  function play() {
    cancelAnimationFrame(frame)
    if (gl && sceneProg && !paused && heldAt === undefined && !still.matches && !document.hidden) frame = requestAnimationFrame(drift)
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
      console.warn(`sky stays quiet: ${error.message}`)
    }
  }

  const notify = () => onSceneChange?.(scenes[scene] ?? scenes[0], scenes)

  return {
    scenes,
    current() {
      return scenes[scene] ?? scenes[0]
    },
    frost() {
      return activeFrost()
    },
    zoom() {
      return zoomOverride ?? zoom
    },
    pan() {
      return [pan[0], pan[1]]
    },
    paused() {
      return paused
    },
    setPaused(next) {
      const want = Boolean(next)
      if (want === paused) return
      paused = want
      if (paused) cancelAnimationFrame(frame)
      else {
        draw()
        play()
      }
    },
    setFrost(amount) {
      frostOverride = amount === undefined || amount === null ? undefined : Math.max(0, Math.min(1, Number(amount)))
      draw()
    },
    setZoom(amount, nextPan) {
      zoomOverride = amount === undefined || amount === null ? undefined : Math.max(0.45, Math.min(4.0, Number(amount)))
      if (Array.isArray(nextPan) && nextPan.length >= 2) pan = [Number(nextPan[0]) || 0, Number(nextPan[1]) || 0]
      draw()
    },
    setScene(name) {
      const idx = scenes.indexOf(name)
      if (idx < 0 || !sceneProg) return
      pinned = idx
      scene = idx
      draw()
      notify()
    },
    /**
     * Renders a fresh synchronous frame and center-crops it into a square 2D canvas
     * for per-Song lock-screen / Car Bluetooth album art (works even when screen-locked).
     */
    snapshot(size = 512) {
      if (!gl || !sceneProg || !sceneTarget || !canvas || gl.isContextLost?.()) return null
      if (!canvas.width || !canvas.height) return null
      try {
        draw()
        const out = document.createElement('canvas')
        out.width = size
        out.height = size
        const ctx = out.getContext('2d')
        if (!ctx) return null
        const side = Math.min(canvas.width, canvas.height)
        const sx = Math.floor((canvas.width - side) / 2)
        const sy = Math.floor((canvas.height - side) / 2)
        ctx.drawImage(canvas, sx, sy, side, side, 0, 0, size, size)
        return out
      } catch {
        return null
      }
    },
    tune(song, requestedScene) {
      if (!sceneProg) return
      const n = Number(BigInt(song) % 4294967291n) >>> 0
      const [a, b, c, d, e, f, g] = [
        mixHash(n + 1),
        mixHash(n + 0x9e3779b9),
        mixHash(n ^ 0x7f4a7c15),
        mixHash(n * 31 + 7),
        mixHash(n * 37 + 13),
        mixHash(n * 53 + 29),
        mixHash(n * 71 + 47),
      ]
      seed = (a % 100000) / 100000
      place = [((b % 100000) / 100000 - 0.5) * 60, ((c % 100000) / 100000 - 0.5) * 60]
      if (pinned === undefined) {
        const requestedIdx = typeof requestedScene === 'string' ? scenes.indexOf(requestedScene) : -1
        if (requestedIdx >= 0) {
          scene = requestedIdx
        } else {
          const picked = sceneForSong ? sceneForSong(song, scenes) : d % scenes.length
          scene = ((picked % scenes.length) + scenes.length) % scenes.length
        }
      }
      const sceneName = scenes[scene] ?? scenes[0]
      const uz = (e % 100000) / 100000
      const ux = (f % 100000) / 100000
      const uy = (g % 100000) / 100000
      zoom = zoomForSong ? zoomForSong(song, uz, sceneName) : initialZoom
      const effZoom = zoomOverride ?? zoom
      pan = panForSong ? panForSong(song, ux, uy, effZoom, sceneName) : [0, 0]
      draw()
      notify()
    },
  }
}
