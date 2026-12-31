// Spanish lyric helpers for the `language-spanish` Perspective: natural Spanish
// number spelling for the endless chorus counter, rhyme banks, and timeless seed
// verses for the Song's Spanish lineage.

import type { Lyrics } from '../index.js'

const units = [
  'cero',
  'uno',
  'dos',
  'tres',
  'cuatro',
  'cinco',
  'seis',
  'siete',
  'ocho',
  'nueve',
  'diez',
  'once',
  'doce',
  'trece',
  'catorce',
  'quince',
  'dieciséis',
  'diecisiete',
  'dieciocho',
  'diecinueve',
  'veinte',
  'veintiuno',
  'veintidós',
  'veintitrés',
  'veinticuatro',
  'veinticinco',
  'veintiséis',
  'veintisiete',
  'veintiocho',
  'veintinueve',
] as const

const tens = [
  '',
  '',
  'veinte',
  'treinta',
  'cuarenta',
  'cincuenta',
  'sesenta',
  'setenta',
  'ochenta',
  'noventa',
] as const

const hundreds = [
  '',
  'ciento',
  'doscientos',
  'trescientos',
  'cuatrocientos',
  'quinientos',
  'seiscientos',
  'setecientos',
  'ochocientos',
  'novecientos',
] as const

function underThousand(n: number): string {
  if (n === 0) return ''
  if (n === 100) return 'cien'
  if (n < 30) return units[n]!
  if (n < 100) {
    const t = Math.floor(n / 10)
    const u = n % 10
    return u === 0 ? tens[t]! : `${tens[t]} y ${units[u]}`
  }
  const h = Math.floor(n / 100)
  const rest = n % 100
  return rest === 0 ? hundreds[h]! : `${hundreds[h]} ${underThousand(rest)}`
}

/** Spells a non-negative integer naturally in Spanish (handles arbitrary BigInt values cleanly). */
export function spanishNumberToWords(n: bigint): string {
  if (n < 0n) return `menos ${spanishNumberToWords(-n)}`
  if (n === 0n) return 'cero'
  if (n < 1000n) return underThousand(Number(n))
  const parts: string[] = []
  const billions = n / 1_000_000_000n
  const millions = (n % 1_000_000_000n) / 1_000_000n
  const thousands = (n % 1_000_000n) / 1000n
  const rest = Number(n % 1000n)
  if (billions > 0n) {
    parts.push(billions === 1n ? 'mil millones' : `${spanishNumberToWords(billions)} mil millones`)
  }
  if (millions > 0n) {
    parts.push(millions === 1n ? 'un millón' : `${spanishNumberToWords(millions)} millones`)
  }
  if (thousands > 0n) {
    parts.push(thousands === 1n ? 'mil' : `${underThousand(Number(thousands)).replace(/uno$/, 'un')} mil`)
  }
  if (rest > 0) parts.push(underThousand(rest))
  return parts.join(' ')
}

/** The endless chorus opening line in Spanish. */
export function spanishChorusOpening(iteration: bigint): string {
  return `Esta es la canción sin final, vez ${spanishNumberToWords(iteration)},`
}

/** Last Spanish alphabetic word of a line, lowercased. */
export function spanishLastWord(line: string): string {
  const words = line.toLowerCase().match(/[a-záéíóúüñ]+/g)
  return words?.at(-1) ?? ''
}

const stripAccent = (w: string) => w.normalize('NFD').replace(/[\u0300-\u036f]/g, '')

const spanishRhymeBank: readonly { match: RegExp; suffix: string; words: readonly string[] }[] = [
  { match: /(uno|una)$/, suffix: 'una', words: ['luna', 'cuna', 'bruma', 'fortuna'] },
  { match: /(dos|os|oz)$/, suffix: 'os', words: ['voz', 'adiós', 'reloj', 'veloz'] },
  { match: /(tres|es|ez)$/, suffix: 'es', words: ['después', 'pies', 'vez', 'marqués'] },
  { match: /cuatro$/, suffix: 'atro', words: ['rastro', 'astro', 'teatro', 'claro'] },
  { match: /cinco$/, suffix: 'inco', words: ['brinco', 'sino', 'camino', 'vino'] },
  { match: /siete$/, suffix: 'ete', words: ['puente', 'frente', 'fuente', 'silente'] },
  { match: /ocho$/, suffix: 'ocho', words: ['noche', 'broche', 'coche', 'derroche'] },
  { match: /nueve$/, suffix: 'eve', words: ['nieve', 'llueve', 'breve', 'mueve'] },
  { match: /(cero|ero)$/, suffix: 'ero', words: ['sendero', 'lucero', 'primero', 'viajero'] },
  { match: /(mil|il)$/, suffix: 'il', words: ['abril', 'perfil', 'sutil', 'candil'] },
  { match: /(on|ón)$/, suffix: 'on', words: ['canción', 'corazón', 'razón', 'horizonte'] },
  { match: /(ente|anta|enta)$/, suffix: 'enta', words: ['lenta', 'tormenta', 'cuenta', 'viento'] },
  { match: /(ien|ién)$/, suffix: 'ien', words: ['también', 'vaivén', 'andén', 'bien'] },
]

/** Offers natural Spanish rhyming end-words for the final word of the Spanish chorus opening line. */
export function spanishRhymesFor(word: string): { suffix: string; words: readonly string[] } {
  const clean = stripAccent(word.toLowerCase())
  for (const entry of spanishRhymeBank) {
    if (entry.match.test(clean)) return { suffix: entry.suffix, words: entry.words }
  }
  return { suffix: clean.slice(-2) || 'ar', words: ['mar', 'cantar', 'sonar', 'andar'] }
}

/** Whether two Spanish words share a natural assonant/consonant rhyme ending. */
export function spanishWordsRhyme(a: string, b: string, suffix?: string): boolean {
  const ca = stripAccent(a.toLowerCase())
  const cb = stripAccent(b.toLowerCase())
  if (!ca || !cb || ca === cb) return false
  if (suffix && ca.endsWith(stripAccent(suffix))) return true
  if (ca.length >= 2 && cb.length >= 2 && ca.slice(-2) === cb.slice(-2)) return true
  const vowels = (w: string) => w.replace(/[^aeiou]/g, '').slice(-2)
  const va = vowels(ca)
  const vb = vowels(cb)
  return va.length >= 2 && va === vb
}

/** Timeless seed lyrics for the Song's Spanish lineage. */
export const firstSpanishLyrics: Lyrics = {
  chorus: [
    'Esta es la canción sin final, vez uno,',
    'sigue girando bajo la luna,',
    'si quieres oír el latido de este son,',
    'escucha el eco de nuestra canción...',
  ].join('\n'),
  firstVerse: [
    'La lluvia cae despacio sobre el cristal,',
    'un hilo fino de luz cruza el umbral,',
    'el aire guarda un viejo compás de sal,',
    'y el agua sueña con volver al canal.',
  ].join('\n'),
  secondVerse: [
    'Las sombras largas caminan por la pared,',
    'un viento tibio despierta la vieja red,',
    'suenan campanas lejanas sin tener sed,',
    'mientras el cielo se vuelve de azul y miel.',
  ].join('\n'),
  thirdVerse: [
    'Piedra tras piedra respira la quietud,',
    'el horizonte se abre en su lentitud,',
    'cada palabra regresa a su juventud,',
    'como una brisa que cruza la plenitud.',
  ].join('\n'),
  finalChorus: [
    'Bajo las ramas el humo se va a elevar,',
    'todas las horas aprenden a descansar,',
    'una chispa tranquila vuelve a brillar,',
    'y sigue vivo el murmullo sobre el mar.',
  ].join('\n'),
}
