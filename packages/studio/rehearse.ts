// A rehearsal: the song sung from its very beginning, each iteration start
// to finish into a single take, without the server, the browser, or an
// audience, and without touching the server's diary.
//
//   bun run rehearse          iteration zero, the words a human wrote
//   bun run rehearse 5        iterations one to five, each grown from
//                             the one before, past the first change of Mood
//
// Every iteration grows from the previous one, so there is no skipping
// ahead: to hear the fifth, the song has to live through the first four.
//
// Takes are written to audio/rehearsal/<iteration>.m4a, with their
// words beside them, and the rehearsal's own diary in audio/rehearsal/.
// What the mind thinks of each Song is written to thoughts.txt there, and
// is not kept among its own thoughts.
//
// When every iteration is sung, the mind rests and the Music wakes: each
// iteration's parts are accompanied, and the beds are written beside the
// voice as <iteration>.music.m4a, and under it as <iteration>.together.m4a.
// The two cannot be awake at once; the machine has one GPU.
//
//   bun run rehearse 5 --dry  the voices alone, no Music
//   bun run rehearse 4 --perspectives=choir-lone,bridge-beds-atonal
//                             every Song after the first heard from these
//                             Perspectives, drafts too, instead of drawn ones:
//                             how a new Perspective is heard before it is
//                             made active

import { appendFile, mkdir, rm, writeFile } from 'node:fs/promises'
import { forgotten, readMemories, readThoughts, recall, words, writeThought } from 'song'
import { wrongness } from 'melody'
import { describe } from 'mood'
import { introduce, mixdown } from 'vocals'
import { growBeds, sections, Shelf, type BedAsked } from 'music'
import { describePerspectives } from 'perspectives'
import { getEnv, pieces, wakeMind } from 'tools'
import { Diary } from './lib/diary.js'
import { chooser } from './lib/arrangement.js'
import { askedOf, kindOf, laid, measure, partsOf, sourceOf } from './lib/asking.js'
import { partsById, readTracks } from 'parts'
import { composer, songAsItAlwaysWas } from './lib/compose.js'
import { perform } from './lib/perform.js'
import { humGuides } from './lib/guide.js'
import { renderSynths } from './lib/synth.js'

const { ARRANGEMENT, MOOD_COUNT, CHOIR_COUNT, VARIATION_COUNT, MIND_CONTEXT, SYLLABLES_PER_SECOND } = getEnv()
const given = process.argv.slice(2)
const last = BigInt(given.find((arg) => /^\d+$/.test(arg)) ?? 1)
const dry = given.includes('--dry')
const heardFrom = given
  .find((arg) => arg.startsWith('--perspectives='))
  ?.slice('--perspectives='.length)
  .split(',')
  .filter(Boolean)
const arrangementArg = given
  .find((arg) => arg.startsWith('--arrangement='))
  ?.slice('--arrangement='.length)
const dir = 'audio/rehearsal'

await mkdir(dir, { recursive: true })
await rm(`${dir}/diary.jsonl`, { force: true })
const seconds = (ms: number) => (ms / 1000).toFixed(1)

// only iterations after the first need new words, and a mind to write them
const mind = last > 1n ? wakeMind(`${dir}/mind.log`) : undefined
if (mind && !(await mind.ready)) {
  console.warn('the mind did not wake; the rehearsal waits for it as the song would')
}
// the mind sits down with its own thoughts, as the Studio's does, and in a
// rehearsal always hears the robot too; what it thinks here is not kept
const own = (await readThoughts('memory/thoughts')).map(({ thought }) => thought)
const memories = mind
  ? await recall({
      own,
      heard: await readMemories(),
      hears: true,
      room: Math.max(0, MIND_CONTEXT - 1100),
      random: wrongness('memories:rehearsal'),
      measure: (text) => pieces(text).catch(() => Math.ceil(text.length / 4)),
    })
  : forgotten
if (mind) {
  console.log(
    `the mind sits down with ${memories.own.length} thoughts of its own, and hears ${memories.heard.length} of the robot's`,
  )
}
await rm(`${dir}/thoughts.txt`, { force: true })
let songWords: string[] = []
const pick = await chooser(arrangementArg || ARRANGEMENT)
const { compose } = await composer(new Diary(`${dir}/diary.jsonl`), {
  take: pick.take,
  arrangementOf: (id) => pick.byId(id).then(({ arrangement }) => arrangement),
  ...(heardFrom ? { heardFrom } : {}),
  moodCount: MOOD_COUNT,
  choirSize: CHOIR_COUNT,
  variationCount: VARIATION_COUNT,
  rate: SYLLABLES_PER_SECOND,
  memories,
})

const [tracks, partMap] = await Promise.all([readTracks(), partsById()])

const sung: {
  take: string
  lines: Awaited<ReturnType<typeof perform>>
  audible: Awaited<ReturnType<typeof perform>>
  mood: Awaited<ReturnType<typeof compose>>['mood']
  iteration: bigint
  guides: Awaited<ReturnType<typeof humGuides>>
  asked: ReturnType<typeof askedOf>
  pass: number
  one: Awaited<ReturnType<typeof compose>>
  bridgeBeds: Awaited<ReturnType<typeof compose>>['settings']['bridge-beds']
}[] = []

for (let iteration = 1n; iteration <= last; iteration++) {
  const started = Date.now()
  const composed = await compose(iteration)
  const written = Date.now()
  const arrangement = (await pick.byId(composed.song.arrangement ?? songAsItAlwaysWas)).arrangement
  const asking = askedOf(arrangement, tracks, undefined, composed.mood.character.tempo, partMap)
  const pass = Number(composed.iteration - BigInt(composed.song.began))
  const lines = await perform(composed, sung.at(-1)?.lines ?? [], partsOf(asking.passes[pass]!.regions, composed.lyrics, partMap), { record: true })
  if (composed.beginsSong) {
    console.log(`\n~ ${describe(composed.mood)} ~ [${arrangement.id}] heard ${describePerspectives(composed.perspectives)}`)
    console.log(`  sung by ${introduce(composed.choir)}`)
  }
  console.log(`\niteration ${iteration}, variation ${composed.variation}\n`)
  for (const { at, part, lyrics } of lines) {
    console.log(`${at.toFixed(1).padStart(6)}s  ${part.padEnd(6)} ${lyrics}`)
  }
  const passRegions = asking.passes[pass]!.regions
  const globalToPass = new Map(passRegions.map((r) => [r.global, r.index]))
  const voicedRegions = new Set<number>()
  for (const making of asking.passes[pass]!.voices) {
    for (const placing of making.placings) {
      const global = asking.resolved.regions.findIndex(
        (r) => Math.abs(r.startSeconds - placing.at) < 1e-6 || (placing.at >= r.startSeconds - 1e-6 && placing.at < r.startSeconds + r.seconds - 1e-6),
      )
      const local = globalToPass.get(global)
      if (local !== undefined) voicedRegions.add(local)
    }
  }
  const measured = measure(passRegions, composed.lyrics, lines)
  const audibleVoices = measured.lines.flatMap((group, idx) => (voicedRegions.has(idx) ? group.filter(({ file, unheard }) => file && !unheard) : []))
  const take = `${dir}/${iteration}`
  await mixdown(audibleVoices, `${take}.m4a`)
  await writeFile(
    `${take}.txt`,
    words(composed.lyrics)
      .map(({ content }) => content)
      .join('\n\n'),
  )
  const end = lines.at(-1)
  // the regions last what they were sung for, and the guides and beds are asked from the timeline over those lengths
  const lasted = arrangement.instances.map(() => 1)
  for (const [n, lasts] of measure(asking.passes[pass]!.regions, composed.lyrics, lines).seconds.entries()) lasted[asking.passes[pass]!.regions[n]!.global] = lasts
  const asked = askedOf(arrangement, tracks, lasted, composed.mood.character.tempo, partMap)
  const here = asked.passes[pass]!
  console.log(
    `\n${take}.m4a: ${seconds(((end?.at ?? 0) + (end?.seconds ?? 0)) * 1000)}s of song,` +
      ` written in ${seconds(written - started)}s,` +
      ` sung in ${seconds(Date.now() - written)}s`,
  )
  // at the end of each Song, the mind writes down what it thought of it
  songWords.push(words(composed.lyrics).map(({ content }) => content).join('\n\n'))
  const endsSong = iteration - BigInt(composed.song.began) + 1n >= BigInt(composed.song.lasts)
  if (mind && (endsSong || iteration === last)) {
    const thought = await writeThought(songWords.join('\n\n'), composed.mood.descriptions, own)
    console.log(thought ? `\nthe mind thinks: ${thought}` : '\nthe mind is silent about this Song')
    if (thought) await appendFile(`${dir}/thoughts.txt`, `Song ${composed.song.number}: ${thought}\n`)
  }
  if (endsSong) songWords = []
  sung.push({
    take,
    lines,
    audible: audibleVoices,
    mood: composed.mood,
    iteration,
    guides: await humGuides(composed, lines, sung.at(-1)?.guides, here.guides.map((making) => ({ key: making.key, section: sourceOf(here, making).index, bpm: making.placings[0]?.bpm }))),
    asked,
    pass,
    one: composed,
    bridgeBeds: composed.settings['bridge-beds'],
  })
}

// the words are written; the mind lets go of the GPU, and the Music may have it
await mind?.rest()

if (!dry) {
  // the shelf the live song keeps: a part grows a new bed, or plays one again
  const shelf = new Shelf()
  for (const { take, lines, audible, mood, iteration, guides, asked, pass, bridgeBeds } of sung) {
    const started = Date.now()
    try {
      const here = asked.passes[pass]!
      const heard = sections(lines)
      const files = new Map(guides.map(({ key, file }) => [key, file]))
      const wanted: BedAsked[] = here.beds.map((making) => {
        const region = sourceOf(here, making)
        const guide = here.guides.find((one) => sourceOf(here, one).index === region.index)
        const guided = guide ? files.get(guide.key) : undefined
        return { key: making.key, kind: kindOf(here.regions, region.index), part: region.part, seconds: making.seconds, tempo: making.placings[0]?.bpm, ...(guided ? { guide: guided } : {}), ...(heard[region.index] ? { section: heard[region.index] } : {}) }
      })
      const grew = await growBeds(wanted, mood, { shelf, iteration, bridgeBeds })
      const { beds, guides: laidGuides } = laid(asked, pass, guides, grew.beds)
      const synths = await renderSynths(asked, pass, mood, laidGuides, `${iteration}`)
      const accompaniment = [...beds, ...synths]
      if (accompaniment.length === 0) continue
      await mixdown(accompaniment, `${take}.music.m4a`)
      await mixdown([...audible, ...accompaniment], `${take}.together.m4a`)
      console.log(
        `${take}.together.m4a: ${new Set(beds.map(({ file }) => file)).size} beds` +
          ` under ${beds.length} sections, grown in ${seconds(Date.now() - started)}s`,
      )
    } catch (error) {
      console.warn(`${take}: the Music did not come: ${(error as Error).message}`)
    }
  }
}
