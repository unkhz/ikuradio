import { describe, expect, it } from 'bun:test'
import type { Session } from 'archive'
import {
  aboutOf,
  arrangementName,
  cardOf,
  choirOf,
  compositionSectionOf,
  excerptOf,
  formatDuration,
  frequencyExcerptOf,
  harmonyOf,
  headlineOf,
  moodSectionOf,
  musicianismOf,
  musicianismSectionOf,
  paceOf,
  partsOf,
  playlistExcerptOf,
  rowsOf,
  songLabelOf,
  speak,
  speakFrequency,
  speakMathPlaylist,
  speakPlaylist,
  structureSectionOf,
  structured,
  tidesSummary,
} from './speaks.js'

const page = `<html><head>
    <title>ikuradio</title>
  </head><body>
      <p id="offered" hidden></p>
      <dl id="details"></dl>
      <details id="mood" class="panel-section" hidden>
        <summary><span class="section-label">mood</span><span class="section-preview"></span></summary>
        <dl class="section-dl"></dl>
      </details>
      <details id="composition" class="panel-section" hidden>
        <summary><span class="section-label">composition</span><span class="section-preview"></span></summary>
        <dl class="section-dl"></dl>
      </details>
      <details id="structure" class="panel-section" hidden>
        <summary><span class="section-label">structure</span><span class="section-preview"></span></summary>
        <dl class="section-dl"></dl>
        <ol class="parts-list"></ol>
      </details>
      <details id="musicianism" class="panel-section" hidden>
        <summary><span class="section-label">musicianism</span><span class="section-preview"></span></summary>
        <dl class="section-dl"></dl>
      </details>
      <details id="choir" class="panel-section" hidden>
        <summary><span class="section-label">choir</span><span class="section-preview"></span></summary>
        <p class="section-note" hidden></p>
        <ol></ol>
      </details>
      <figure id="thought" hidden>
        <figcaption>the mind</figcaption>
        <p></p>
      </figure>
</body></html>`

/** A Session whose words need escaping, everywhere they can. */
const session = {
  song: '1234',
  name: 'Hollow death, by boredom',
  mood: ['<script>alert("rain")</script>', 'gears & cogs'],
  mode: 'dorian',
  tempo: 80,
  choir: 'a woman\'s voice, with a "child"',
  sound: 'oud </script><!-- & $& darbuka',
  perspectives: [{ slug: 'a', title: 'A chorus coming home', facet: 'progression' }, { slug: 'b', title: 'Walking verses', facet: 'progression', variant: 'ii-V-I' }],
  thought: 'I wonder <b>who</b> hears me & why $1',
  seconds: 492,
  iterations: [{ iteration: '1000' }, { iteration: '1001' }],
} as unknown as Session

const url = 'https://ikurad.io/s/1234/hollow-death-by-boredom'

describe('a Song page that speaks', () => {
  const told = speak(page, cardOf(session), url)

  it('serves the panel identity and five collapsible sections, marked as served, everything escaped', () => {
    const details = /<dl id="details" data-served>([\s\S]*?)<\/dl>/.exec(told)![1]!
    expect(details).toContain('<dt>name</dt><dd>Hollow death, by boredom</dd>')
    expect(details).toContain('<dt>song</dt><dd>1,234 (1,000 - 1,001)</dd>')

    const moodHtml = /<details id="mood" class="panel-section" data-served>([\s\S]*?)<\/details>/.exec(told)![1]!
    expect(moodHtml).toContain('<span class="section-label">mood</span>')
    expect(moodHtml).toContain('<dt class="wide">weather</dt><dd class="wide">&lt;script&gt;alert(&quot;rain&quot;)&lt;/script&gt;\ngears &amp; cogs</dd>')
    expect(moodHtml).toContain('<dt>key</dt><dd>dorian, 80 bpm</dd>')

    const compHtml = /<details id="composition" class="panel-section" data-served>([\s\S]*?)<\/details>/.exec(told)![1]!
    expect(compHtml).toContain('<dt>arrangement</dt><dd>The Song as it always was</dd>')
    expect(compHtml).toContain('<dt class="wide">heard</dt><dd class="wide">A chorus coming home\nWalking verses: ii-V-I</dd>')

    const structHtml = /<details id="structure" class="panel-section" data-served>([\s\S]*?)<\/details>/.exec(told)![1]!
    expect(structHtml).toContain('<dt>length</dt><dd>8m 12s</dd>')

    const musHtml = /<details id="musicianism" class="panel-section" data-served>([\s\S]*?)<\/details>/.exec(told)![1]!
    expect(musHtml).toContain('<span class="section-preview">band</span>')
    expect(musHtml).toContain('<dt class="wide">strategy</dt><dd class="wide">band\ncurated instrument ensemble</dd>')
    expect(musHtml).toContain('<dt class="wide">prompt</dt><dd class="wide">oud &lt;/script&gt;&lt;!-- &amp; $&amp; darbuka</dd>')
    expect(musHtml).toContain('<dt class="wide">tracks</dt><dd class="wide">bed, voice</dd>')

    const choirHtml = /<details id="choir" class="panel-section" data-served>([\s\S]*?)<\/details>/.exec(told)![1]!
    expect(choirHtml).toContain('<p class="section-note">a woman&#39;s voice, with a &quot;child&quot;</p>')

    expect(told).not.toContain('<script>')
  })

  it('offers the Song by its number and name, above the play button, marked as served', () => {
    expect(told).toContain('<p id="offered" data-served>Song 1,234 · Hollow death, by boredom</p>')
  })

  it('shows the thought, escaped', () => {
    expect(told).toContain('<figure id="thought">')
    expect(told).toContain('<p>I wonder &lt;b&gt;who&lt;/b&gt; hears me &amp; why $1</p>')
  })

  it('carries the Song as a MusicRecording no words can break out of', () => {
    const block = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(told)![1]!
    expect(block).not.toMatch(/[<>]/)
    const data = JSON.parse(block)
    expect(data).toEqual({
      '@context': 'https://schema.org',
      '@type': 'MusicRecording',
      name: 'Hollow death, by boredom',
      url,
      duration: 'PT8M12S',
      keywords: '<script>alert("rain")</script>, gears & cogs',
      inLanguage: 'en',
      byArtist: { '@type': 'MusicGroup', name: 'ikuradio' },
    })
    expect(told.indexOf('application/ld+json')).toBeLessThan(told.indexOf('</head>'))
  })

  it('never links to the sound', () => {
    expect(told).not.toMatch(/href=|sessions\/|recordings\//)
  })

  it('tells nothing of a Song not yet aired', () => {
    expect(speak(page, undefined, url)).toBe(page)
  })

  it('leaves out what a Session does not have', () => {
    const plain = cardOf({ ...session, sound: undefined, perspectives: undefined, thought: undefined, name: undefined, choir: '', iterations: [{ iteration: '7' }] } as unknown as Session)
    expect(rowsOf(plain)).toEqual([['song', '1,234 (7)']])
    expect(compositionSectionOf(plain).rows).toEqual([
      ['arrangement', 'The Song as it always was'],
      ['pattern', 'free\nroaming diatonic harmony'],
      ['motif', 'free\nthrough-composed melody'],
    ])
    expect(structureSectionOf(plain)!.rows).toEqual([['length', '8m 12s']])
    expect(musicianismSectionOf(plain).rows).toEqual([
      ['strategy', 'band\ncurated instrument ensemble'],
      ['tracks', 'bed, voice'],
    ])
    expect(choirOf(plain)).toBeUndefined()
    expect(formatDuration(181.7)).toBe('3m 02s')
    expect(songLabelOf('3', '3', '3')).toBe('3')
    expect(songLabelOf('1232', '4532', '4553')).toBe('1,232 (4,532 - 4,553)')
    expect(songLabelOf('1232', '4532', '4532')).toBe('1,232 (4,532)')
    const told = speak(page, plain, url)
    expect(told).toContain('<figure id="thought" hidden>')
    expect(told).toContain('<details id="choir" class="panel-section" hidden>')
    expect(told).toContain('<p id="offered" data-served>Song 1,234</p>')
    expect(told).toContain('<dl id="details" data-served><dt>song</dt>')
    expect(structured(plain, url)).toContain('"name":"Song 1,234"')
  })

  it('names Arrangements from title, legacy default, or slug, and SSRs composition (human-readable tides), structure, musicianism, and language', () => {
    expect(arrangementName(undefined, undefined)).toBe('The Song as it always was')
    expect(arrangementName('the-song', undefined)).toBe('The Song as it always was')
    expect(arrangementName('the-long-breath', undefined)).toBe('The Long Breath')
    expect(arrangementName('the-long-breath', 'The Long Breath <live>')).toBe('The Long Breath <live>')

    expect(musicianismOf([]).strategy).toBe('band')
    expect(musicianismOf([], 'imaginarium').strategy).toBe('imaginarium')
    expect(musicianismOf([], 'concrete').strategy).toBe('concrete')
    expect(musicianismOf([], 'direct').strategy).toBe('direct')
    // Legacy archived Sessions without explicit `musicianism` fall back to Perspectives
    expect(musicianismOf([{ slug: 'musicianism-imaginarium', facet: 'musicianism', title: 'Imaginarium' }]).strategy).toBe('imaginarium')
    expect(musicianismOf([{ slug: 'musicianism-concrete', facet: 'musicianism', title: 'Musique concrète' }]).strategy).toBe('concrete')
    expect(musicianismOf([{ slug: 'musicianism-direct', facet: 'musicianism', title: 'Direct' }]).strategy).toBe('direct')

    const varied = cardOf({
      ...session,
      arrangement: 'the-long-breath',
      arrangementTitle: 'The Long Breath',
      lang: 'fi',
      tempo: 65,
      tracks: ['drone', 'pulse'],
      pattern: 'pop-4',
      motif: 'abab',
      musicianism: 'concrete',
      perspectives: [],
      guides: [
        { progression: { style: 'chromatic', chromatic: 'climb' } },
        { progression: { style: 'roaming' } },
      ],
      iterations: [
        {
          iteration: '4192',
          tides: [
            { slug: 'song-bend', value: 0.88, phase: 'holding' },
            { slug: 'song-swing', value: 0.42, phase: 'rising' },
            { slug: 'song-bounce', value: 0.1, phase: 'resting' },
          ],
          parts: [
            { type: 'verse', at: 0, seconds: 24, lines: [{ text: 'a' }, { text: 'b' }] },
            { type: 'bridge', at: 24, seconds: 12, tempo: null, lines: [] },
            { type: 'chorus', at: 36, seconds: 28, tempo: 96, mode: 'lydian', lines: [{ text: 'c' }] },
          ],
        },
      ],
    } as unknown as Session)

    expect(paceOf(varied)).toBe('65–96 bpm, free time')
    expect(harmonyOf([{ progression: { style: 'chromatic', chromatic: 'climb' } } as never])).toBe('chromatic climb')
    expect(tidesSummary(varied.tides)).toBe('blue-note bends\u00a0—\nlight swing\u00a0↗')
    expect(moodSectionOf(varied)!.rows).toContainEqual(['key', 'dorian, 65–96 bpm, free time'])
    expect(moodSectionOf(varied)!.rows).toContainEqual(['language', 'Finnish'])
    expect(compositionSectionOf(varied).rows).toContainEqual(['arrangement', 'The Long Breath'])
    expect(compositionSectionOf(varied).rows).toContainEqual(['pattern', 'pop-4\nfour-chord cyclic loop'])
    expect(compositionSectionOf(varied).rows).toContainEqual(['motif', 'abab\nalternating melodic hook'])
    expect(compositionSectionOf(varied).rows).toContainEqual(['harmony', 'chromatic climb\nroaming'])
    expect(compositionSectionOf(varied).rows).toContainEqual(['tides', 'blue-note bends\u00a0—\nlight swing\u00a0↗'])
    expect(structureSectionOf(varied)!.preview).toBe('3 parts · 8m 12s')
    expect(structureSectionOf(varied)!.rows).toContainEqual(['parts', '3 parts'])
    expect(musicianismSectionOf(varied).preview).toBe('concrete')
    expect(musicianismSectionOf(varied).rows).toContainEqual(['tracks', 'bed, voice, drone, pulse'])
    expect(partsOf(varied)).toEqual({
      summary: 'structure · 3 parts',
      items: [
        { label: 'verse', meta: '24s · 65 bpm · 2 lines' },
        { label: 'bridge', meta: '12s · free time' },
        { label: 'chorus', meta: '28s · 96 bpm · lydian · 1 line' },
      ],
    })
    const html = speak(page, varied, url)
    expect(html).toContain('<details id="composition" class="panel-section" data-served>')
    expect(html).toContain('<details id="structure" class="panel-section" data-served>')
    expect(html).toContain('<ol class="parts-list"><li><span class="part-type">verse</span>')
    expect(html).toContain('<li><span class="part-type">bridge</span><span class="part-meta">12s · free time</span></li>')
    expect(html).toContain('<li><span class="part-type">chorus</span><span class="part-meta">28s · 96 bpm · lydian · 1 line</span></li>')
    expect(html).toContain('<span class="section-label">musicianism</span><span class="section-preview">concrete</span>')
  })

  it('SSRs the collapsible choir accordion for both named singers and pre-roster Prototypes', () => {
    const namedCard = cardOf({
      ...session,
      singers: [
        { id: 'maren-19', name: 'Maren-19 Torchlight', body: 'female', harmony: 0 },
        { id: 'bramwell-07', name: 'Bramwell-07 Rustline', body: 'male', harmony: -4 },
      ],
    } as unknown as Session)
    const drill = choirOf(namedCard)!
    expect(drill.summary).toBe('choir · 2 voices')
    expect(drill.items.map((s) => [s.name, s.role, s.body])).toEqual([
      ['Maren-19 Torchlight', 'lead', 'female'],
      ['Bramwell-07 Rustline', 'harmony', 'male'],
    ])
    const html = speak(page, namedCard, url)
    expect(html).toContain('<details id="choir" class="panel-section" data-served><summary><span class="section-label">choir</span><span class="section-preview">2 voices</span></summary>')
    expect(html).toContain('<span class="singer-name">Maren-19 Torchlight</span><span class="singer-meta">lead · female</span>')
    expect(html).toContain('<span class="singer-name">Bramwell-07 Rustline</span><span class="singer-meta">harmony · male</span>')

    const legacyCard = cardOf({
      ...session,
      singers: [{ body: 'child', harmony: 0 }],
    } as unknown as Session)
    expect(choirOf(legacyCard)!.summary).toBe('choir · 1 voice')
    expect(choirOf(legacyCard)!.items[0]!.name).toBe('Prototype Gamma')
  })
})

describe('what a crawler is told', () => {
  const plain = { ...session, name: 'Whispers of Twilight', mood: ['drizzling rooftops', "twilight's soft hues"] } as unknown as Session

  it('titles a Song by its name and its weather, and the radio last', () => {
    expect(headlineOf(cardOf(plain), 'ikuradio')).toBe("Whispers of Twilight · drizzling rooftops + twilight's soft hues · ikuradio")
  })

  it('titles a Song with no name by its number, and with no weather by its name alone', () => {
    expect(headlineOf(cardOf({ ...plain, name: undefined } as unknown as Session), 'ikuradio')).toContain('Song 1,234 · ')
    expect(headlineOf(cardOf({ ...plain, mood: [] } as unknown as Session), 'ikuradio')).toBe('Whispers of Twilight · ikuradio')
  })

  it('excerpts a Song by its intro, whole', () => {
    const card = cardOf(plain, ' Listen, the night whispers.\n A snowflake, defiant. ')
    expect(excerptOf(card)).toBe('Listen, the night whispers. A snowflake, defiant.')
  })

  it('cuts a long intro where a sentence ends', () => {
    const sentence = 'The night whispers and the snow keeps falling on the quiet roofs of the town. '
    const card = cardOf(plain, sentence.repeat(8))
    const excerpt = excerptOf(card)
    expect(excerpt.length).toBeLessThanOrEqual(300)
    expect(excerpt.endsWith('town.')).toBe(true)
  })

  it('excerpts a Song with no intro yet by what is known of it', () => {
    expect(excerptOf(cardOf(plain))).toContain('dorian, 80 bpm')
  })

  it('puts the intro into the structured data as its description', () => {
    const data = JSON.parse(structured(cardOf(plain, 'Listen close.'), 'https://ikurad.io/s/1234/x'))
    expect(data.description).toBe('Listen close.')
    expect(JSON.parse(structured(cardOf(plain), 'https://ikurad.io/s/1234/x')).description).toBeUndefined()
  })
})

describe('the first line of text a crawler reads', () => {
  const about = '<body><p id="about" class="visually-hidden">A lost receiver.</p><div id="controls" data-nosnippet></div></body>'

  it('is said as the words asked, escaped, and nothing else is touched', () => {
    expect(aboutOf(about, 'Listen, <b>the night</b> & "snow".')).toBe(
      '<body><p id="about" class="visually-hidden">Listen, &lt;b&gt;the night&lt;/b&gt; &amp; &quot;snow&quot;.</p><div id="controls" data-nosnippet></div></body>',
    )
  })

  it('is left alone if the page has none, and a $ in the words is only a $', () => {
    expect(aboutOf('<body></body>', 'x')).toBe('<body></body>')
    expect(aboutOf(about, 'costs $& and $1')).toContain('costs $&amp; and $1')
  })
})

describe('a playlist page (/p/<slug>)', () => {
  it('renders SSR offered header, tracklist details, excerpt, and MusicPlaylist JSON-LD', () => {
    const entries = [
      { song: '2177', name: 'FirstLightWhisperEcho', slug: 'firstlightwhisperecho', arrangement: 'The Ascent', seconds: 338 },
      { song: '2178', name: "Leaves' Lullaby", slug: 'leaves-lullaby', arrangement: 'The Nocturne', seconds: 139 },
      { song: '2179', name: 'Mist Ascends', slug: 'mist-ascends', arrangement: 'The Clockwork', seconds: 217 },
      { song: '2180', name: 'Dandelion Lullaby', slug: 'dandelion-lullaby', arrangement: 'The Triptych', seconds: 254 },
    ]
    const excerpt = playlistExcerptOf(entries)
    expect(excerpt).toBe("4 songs (16 minutes): FirstLightWhisperEcho, Leaves' Lullaby, Mist Ascends, Dandelion Lullaby.")
    const html = speakPlaylist(page, entries, 'https://ikurad.io/p/testslug')
    expect(html).toContain('<p id="offered" data-served>Playlist · 4 songs</p>')
    expect(html).toContain('<dt>playlist</dt><dd>4 songs, 16 minutes</dd>')
    expect(html).toContain('<dt>1</dt><dd>FirstLightWhisperEcho · The Ascent</dd>')
    expect(html).toContain('<dt>4</dt><dd>Dandelion Lullaby · The Triptych</dd>')
    const match = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)
    expect(match).toBeTruthy()
    const ld = JSON.parse(match![1]!)
    expect(ld['@type']).toBe('MusicPlaylist')
    expect(ld.numTracks).toBe(4)
    expect(ld.track).toHaveLength(4)

    const jouluSong = speak(page, cardOf(session), 'https://joulu.ikurad.io/s/1/luminen-joulu', 'Luukku', {
      site: 'ikuradio · joulu',
      lang: 'fi',
    })
    const songLd = JSON.parse(jouluSong.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)![1]!)
    expect(songLd.inLanguage).toBe('fi')
    expect(songLd.byArtist.name).toBe('ikuradio · joulu')

    const jouluPlaylist = speakPlaylist(page, entries, 'https://joulu.ikurad.io/p/testslug', 'ikuradio · joulu')
    const plLd = JSON.parse(jouluPlaylist.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)![1]!)
    expect(plLd.track[0].byArtist.name).toBe('ikuradio · joulu')
  })

  it('summarizes per-part patterns and motifs in composition and lists them per part in structure', () => {
    const layered = {
      ...session,
      perspectives: [],
      iterations: [
        {
          iteration: '1000',
          at: 0,
          seconds: 90,
          variation: 0,
          of: { at: 1, of: 1 },
          parts: [
            { type: 'verse', at: 0, seconds: 24, pattern: 'drone', lines: [{ text: 'a', at: 0, typing: [0, 100] }] },
            { type: 'bridge', at: 24, seconds: 12, lines: [] },
            { type: 'chorus', at: 36, seconds: 28, pattern: 'pop-4', motif: 'abab', lines: [{ text: 'b', at: 36, typing: [0, 100] }] },
            { type: 'outro', at: 64, seconds: 26, pattern: 'folk', lines: [{ text: 'c', at: 64, typing: [0, 100] }] },
          ],
        },
      ],
    } as unknown as Session
    const card = cardOf(layered)
    const comp = compositionSectionOf(card)
    expect(comp.rows).toContainEqual(['pattern', 'drone → pop-4 → folk'])
    expect(comp.rows).toContainEqual(['motif', 'abab\nalternating melodic hook'])
    const struct = partsOf(card)!
    expect(struct.items[0]).toEqual({ label: 'verse', meta: '24s · drone · 1 line' })
    expect(struct.items[2]).toEqual({ label: 'chorus', meta: '28s · pop-4 · abab · 1 line' })
    expect(struct.items[3]).toEqual({ label: 'outro', meta: '26s · folk · 1 line' })
  })
})

describe('a Frequency page (/f/<slug>)', () => {
  it('renders SSR offered header, evergreen kind+record OG excerpt (no count), and RadioChannel JSON-LD', () => {
    const shell = '<html><head></head><body><p id="offered" hidden></p><dl id="details"></dl></body></html>'
    const catalog = {
      kinds: {
        perspective: 'This frequency tunes to songs shaped by one musical perspective.',
        mood: 'This frequency collects songs sharing a particular mood.',
      },
      entries: {
        'harmony-parallel': {
          kind: 'perspective',
          promo: 'Parallel harmony shadows the lead voice at fixed intervals.',
        },
      },
    }
    const freq = { slug: 'harmony-parallel', name: 'Parallel Harmony', count: 18 }
    const excerpt = frequencyExcerptOf(freq, 'ikuradio', catalog)
    expect(excerpt).toBe('This frequency tunes to songs shaped by one musical perspective. Parallel harmony shadows the lead voice at fixed intervals.')
    expect(excerpt).not.toContain('18')

    // Unknown mood falls back cleanly to evergreen mood sentence with no song count
    const fallback = frequencyExcerptOf({ slug: 'silicon-dawn', name: 'Silicon Dawn' }, 'ikuradio', catalog)
    expect(fallback).toContain('This frequency collects songs sharing a particular mood.')
    expect(fallback).toContain('Silicon Dawn')
    expect(fallback).not.toMatch(/\d+\s+song/)

    const html = speakFrequency(shell, freq, 'https://ikurad.io/f/harmony-parallel', 'ikuradio', catalog)
    expect(html).toContain('<p id="offered" data-served>Parallel Harmony · 18 songs</p>')
    expect(html).toContain('<dt>frequency</dt><dd>Parallel Harmony</dd>')
    expect(html).toContain('"@type":"RadioChannel"')
    expect(html).toContain('Parallel harmony shadows the lead voice at fixed intervals.')
    expect(html).not.toContain('"description":"Parallel Harmony — an endless synchronized frequency of 18')
  })
})

describe('a Math Playlist page (/m/<slug>)', () => {
  it('renders SSR offered header, numbered tracks, continuation hint, and evergreen MusicPlaylist JSON-LD', () => {
    const shell = '<html><head></head><body><p id="offered" hidden></p><dl id="details"></dl></body></html>'
    const seq = {
      slug: 'log2',
      name: 'Powers of 2',
      formula: '2ⁿ',
      description: 'Every Song whose number is a power of two (1, 2, 4, 8, 16, …).',
    }
    const entries = [
      { song: '1', name: 'Copper Dawn', slug: 'copper-dawn', arrangement: 'the-song', seconds: 140 },
      { song: '2', name: 'Velvet Orbit', slug: 'velvet-orbit', arrangement: 'the-ascent', seconds: 185 },
    ]
    const html = speakMathPlaylist(shell, seq, entries, true, 'https://ikurad.io/m/log2', 'ikuradio')
    expect(html).toContain('<p id="offered" data-served>Powers of 2 · 2ⁿ</p>')
    expect(html).toContain('<dt>sequence</dt><dd>Powers of 2 (2ⁿ)</dd>')
    expect(html).toContain('<dt>#1</dt><dd>Copper Dawn · the-song</dd>')
    expect(html).toContain('<dt>#2</dt><dd>Velvet Orbit · the-ascent</dd>')
    expect(html).toContain('<dt>…</dt><dd>and more as the sequence continues</dd>')
    expect(html).toContain('"@type":"MusicPlaylist"')
    expect(html).toContain('"description":"Every Song whose number is a power of two (1, 2, 4, 8, 16, …)."')

    const waitingHtml = speakMathPlaylist(shell, seq, entries, false, 'https://ikurad.io/m/log2', 'ikuradio', '4')
    expect(waitingHtml).toContain('<dt>next</dt><dd>Song 4 (waiting)</dd>')
    expect(waitingHtml).not.toContain('and more as the sequence continues')
  })
})
