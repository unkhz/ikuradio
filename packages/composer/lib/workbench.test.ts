import { createRequire } from 'node:module'
import { describe, expect, it } from 'bun:test'
import { composer } from './serve.js'

const require = createRequire(import.meta.url)
const settingsIO = require('../public/settings-io.js') as {
  serializeCompositionSettings: (state: any) => any
  formatCompositionSettings: (state: any) => string
  compositionFilename: (settings: any) => string
  parseCompositionSettings: (input: any, bootData?: any) => { settings?: any; warnings?: string[]; error?: string }
}

const answer = composer()
const get = (path: string) => answer(new Request(`http://composer.test${path}`))
const post = async (path: string, body: unknown) =>
  (await (await answer(new Request(`http://composer.test${path}`, { method: 'POST', body: JSON.stringify(body) }))).json()) as any

describe('unified Edit Song Workbench (/edit/)', () => {
  it('serves the unified Edit HTML, redirects /edit to /edit/, and answers /edit.json bootstrap data', async () => {
    const redir = await get('/edit')
    expect(redir.status).toBe(302)
    expect(redir.headers.get('location')).toContain('/edit/')

    const html = await get('/edit/')
    expect(html.status).toBe(200)
    const htmlText = await html.text()
    expect(htmlText).toContain('Song Workbench')
    expect(htmlText).toContain('/settings-io.js')
    expect(htmlText).toContain('/audio.js')
    expect(htmlText).toContain('/edit.js')

    expect((await get('/settings-io.js')).status).toBe(200)
    expect((await get('/audio.js')).status).toBe(200)
    expect((await get('/edit.js')).status).toBe(200)

    const boot = (await (await get('/edit.json')).json()) as any
    expect(boot.arrangements.length).toBeGreaterThanOrEqual(8)
    expect(boot.modes).toHaveLength(19)
    expect(boot.scaleFamilies).toHaveLength(5)
    expect(boot.patterns).toHaveLength(12)
    expect(boot.motifs).toHaveLength(8)
    expect(boot.musicianisms).toHaveLength(6)
    expect(boot.presets.length).toBeGreaterThanOrEqual(10)
    expect(boot.presets.some((p: any) => p.id === 'song-arc-blues')).toBe(true)
    expect(boot.presets.some((p: any) => p.id === 'hybrid-ambient-drop')).toBe(true)
    expect(boot.tidesCount).toBeGreaterThanOrEqual(16)
    expect(boot.perspectives.length).toBeGreaterThan(0)
  })

  it('composes an entire Song across 1st cycle or all cycles of the-song, sharing material across repeated section names', async () => {
    const firstCycle = await post('/bench/compose?tempo=78', {
      arrangement: 'the-song',
      cycle: 'first',
      tempo: 78,
      seed: 1,
      song: { mode: 'blues', pattern: 'blues-8', motif: 'aab', chordPace: 0.25, voicing: 0.45, departure: 0.1, grounding: 0.9, repeat: 0.85, swing: 0.75, bend: 0.9 },
    })
    expect(firstCycle.arrangement.id).toBe('the-song')
    expect(firstCycle.arrangement.hasTurns).toBe(true)
    expect(firstCycle.sections).toHaveLength(10)
    expect(firstCycle.totalSeconds).toBeGreaterThan(40)
    expect(firstCycle.summary.totalChords).toBeGreaterThan(20)

    // Every section has guide chords, choir voices, and pure-sine guide voices
    for (const sec of firstCycle.sections) {
      expect(sec.guide.chords.length).toBeGreaterThan(0)
      expect(sec.choir.voices.length).toBeGreaterThanOrEqual(1)
      expect(sec.choir.guideVoices.lower.length).toBeGreaterThan(0)
      expect(sec.choir.guideVoices.upper.length).toBeGreaterThan(0)
    }

    // Repeated section name (2nd and 6th index in the-song) shares identical chords & lead notes
    const repeatedName = firstCycle.sections[2].name
    const secondHearing = firstCycle.sections.find((s: any, idx: number) => idx > 2 && s.name === repeatedName)
    expect(secondHearing).toBeDefined()
    expect(secondHearing.choir.voices[0].notes).toEqual(firstCycle.sections[2].choir.voices[0].notes)

    // Full song renders both cycles (20 sections)
    const fullSong = await post('/bench/compose?tempo=78', {
      arrangement: 'the-song',
      cycle: 'all',
      tempo: 78,
      seed: 1,
      song: { mode: 'blues', pattern: 'blues-8', motif: 'aab', chordPace: 0.25, voicing: 0.45, departure: 0.1 },
    })
    expect(fullSong.sections).toHaveLength(20)
    expect(fullSong.totalSeconds).toBeGreaterThan(firstCycle.totalSeconds * 1.8)
  })

  it('honors per-section tempos, free-time sections, silent pauses, spoken guide beds, and solo/duet/choir ensemble sizes', async () => {
    const turns = await post('/bench/compose?tempo=72', {
      arrangement: 'tempo-turns',
      tempo: 72,
      seed: 1,
      song: { mode: 'dorian', pattern: 'shuttle', motif: 'riff', chordPace: 0.3 },
    })
    expect(turns.sections).toHaveLength(7)
    expect(turns.sections[3].freeTime).toBe(true)
    expect(turns.sections[4].tempo).toBe(96)

    const ascent = await post('/bench/compose?tempo=92', {
      arrangement: 'the-ascent',
      tempo: 92,
      seed: 1,
      song: { mode: 'dorian', pattern: 'drone', motif: 'free', chordPace: 0.1 },
    })
    const spoken = ascent.sections.find((s: any) => s.words === 'spoken')
    const silent = ascent.sections.find((s: any) => s.words === 'silent')
    const solo = ascent.sections.find((s: any) => s.singers === 'solo')
    const duet = ascent.sections.find((s: any) => s.singers === 'duet')
    const fullChoir = ascent.sections.find((s: any) => s.words === 'written' && s.singers === 'choir')

    expect(spoken).toBeDefined()
    expect(spoken.singers).toBe('none')
    expect(spoken.choir.voices).toHaveLength(0)
    expect(spoken.choir.guideVoices.lower.length).toBeGreaterThan(0)

    expect(silent).toBeDefined()
    expect(silent.guide).toBeNull()
    expect(silent.choir).toBeNull()
    expect(silent.seconds).toBeCloseTo(3.5, 1)

    expect(solo.choir.voices).toHaveLength(1)
    expect(duet.choir.voices).toHaveLength(2)
    expect(fullChoir.choir.voices).toHaveLength(3)
  })

  it('applies explicit per-section overrides cleanly without affecting other sections', async () => {
    const base = await post('/bench/compose?tempo=104', {
      arrangement: 'the-ascent',
      tempo: 104,
      seed: 1,
      song: { mode: 'dorian', pattern: 'drone', motif: 'free', chordPace: 0.1, bounce: 0.1, push: 0.1 },
    })
    const target = base.sections.find((s: any) => s.ending === 'full')!
    const hybrid = await post('/bench/compose?tempo=104', {
      arrangement: 'the-ascent',
      tempo: 104,
      seed: 1,
      song: { mode: 'dorian', pattern: 'drone', motif: 'free', chordPace: 0.1, bounce: 0.1, push: 0.1 },
      overrides: {
        [target.name]: { mode: 'phrygian-dominant', pattern: 'shuttle', motif: 'riff', chordPace: 0.55, bounce: 0.85, push: 0.7, singers: 'choir' },
      },
    })
    const patched = hybrid.sections[target.index]
    const untouched = hybrid.sections[2]

    expect(patched.effective.mode).toBe('phrygian-dominant')
    expect(patched.effective.pattern).toBe('shuttle')
    expect(patched.effective.bounce).toBe(0.85)
    expect(patched.userOverrides).toContain('pattern')
    expect(untouched.effective.mode).toBe('dorian')
    expect(untouched.effective.pattern).toBe('drone')
    expect(untouched.userOverrides).toHaveLength(0)
  })

  it('evaluates real Tides at Song #N and active Perspectives into Song Workbench parameters via /bench/shaping', async () => {
    const s1 = await post('/bench/shaping', { songNumber: 1, perspectives: [] })
    const s15 = await post('/bench/shaping', { songNumber: 15, perspectives: ['progression-chorus-homecoming'] })

    expect(s1.readings.length).toBeGreaterThanOrEqual(16)
    expect(s1.song.chordPace).toBeGreaterThanOrEqual(0)
    expect(s1.song.chordPace).toBeLessThanOrEqual(1)
    expect(['band', 'imaginarium', 'concrete', 'direct', 'soloist', 'chamber']).toContain(s1.song.musicianism)
    expect(s15.perspectives).toHaveLength(1)
    expect(s15.perspectives[0].slug).toBe('progression-chorus-homecoming')
    expect(typeof s15.song.pattern).toBe('string')
    expect(typeof s15.song.motif).toBe('string')
  })

  it('produces genuinely melodic, non-monotone lead lines across cyclic blues, shuttle, pop, and jazz presets', async () => {
    const boot = (await (await get('/edit.json')).json()) as any
    for (const id of ['song-arc-blues', 'childrens-shuttle', 'modern-pop-4', 'jazz-cycle']) {
      const preset = boot.presets.find((p: any) => p.id === id)
      expect(preset).toBeDefined()
      const song = await post(`/bench/compose?tempo=${preset.tempo}`, {
        arrangement: preset.arrangement ?? 'the-song',
        cycle: 'first',
        tempo: preset.tempo,
        seed: 1,
        song: preset,
      })
      const firstWritten = song.sections.find((s: any) => s.words === 'written')
      const pitches = firstWritten.choir.voices[0].notes.filter(([m]: [number, number]) => m > 0).map(([m]: [number, number]) => m)
      expect(new Set(pitches).size).toBeGreaterThanOrEqual(4)
      let maxRun = 1
      let run = 1
      for (let i = 1; i < pitches.length; i++) {
        run = pitches[i] === pitches[i - 1] ? run + 1 : 1
        maxRun = Math.max(maxRun, run)
      }
      expect(maxRun).toBeLessThanOrEqual(6)
    }
  })

  it('exports, formats, and re-imports composition settings cleanly and feeds directly into /bench/compose', async () => {
    const boot = (await (await get('/edit.json')).json()) as any
    const rawState = {
      arrangement: 'the-ascent',
      cycle: 'all',
      tempo: 104,
      seed: 7,
      selectedIndex: 3,
      scope: 'section',
      song: {
        mode: 'dorian',
        pattern: 'drone',
        motif: 'free',
        chordPace: 0.1,
        departure: 0.05,
        voicing: 0.1,
        grounding: 0.85,
        repeat: 0.25,
        leap: 0.2,
        bounce: 0.1,
        swing: 0,
        push: 0.1,
        lift: 0.2,
        tension: 0.15,
        bend: 0.1,
        wordiness: 0.35,
        ceiling: 3,
      },
      overrides: {
        climax: { pattern: 'shuttle', motif: 'riff', bounce: 0.85, push: 0.7, singers: 'choir', tempo: 120 },
        emptyBucket: {},
      },
    }

    const exported = settingsIO.serializeCompositionSettings(rawState)
    expect(exported.format).toBe('ikuradio-composition')
    expect(exported.version).toBe(1)
    expect(exported.arrangement).toBe('the-ascent')
    expect(exported.cycle).toBe('all')
    expect(exported.tempo).toBe(104)
    expect(exported.seed).toBe(7)
    expect(exported.selectedIndex).toBeUndefined()
    expect(exported.overrides.climax).toEqual({ pattern: 'shuttle', motif: 'riff', bounce: 0.85, push: 0.7, singers: 'choir', tempo: 120 })
    expect(exported.overrides.emptyBucket).toBeUndefined()

    expect(settingsIO.compositionFilename(exported)).toBe('composition-the-ascent-dorian-104bpm.json')

    const text = settingsIO.formatCompositionSettings(rawState)
    const parsed = settingsIO.parseCompositionSettings(text, boot)
    expect(parsed.error).toBeUndefined()
    expect(parsed.warnings).toEqual([])
    expect(parsed.settings.arrangement).toBe('the-ascent')
    expect(parsed.settings.song).toEqual(exported.song)
    expect(parsed.settings.overrides).toEqual(exported.overrides)

    // Exported payload composes directly via POST /bench/compose
    const composed = await post(`/bench/compose?tempo=${exported.tempo}`, exported)
    expect(composed.refusal).toBeUndefined()
    expect(composed.arrangement.id).toBe('the-ascent')
    expect(composed.sections.length).toBeGreaterThan(0)

    // Validation & legacy alias support
    const legacy = settingsIO.parseCompositionSettings(
      JSON.stringify({ arrangement: 'no-such-arrangement', tempo: 999, mode: 'blues', color: 0.6, blue: 0.8, ceiling: 10 }),
      boot,
    )
    expect(legacy.error).toBeUndefined()
    expect(legacy.warnings?.length).toBe(1)
    expect(legacy.settings.arrangement).toBeUndefined()
    expect(legacy.settings.tempo).toBe(300)
    expect(legacy.settings.song.voicing).toBe(0.6)
    expect(legacy.settings.song.bend).toBe(0.8)
    expect(legacy.settings.song.ceiling).toBe(6)

    expect(settingsIO.parseCompositionSettings('{not json', boot).error).toContain('Invalid JSON')
    expect(settingsIO.parseCompositionSettings('{}', boot).error).toContain('No recognizable')
  })

  it('edits an Arrangement instance part-by-part and track-by-track, validates via /bench/compose and /format, and round-trips arrangementDraft', async () => {
    // @ts-expect-error — plain browser/Node UMD script in packages/composer/public/arc-editor.js
    const arc = (await import('../public/arc-editor.js')) as any
    const boot = (await (await get('/edit.json')).json()) as any
    expect(Array.isArray(boot.tracks)).toBe(true)
    expect(Array.isArray(boot.partParamSpecs)).toBe(true)

    const songMeta = boot.arrangements.find((a: any) => a.id === 'the-song')
    expect(songMeta.declaration).toBeDefined()
    const draft = arc.cloneArrangement(songMeta.declaration)

    // Sculpt part-by-part story arc: hymn verse-1 (drone, bounce 0.08) → fanfare chorus hearing 2 (pop-4, abab, bounce 0.88, lift 0.9)
    arc.setInstanceParam(draft, 0, 'bounce', 0.08)
    arc.setInstanceParam(draft, 0, 'pattern', 'drone')
    arc.setInstanceParam(draft, 2, 'bounce', 0.65)
    arc.setInstanceParam(draft, 2, 'pattern', 'pop-4')
    arc.setInstanceParam(draft, 6, 'bounce', 0.88)
    arc.setInstanceParam(draft, 6, 'pattern', 'pop-4')
    arc.setInstanceParam(draft, 6, 'motif', 'abab')
    arc.setInstanceParam(draft, 6, 'lift', 0.9)

    // Add a drums track block on chorus hearing 2 and sculpt its parameters
    arc.addRegionBlock(draft, 'drums', 6)
    const drumIdx = draft.blocks.findIndex((b: any) => b.track === 'drums')
    expect(drumIdx).toBeGreaterThanOrEqual(0)
    arc.setBlockParam(draft, drumIdx, 'intensity', 0.4)
    arc.setBlockParam(draft, drumIdx, 'build', 0.92)
    arc.setBlockParam(draft, drumIdx, 'style', 'trance')

    // Distinct keys were automatically split for chorus hearing 2
    const chorusVoices = draft.blocks.filter((b: any) => b.track === 'voice' && b.from.region === 'chorus')
    expect(chorusVoices[0].key).toBe('voice:chorus')
    expect(chorusVoices[1].key).toBe('voice:chorus:h2')

    // Validated & formatted cleanly by /format
    const fmt = await post('/format', draft)
    expect(fmt.refusal).toBeUndefined()
    expect(fmt.text).toContain('"pattern": "drone"')
    expect(fmt.text).toContain('"track": "drums"')

    // Composed cleanly via /bench/compose with draft
    const composed = await post('/bench/compose?tempo=104', {
      arrangement: 'the-song',
      draft,
      tempo: 104,
      seed: 1,
      song: { mode: 'ionian', pattern: 'free', motif: 'free', chordPace: 0.5, bounce: 0.3, lift: 0.2 },
    })
    expect(composed.refusal).toBeUndefined()
    expect(composed.sections[0].effective.bounce).toBe(0.08)
    expect(composed.sections[0].effective.pattern).toBe('drone')
    expect(composed.sections[6].effective.bounce).toBe(0.88)
    expect(composed.sections[6].effective.pattern).toBe('pop-4')
    expect(composed.sections[6].effective.motif).toBe('abab')
    expect(composed.sections[6].effective.lift).toBe(0.9)
    expect(composed.blockSpans.some((b: any) => b.track === 'drums' && b.startIndex === 6)).toBe(true)

    // Invalid draft is refused cleanly with a refusal message
    const badDraft = arc.cloneArrangement(draft)
    badDraft.instances[0].parameters = { bounce: 99 }
    const badRes = await post('/bench/compose?tempo=104', { draft: badDraft, song: { mode: 'ionian' } })
    expect(badRes.refusal).toBeDefined()

    // Composition settings export/import round-trips arrangementDraft
    const exported = settingsIO.serializeCompositionSettings({
      arrangement: 'the-song',
      tempo: 104,
      seed: 1,
      autoArc: true,
      draft,
      draftDirty: true,
      song: { mode: 'ionian', pattern: 'free', motif: 'free' },
      overrides: {},
    })
    expect(exported.arrangementDraft).toBeDefined()
    expect(exported.autoArc).toBe(true)
    const parsed = settingsIO.parseCompositionSettings(JSON.stringify(exported), boot)
    expect(parsed.error).toBeUndefined()
    expect(parsed.settings.arrangementDraft.tracks).toContain('drums')
    expect(parsed.settings.autoArc).toBe(true)
  })

  it('previews Studio autoArc story-arc contrast on unpinned the-song when autoArc is enabled', async () => {
    const res = await post('/bench/compose?tempo=104', {
      arrangement: 'the-song',
      autoArc: true,
      tempo: 104,
      seed: 42,
      song: { mode: 'ionian', pattern: 'free', motif: 'free', bounce: 0.35, leap: 0.35, ceiling: 3 },
    })
    expect(res.refusal).toBeUndefined()
    expect(res.autoArc).toBe(true)
    const v1 = res.sections[0]
    const c1 = res.sections[2]
    const v2 = res.sections[4]
    const c2 = res.sections[6]
    expect(v2.effective.bounce).toBeGreaterThan(v1.effective.bounce)
    expect(c2.effective.bounce).toBeGreaterThan(c1.effective.bounce)
    expect(c1.effective.bounce - v2.effective.bounce).toBeGreaterThan((v2.effective.bounce - v1.effective.bounce) * 2)
  })
})
