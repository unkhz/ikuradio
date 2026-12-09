// Pure composition settings export / import helpers for the unified Composer Song Workbench.
// Produces a clean JSON snapshot compatible with POST /bench/compose and round-trips cleanly.

((root) => {
  const SLIDER_KEYS = [
    'chordPace',
    'departure',
    'voicing',
    'grounding',
    'repeat',
    'leap',
    'bounce',
    'swing',
    'push',
    'lift',
    'tension',
    'bend',
    'wordiness',
  ]
  const ENDINGS = new Set(['half', 'full'])
  const SINGERS = new Set(['solo', 'duet', 'choir', 'none'])

  const round3 = (n) => Math.round(n * 1000) / 1000
  const clamp = (value, fallback, min, max) => {
    const n = Number(value)
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback
  }

  function cleanOverrideEntry(raw, valid) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
    const out = {}
    if (typeof raw.mode === 'string' && (!valid.modes || valid.modes.has(raw.mode))) out.mode = raw.mode
    if (typeof raw.pattern === 'string' && (!valid.patterns || valid.patterns.has(raw.pattern))) out.pattern = raw.pattern
    if (typeof raw.motif === 'string' && (!valid.motifs || valid.motifs.has(raw.motif))) out.motif = raw.motif
    if (typeof raw.ending === 'string' && ENDINGS.has(raw.ending)) out.ending = raw.ending
    if (typeof raw.singers === 'string' && SINGERS.has(raw.singers)) out.singers = raw.singers
    if (raw.tempo !== undefined && raw.tempo !== '' && Number.isFinite(Number(raw.tempo))) {
      out.tempo = Math.round(clamp(raw.tempo, 78, 20, 300))
    }
    for (const key of SLIDER_KEYS) {
      if (raw[key] !== undefined && Number.isFinite(Number(raw[key]))) {
        out[key] = round3(clamp(raw[key], 0, 0, 1))
      }
    }
    if (out.voicing === undefined && raw.color !== undefined && Number.isFinite(Number(raw.color))) {
      out.voicing = round3(clamp(raw.color, 0, 0, 1))
    }
    if (out.bend === undefined && raw.blue !== undefined && Number.isFinite(Number(raw.blue))) {
      out.bend = round3(clamp(raw.blue, 0, 0, 1))
    }
    if (raw.ceiling !== undefined && Number.isFinite(Number(raw.ceiling))) {
      out.ceiling = Math.round(clamp(raw.ceiling, 2, 0, 6))
    }
    return Object.keys(out).length ? out : null
  }

  /** Serializes current Song Workbench state into a portable composition settings object. */
  function serializeCompositionSettings(state) {
    const srcSong = state?.song ?? {}
    const song = {
      mode: String(srcSong.mode ?? 'blues'),
      pattern: String(srcSong.pattern ?? 'free'),
      motif: String(srcSong.motif ?? 'free'),
      musicianism: String(srcSong.musicianism ?? 'band'),
    }
    for (const key of SLIDER_KEYS) {
      const fallback = key === 'chordPace' ? 0.95 : key === 'wordiness' ? 0.5 : 0
      song[key] = round3(clamp(srcSong[key], fallback, 0, 1))
    }
    song.ceiling = Math.round(clamp(srcSong.ceiling, 2, 0, 6))

    const overrides = {}
    const rawOverrides = state?.overrides && typeof state.overrides === 'object' ? state.overrides : {}
    for (const [target, raw] of Object.entries(rawOverrides)) {
      if (!target) continue
      const cleaned = cleanOverrideEntry(raw, {})
      if (cleaned) overrides[target] = cleaned
    }

    const result = {
      format: 'ikuradio-composition',
      version: 1,
      arrangement: String(state?.arrangement ?? ''),
      cycle: state?.cycle === 'all' ? 'all' : 'first',
      tempo: Math.round(clamp(state?.tempo, 78, 20, 300)),
      seed: Math.floor(clamp(state?.seed, 1, 0, 10000)),
      ...(state?.autoArc ? { autoArc: true } : {}),
      song,
      overrides,
    }
    if (state?.draftDirty && state?.draft && typeof state.draft === 'object') {
      result.arrangementDraft = JSON.parse(JSON.stringify(state.draft))
    }
    return result
  }

  /** Formats composition settings as pretty-printed JSON with a trailing newline. */
  function formatCompositionSettings(state) {
    return `${JSON.stringify(serializeCompositionSettings(state), null, 2)}\n`
  }

  /** Builds a clean download filename like `composition-the-song-blues-78bpm.json`. */
  function compositionFilename(settings) {
    const slug = (v, fallback) =>
      String(v || fallback)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || fallback
    const arr = slug(settings?.arrangement, 'song')
    const mode = slug(settings?.song?.mode ?? settings?.mode, 'mode')
    const tempo = Math.round(clamp(settings?.tempo, 78, 20, 300))
    return `composition-${arr}-${mode}-${tempo}bpm.json`
  }

  /**
   * Parses and normalizes an exported composition JSON string or object against Composer bootData.
   * Accepts both the structured `{ arrangement, cycle, tempo, seed, song, overrides }` format
   * and flat preset-like objects where song params live at top level.
   */
  function parseCompositionSettings(input, bootData = {}) {
    let raw = input
    if (typeof input === 'string') {
      try {
        raw = JSON.parse(input)
      } catch (err) {
        return { error: `Invalid JSON: ${err?.message ?? err}` }
      }
    }
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { error: 'Composition settings must be a JSON object.' }
    }

    const warnings = []
    const validArrangements = Array.isArray(bootData.arrangements) ? new Set(bootData.arrangements.map((a) => a.id)) : null
    const validModes = Array.isArray(bootData.modes) ? new Set(bootData.modes) : null
    const validPatterns = Array.isArray(bootData.patterns) ? new Set(bootData.patterns) : null
    const validMotifs = Array.isArray(bootData.motifs) ? new Set(bootData.motifs) : null
    const validMusicianisms = Array.isArray(bootData.musicianisms) ? new Set(bootData.musicianisms) : null
    const defaults = bootData.defaults ?? {}

    const srcSong = raw.song && typeof raw.song === 'object' && !Array.isArray(raw.song) ? raw.song : raw
    const hasRecognizedField =
      'arrangement' in raw ||
      'tempo' in raw ||
      'song' in raw ||
      'overrides' in raw ||
      'mode' in srcSong ||
      'pattern' in srcSong ||
      'motif' in srcSong ||
      'musicianism' in srcSong ||
      SLIDER_KEYS.some((k) => k in srcSong)

    if (!hasRecognizedField) {
      return { error: 'No recognizable composition settings found in JSON.' }
    }

    let arrangement = typeof raw.arrangement === 'string' ? raw.arrangement : ''
    if (arrangement && validArrangements && !validArrangements.has(arrangement)) {
      warnings.push(`Unknown arrangement "${arrangement}" ignored`)
      arrangement = ''
    }

    const cycle = raw.cycle === 'all' ? 'all' : raw.cycle === 'first' ? 'first' : undefined
    const tempo = raw.tempo !== undefined && Number.isFinite(Number(raw.tempo)) ? Math.round(clamp(raw.tempo, 78, 20, 300)) : undefined
    const seed = raw.seed !== undefined && Number.isFinite(Number(raw.seed)) ? Math.floor(clamp(raw.seed, 1, 0, 10000)) : undefined

    const song = {}
    if (typeof srcSong.mode === 'string') {
      if (!validModes || validModes.has(srcSong.mode)) song.mode = srcSong.mode
      else warnings.push(`Unknown mode "${srcSong.mode}" ignored`)
    } else if (defaults.mode) {
      song.mode = defaults.mode
    }

    if (typeof srcSong.pattern === 'string') {
      if (!validPatterns || validPatterns.has(srcSong.pattern)) song.pattern = srcSong.pattern
      else warnings.push(`Unknown pattern "${srcSong.pattern}" ignored`)
    } else if (defaults.pattern) {
      song.pattern = defaults.pattern
    }

    if (typeof srcSong.motif === 'string') {
      if (!validMotifs || validMotifs.has(srcSong.motif)) song.motif = srcSong.motif
      else warnings.push(`Unknown motif "${srcSong.motif}" ignored`)
    } else if (defaults.motif) {
      song.motif = defaults.motif
    }

    if (typeof srcSong.musicianism === 'string') {
      if (!validMusicianisms || validMusicianisms.has(srcSong.musicianism)) song.musicianism = srcSong.musicianism
      else warnings.push(`Unknown musicianism "${srcSong.musicianism}" ignored`)
    } else if (defaults.musicianism) {
      song.musicianism = defaults.musicianism
    }

    for (const key of SLIDER_KEYS) {
      const candidate =
        srcSong[key] !== undefined
          ? srcSong[key]
          : key === 'voicing' && srcSong.color !== undefined
            ? srcSong.color
            : key === 'bend' && srcSong.blue !== undefined
              ? srcSong.blue
              : undefined
      if (candidate !== undefined && Number.isFinite(Number(candidate))) {
        song[key] = round3(clamp(candidate, defaults[key] ?? 0, 0, 1))
      }
    }
    if (srcSong.ceiling !== undefined && Number.isFinite(Number(srcSong.ceiling))) {
      song.ceiling = Math.round(clamp(srcSong.ceiling, defaults.ceiling ?? 2, 0, 6))
    }

    const overrides = {}
    if (raw.overrides && typeof raw.overrides === 'object' && !Array.isArray(raw.overrides)) {
      const valid = { modes: validModes, patterns: validPatterns, motifs: validMotifs }
      for (const [target, entry] of Object.entries(raw.overrides)) {
        if (!target) continue
        const cleaned = cleanOverrideEntry(entry, valid)
        if (cleaned) overrides[target] = cleaned
      }
    }

    const arrangementDraft =
      raw.arrangementDraft && typeof raw.arrangementDraft === 'object' && !Array.isArray(raw.arrangementDraft)
        ? JSON.parse(JSON.stringify(raw.arrangementDraft))
        : undefined
    const autoArc = typeof raw.autoArc === 'boolean' ? raw.autoArc : undefined

    return {
      settings: {
        ...(arrangement ? { arrangement } : {}),
        ...(cycle ? { cycle } : {}),
        ...(tempo !== undefined ? { tempo } : {}),
        ...(seed !== undefined ? { seed } : {}),
        ...(autoArc !== undefined ? { autoArc } : {}),
        ...(arrangementDraft ? { arrangementDraft } : {}),
        song,
        overrides,
      },
      warnings,
    }
  }

  const api = {
    serializeCompositionSettings,
    formatCompositionSettings,
    compositionFilename,
    parseCompositionSettings,
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = api
  if (root) root.compositionSettingsIO = api
})(typeof globalThis !== 'undefined' ? globalThis : this)
