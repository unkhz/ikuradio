import { describe, expect, it } from 'bun:test'
import {
  buildCogTrain,
  classifyRecordingKind,
  cogAnglesAt,
  computeStemGain,
  counterWheelsOf,
  extractScoreEvents,
  extractTimelineParts,
  hitTestZone,
  midiToNoteName,
  sampleBeltPoint,
  stepRollingDigit,
} from './public/radio-view.js'

describe('2D dot-matrix radio view kinematics & rolling counter (radio-view.js)', () => {
  it('meshes Gear A and Gear B at exact pitch-circle contact with inverse tooth ratio and phase offset', () => {
    const train = buildCogTrain({ module: 7.2, teethA: 20, teethB: 12, teethC: 16, originX: 500, originY: 200, beltSpan: 300 })

    // Center-to-center distance between A and B equals R_A + R_B exactly
    expect(train.b.x - train.a.x).toBeCloseTo(train.a.r + train.b.r, 9)
    expect(train.b.y).toBe(train.a.y)

    // At thetaA = 0, Gear A has a tooth at contact angle 0 and Gear B has a valley centered at contact angle PI
    const at0 = cogAnglesAt(train, 0)
    const stepB = (Math.PI * 2) / train.b.teeth
    const distFromToothB = (((Math.PI - at0.thetaB) % stepB) + stepB) % stepB
    expect(distFromToothB).toBeCloseTo(stepB / 2, 9)

    // Advancing A by 1 full turn advances B by -teethA/teethB turns and C in B's exact direction at rB/rC
    const atTurn = cogAnglesAt(train, Math.PI * 2)
    expect(atTurn.thetaB - at0.thetaB).toBeCloseTo(-Math.PI * 2 * (20 / 12), 9)
    expect(atTurn.thetaC - at0.thetaC).toBeCloseTo((atTurn.thetaB - at0.thetaB) * (train.b.r / train.c.r), 9)

    // Tangential linear speed at Gear B pitch circle equals Gear C pitch circle equals belt linear travel
    const vB = (atTurn.thetaB - at0.thetaB) * train.b.r
    const vC = (atTurn.thetaC - at0.thetaC) * train.c.r
    expect(vB).toBeCloseTo(vC, 9)
    expect(atTurn.beltTravel).toBeCloseTo(vB, 9)
  })

  it('samples closed belt perimeter continuously around both pulley arcs and tangents', () => {
    const train = buildCogTrain({ module: 4, teethA: 20, teethB: 12, teethC: 16, originX: 200, originY: 100, beltSpan: 200 })
    const start = sampleBeltPoint(train, 0)
    const wrap = sampleBeltPoint(train, train.belt.perimeter)
    expect(start.x).toBeCloseTo(wrap.x, 6)
    expect(start.y).toBeCloseTo(wrap.y, 6)
    expect(train.belt.perimeter).toBeGreaterThan(400)
  })

  it('formats nonillion counter wheels with leading darkened zeros and rolls digits smoothly', () => {
    const wheels = counterWheelsOf('7960', 22)
    expect(wheels).toHaveLength(22)
    expect(wheels.slice(0, 18).every((w) => w.digit === 0 && !w.lit)).toBe(true)
    expect(wheels.slice(18).map((w) => [w.digit, w.lit])).toEqual([
      [7, true],
      [9, true],
      [6, true],
      [0, true],
    ])

    // Smoothly rolls from 9 toward 0 across the wrap boundary
    const mid = stepRollingDigit(9.0, 0, 0.05, 8)
    expect(mid).toBeGreaterThan(9.0)
    expect(mid).toBeLessThan(10.0)
    // Snaps cleanly when within tolerance
    expect(stepRollingDigit(3.998, 4, 0.05, 8)).toBe(4)
  })
})

describe('interactive living radio view data & stem mixer helpers (radio-view.js)', () => {
  it('formats MIDI note numbers into musical pitch names', () => {
    expect(midiToNoteName(60)).toBe('C4')
    expect(midiToNoteName(69)).toBe('A4')
    expect(midiToNoteName(57)).toBe('A3')
    expect(midiToNoteName(61)).toBe('C#4')
    expect(midiToNoteName(70)).toBe('Bb4')
    expect(midiToNoteName(0)).toBe('—')
    expect(midiToNoteName(Number.NaN)).toBe('—')
  })

  it('computes live mute and solo gains across tracks and individual choir singers', () => {
    // Default unmuted / unsoloed
    expect(computeStemGain('bed', null, {})).toBe(1)
    expect(computeStemGain('voice', 'voice:0', {})).toBe(1)

    // Track mute silences track & its singers, leaves siblings untouched
    expect(computeStemGain('drums', null, { muted: ['drums'] })).toBe(0)
    expect(computeStemGain('bed', null, { muted: ['drums'] })).toBe(1)
    expect(computeStemGain('voice', 'voice:1', { muted: ['voice'] })).toBe(0)

    // Individual singer mute silences only that singer
    expect(computeStemGain('voice', 'voice:1', { muted: ['voice:1'] })).toBe(0)
    expect(computeStemGain('voice', 'voice:0', { muted: ['voice:1'] })).toBe(1)

    // Track solo silences non-soloed tracks; individual singer mute still applies inside soloed voice bus
    expect(computeStemGain('drums', null, { soloed: ['drums'] })).toBe(1)
    expect(computeStemGain('bed', null, { soloed: ['drums'] })).toBe(0)
    expect(computeStemGain('voice', 'voice:0', { soloed: ['voice'], muted: ['voice:1'] })).toBe(1)
    expect(computeStemGain('voice', 'voice:1', { soloed: ['voice'], muted: ['voice:1'] })).toBe(0)

    // Individual singer solo overrides everything else, including voice bus mute
    expect(computeStemGain('voice', 'voice:2', { soloed: ['voice:2'], muted: ['voice'] })).toBe(1)
    expect(computeStemGain('voice', 'voice:0', { soloed: ['voice:2'] })).toBe(0)
    expect(computeStemGain('bed', null, { soloed: ['voice:2'] })).toBe(0)

    // DJ stays unaffected by music/voice solos unless explicitly muted
    expect(computeStemGain('dj', null, { soloed: ['drums'] })).toBe(1)
    expect(computeStemGain('dj', null, { muted: ['dj'] })).toBe(0)
  })

  it('extracts proportional arrangement timeline parts and score events from a Session', () => {
    const session = {
      song: '10042',
      tempo: 120,
      mode: 'dorian',
      seconds: 32,
      iterations: [
        {
          iteration: '10042',
          at: 0,
          parts: [
            {
              type: 'verse',
              at: 0,
              seconds: 12,
              mode: 'dorian',
              pattern: 'andalusian',
              motif: 'abac',
              lines: [{ text: 'First line' }, { text: 'Second line' }],
            },
            {
              type: 'bridge',
              at: 12,
              seconds: 8,
              tempo: null,
              mode: 'phrygian',
              pattern: 'free',
              lines: [],
            },
            {
              type: 'chorus',
              at: 20,
              seconds: 12,
              tempo: 124,
              mode: 'dorian',
              lines: [{ text: 'Counting ten thousand forty-two' }],
            },
          ],
        },
      ],
      recordings: [
        {
          id: 'bed-a.m4a',
          kind: 'music',
          at: 0,
          seconds: 12,
          mix: { reverb: 0.25 },
        },
        {
          id: 'bed-a.m4a',
          kind: 'music',
          at: 20,
          seconds: 12,
        },
        {
          id: 'drums-1',
          kind: 'music',
          at: 0,
          seconds: 12,
          synth: { kind: 'drums', style: 'boombap', kit: 'acoustic', groove: 2 },
        },
        {
          id: 'v0',
          kind: 'voice',
          voice: 0,
          at: 0,
          seconds: 4,
          take: {
            bpm: 120,
            t0: 0.5,
            notes: [
              [60, 1],
              [0, 1],
              [64, 2],
            ],
            inflections: ['scoop-b3', 'fall-b7'],
          },
        },
        {
          id: 'whisp-1',
          kind: 'voice',
          at: 12,
          seconds: 4,
          speech: { text: 'hush now', breathiness: 0.92 },
        },
      ],
      guides: [
        {
          at: 0,
          progression: { style: 'andalusian', chromatic: 'walk' },
          score: { bpm: 120, notes: [[67, 2]] },
          lower: { take: { bpm: 120, notes: [[48, 2]] } },
        },
      ],
    }

    expect(classifyRecordingKind({ kind: 'music' })).toBe('bed')
    expect(classifyRecordingKind({ kind: 'music', synth: { kind: 'drone' } })).toBe('drone')
    expect(classifyRecordingKind({ kind: 'voice', speech: { text: 'hi' } })).toBe('spoken')
    expect(classifyRecordingKind({ kind: 'voice', take: {} })).toBe('voice')
    expect(classifyRecordingKind({ said: true })).toBe('dj')

    const parts = extractTimelineParts(session)
    expect(parts).toHaveLength(3)
    expect(parts[0]).toMatchObject({
      type: 'verse',
      start: 0,
      end: 12,
      tempo: 120,
      pattern: 'andalusian',
      motif: 'abac',
      lines: ['First line', 'Second line'],
    })
    expect(parts[1]).toMatchObject({ type: 'bridge', tempo: null, pattern: undefined })
    expect(parts[2]).toMatchObject({ type: 'chorus', tempo: 124 })

    const score = extractScoreEvents(session)
    expect(score.bedUseCount.get('bed-a.m4a')).toBe(2)
    expect(score.synthMeta.drums).toEqual({ kind: 'drums', style: 'boombap', kit: 'acoustic', groove: 2 })
    expect(score.voiceNotes).toHaveLength(2)
    expect(score.voiceNotes[0]).toMatchObject({ voice: 0, midi: 60, start: 0.5, end: 1.0, inflection: 'scoop-b3' })
    expect(score.voiceNotes[1]).toMatchObject({ voice: 0, midi: 64, start: 1.5, end: 2.5, inflection: 'fall-b7' })
    expect(score.spokenSpans).toEqual([{ at: 12, end: 16, text: 'hush now', whisper: true, kind: 'spoken' }])
    expect(score.guideNotes).toHaveLength(2)
    expect(score.guideNotes.map((g) => [g.role, g.midi])).toEqual([
      ['upper', 67],
      ['bass', 48],
    ])
  })

  it('hit-tests interactive machine zones with topmost precedence', () => {
    const zones = [
      { id: 'mind', x: 100, y: 100, w: 120, h: 120 },
      { id: 'prism:0', x: 180, y: 180, w: 40, h: 40 },
    ]
    expect(hitTestZone(zones, 120, 120)?.id).toBe('mind')
    expect(hitTestZone(zones, 190, 190)?.id).toBe('prism:0')
    expect(hitTestZone(zones, 20, 20)).toBeNull()
  })
})
