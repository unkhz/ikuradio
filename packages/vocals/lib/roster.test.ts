import { describe, expect, it } from 'bun:test'
import { wrongness } from './humanize.js'
import {
  DEFAULT_SINGERS,
  NAMED_SINGERS,
  ROSTER,
  defaultSingerFor,
  namedSingersFor,
  pickSinger,
  resolveSinger,
  singerById,
  singersOfKind,
  throatFromProfile,
} from './roster.js'
import { firstChoir, gather, introduce } from './singers.js'

describe('choir roster', () => {
  it('defines 3 default prototypes, 30 main singers (10 per kind), and 9 joulu singers (3 per kind)', () => {
    expect(ROSTER).toHaveLength(42)
    expect(NAMED_SINGERS).toHaveLength(39)
    expect(namedSingersFor('main')).toHaveLength(30)
    expect(singersOfKind('female', 'main')).toHaveLength(10)
    expect(singersOfKind('male', 'main')).toHaveLength(10)
    expect(singersOfKind('child', 'main')).toHaveLength(10)

    expect(namedSingersFor('joulu')).toHaveLength(9)
    expect(singersOfKind('female', 'joulu')).toHaveLength(3)
    expect(singersOfKind('male', 'joulu')).toHaveLength(3)
    expect(singersOfKind('child', 'joulu')).toHaveLength(3)

    expect(DEFAULT_SINGERS.female.id).toBe('proto-a')
    expect(DEFAULT_SINGERS.male.id).toBe('proto-b')
    expect(DEFAULT_SINGERS.child.id).toBe('proto-c')
    expect(DEFAULT_SINGERS.female.isDefault).toBe(true)
    expect(DEFAULT_SINGERS.male.isDefault).toBe(true)
    expect(DEFAULT_SINGERS.child.isDefault).toBe(true)

    const ids = new Set(ROSTER.map((s) => s.id))
    const names = new Set(ROSTER.map((s) => s.name))
    expect(ids.size).toBe(ROSTER.length)
    expect(names.size).toBe(ROSTER.length)

    for (const s of ROSTER) {
      expect(s.name.length).toBeGreaterThan(5)
      expect(s.archetype.length).toBeGreaterThan(3)
      expect(s.backstory.length).toBeGreaterThan(20)
      expect(s.voice.bodyMix.female).toBeGreaterThanOrEqual(0)
      expect(s.voice.bodyMix.female).toBeLessThanOrEqual(1)
      expect(s.voice.bodyMix.child).toBeGreaterThanOrEqual(0)
      expect(s.voice.bodyMix.child).toBeLessThanOrEqual(1)
      expect(s.style.overtoneBias).toBeGreaterThanOrEqual(-1)
      expect(s.style.overtoneBias).toBeLessThanOrEqual(1)
    }
  })

  it('keeps main and joulu rosters strictly isolated during gather() casting', () => {
    const jouluIds = new Set(namedSingersFor('joulu').map((s) => s.id))
    const mainIds = new Set(namedSingersFor('main').map((s) => s.id))

    for (let i = 0; i < 30; i++) {
      const jouluChoir = gather(3, wrongness(`j-${i}`), { lead: 'female', breath: 'soft' }, { mood: 'kynttilä kaneli pakkanen', roster: 'joulu' })
      expect(jouluChoir.every((v) => jouluIds.has(v.id!))).toBe(true)
      expect(new Set(jouluChoir.map((v) => v.id)).size).toBe(3)

      const mainChoir = gather(3, wrongness(`m-${i}`), { lead: 'male', breath: 'plain' }, { mood: 'midnight blues' })
      expect(mainChoir.every((v) => mainIds.has(v.id!))).toBe(true)
      expect(new Set(mainChoir.map((v) => v.id)).size).toBe(3)
    }

    // Joulu singers resolve cleanly by id
    expect(resolveSinger({ id: 'kaita-02', body: 'female' }).name).toBe('Kaita-02 Kanelivalo')
    expect(resolveSinger({ id: 'kello-09', body: 'male' }).name).toBe('Kello-09 Jousisylinteri')
    expect(resolveSinger({ id: 'jauho-03', body: 'child' }).name).toBe('Jauho-03 Kuparikuono')
  })

  it('resolves legacy unnamed singers to the default Prototypes and named singers by id', () => {
    expect(resolveSinger({ body: 'female' }).id).toBe('proto-a')
    expect(resolveSinger({ body: 'male' }).id).toBe('proto-b')
    expect(resolveSinger({ body: 'child' }).id).toBe('proto-c')
    expect(defaultSingerFor('male').name).toBe('Prototype Beta')

    const maren = resolveSinger({ id: 'maren-19', body: 'female' })
    expect(maren.name).toBe('Maren-19 Torchlight')
    expect(singerById('bramwell-07')?.name).toBe('Bramwell-07 Rustline')
    expect(singerById('nonexistent')).toBeUndefined()
  })

  it('casts unique named singers in gather() and weights toward matching mood affinities', () => {
    const rand = wrongness('casting-test')
    const bluesHits = { matched: 0, total: 0 }
    for (let i = 0; i < 120; i++) {
      const picked = pickSinger('male', rand, { mood: 'midnight delta blues smoky gravel' })
      bluesHits.total++
      if (picked.affinities.some((a) => ['blues', 'delta', 'gravel', 'midnight', 'smoky'].includes(a))) {
        bluesHits.matched++
      }
    }
    // Affinity weighting pulls mood-fitting singers well above uniform baseline while keeping variety
    expect(bluesHits.matched / bluesHits.total).toBeGreaterThan(0.45)

    // No duplicate singer IDs in one choir even when multiple voices share a kind
    for (let i = 0; i < 40; i++) {
      const choir = gather(3, wrongness(`uniq-${i}`), { lead: 'female', breath: 'plain' }, { mood: 'winter cathedral hymn' })
      const ids = choir.map((v) => v.id)
      expect(ids.every((id) => typeof id === 'string' && !id.startsWith('proto-'))).toBe(true)
      expect(new Set(ids).size).toBe(3)
    }
  })

  it('honors breath constraints and Chimera safety bounds in throatFromProfile()', () => {
    const rand = wrongness('throat-profile')
    for (const profile of ROSTER) {
      const soft = throatFromProfile(profile, rand, 'soft', { role: 'lead' })
      const pressed = throatFromProfile(profile, rand, 'pressed', { role: 'harmony' })
      expect(soft.pressure).toBeLessThanOrEqual(8.4)
      expect(pressed.pressure).toBeGreaterThanOrEqual(9.6)
      for (const t of [soft, pressed]) {
        expect(t.brightness).toBeGreaterThanOrEqual(0.15)
        expect(t.brightness).toBeLessThanOrEqual(0.92)
        expect(t.vibratoRate).toBeGreaterThanOrEqual(4.8)
        expect(t.vibratoRate).toBeLessThanOrEqual(6.8)
        expect(t.epilarynx).toBeGreaterThanOrEqual(0)
        expect(t.fry).toBeUndefined()
        expect(t.body).toBeDefined()
      }
    }
  })

  it('introduces named choirs by robot name while keeping legacy firstChoir unchanged', () => {
    expect(introduce(firstChoir)).toBe('female, with child and male')
    const named = gather(3, wrongness('intro-named'), { lead: 'female', breath: 'plain' })
    const text = introduce(named)
    expect(text).toContain(named[0]!.name!)
    expect(text).toContain('(female)')
    expect(text).toContain(named[1]!.name!)
    expect(text).toContain(named[2]!.name!)
    expect(introduce([named[0]!])).toBe(`${named[0]!.name} (female) alone`)
  })

  it('gathers large choirs up to 8 voices and honors hand-picked singer IDs in order', () => {
    const picked = ['hila-05', 'vespera-04', 'orion-02', 'pip-01', 'alder-05', 'kaiku-08']
    const choir = gather(6, wrongness('six-cathedral'), { lead: 'female', breath: 'soft' }, { singers: picked })
    expect(choir).toHaveLength(6)
    expect(choir.map((v) => v.id)).toEqual(picked)
    expect(choir.map((v) => v.body)).toEqual(['female', 'female', 'male', 'child', 'male', 'female'])
    expect(choir[0]!.harmony).toBe(0)
    expect(choir[0]!.gain).toBe(1)
  })
})
