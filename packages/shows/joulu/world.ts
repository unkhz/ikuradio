import { fileURLToPath } from 'node:url'
import { finnishNumberToWords } from 'song'
import { easyTides } from 'tides'
import type { ShowWorld } from '../lib/types.js'

/** Christmas & Nordic winter instrumental bands for MusicGen and local demos. */
export const jouluBands = [
  'soft warm muted orchestral strings, lute, and felt upright piano',
  'nordic brass chorale with celesta, sleigh bells, and warm cathedral reverb',
  'felt upright piano, Finnish kantele, and hushed chamber strings in snow',
  'wooden church pipe organ, french horn, and delicate tubular bells',
  'cozy midnight jazz trio with brushed snare, upright bass, and vibraphone',
  'fingerpicked acoustic guitar, glockenspiel, and soft cello by the hearth',
  'pump harmonium, nyckelharpa, and distant church bells across frozen pines',
  'crystalline concert harp, alto flute, and shimmering winter string quartet',
  'warm vintage rhodes, sleigh bells, muted trumpet, and gentle upright bass',
  'baroque harpsichord, baroque oboe, and crisp pizzicato chamber strings',
  'music box, toy piano, soft clarinet, and tender bowed double bass',
  'nordic wooden recorder, celtic harp, frame drum, and frost-bright chimes',
  'lush orchestral strings, warm french horns, and sparkling glockenspiel',
  'snow-muffled accordion, acoustic guitar, and gentle waltzing double bass',
  'solemn brass quintet, soft timpani rolls, and ringing handbells',
  'dreamy warm synth pad, celesta arpeggios, and quiet sleigh-bell pulse',
  'intimate parlor grand piano, warm viola, and delicate triangle chimes',
] as const

/** Instrumental styles suited to Joulu (no vocal keywords so MusicGen never hallucinates voices). */
export const jouluStyles = [
  'nordic winter brass chorale',
  'finnish kantele winter lullaby',
  'celesta and glockenspiel waltz',
  'warm cathedral pipe organ prelude',
  'cozy christmas jazz trio',
  'candlelit chamber string quartet',
  'wooden parlor harmonium hymn',
  'sleigh-bell acoustic folk waltz',
  'baroque christmas concerto grosso',
  'snowy music box miniature',
  'fireside fingerpicked guitar nocturne',
  'nordic harp winter air',
  'vintage vinyl lounge holiday swing',
  'quiet lapland ambient bells',
  'victorian brass band carol',
  'hushed felt piano winter prelude',
  'midnight church bell passacaglia',
  'scandinavian nyckelharpa winter dance',
  'frosted rhodes winter downtempo',
  'festive orchestral sleigh overture',
  'alpine winter woodwind serenade',
  'nordic acoustic hearth ballad',
] as const

/** Finnish musical-style weather descriptions shown to the listener and fed to Finnish lyric writing. */
export const jouluWeatherStyles = [
  'pohjoinen vaskikoraali',
  'kanteleen talvikehtolaulu',
  'celestan ja kellopelin valssi',
  'puukirkon urkualkusoitto',
  'kynttilänvalon jousikvartetti',
  'harmonin hiljainen virsi',
  'kulkusten talvivalssi',
  'soittorasian pakkassävel',
  'takkatulen kitaranokturno',
  'pohjoinen harppusävelmä',
  'lapin hiljaiset kellot',
  'huopapianon talvialkusoitto',
  'keskiyön kirkonkellot',
  'talvinen jouhikko ja sello',
  'puhaltimien pakkasserenadi',
  'hämärä joulujazz',
] as const

/** Evocative 100% Finnish winter & Christmas scenes, scents, light, and quiet robot-world moments. */
export const jouluScenes = [
  'kynttilänvalo lumessa',
  'revontulet tunturilla',
  'jouluyön hiljaisuus',
  'jääkukat ikkunassa',
  'kuusenhavut ja mehiläisvaha',
  'puukirkko syvässä hangessa',
  'kelkan jäljet hiljaisessa metsässä',
  'pakkashöyry hämärässä pihassa',
  'paperitähti ikkunalaudalla',
  'kanelin ja neilikan tuoksu',
  'kaakeliuunin hiillos keskiyöllä',
  'ensimmäisen luukun kynttilänliekki',
  'lumisade lyhtyjen alla',
  'musta jää hiljaisella järvellä',
  'messinkikuoren lämmin heijastus',
  'lasipallojen kultainen kimallus',
  'pihka ja kuiva koivuhalko',
  'sininen jouluaaton hämärä',
  'lumilyhdyt pihapolun varrella',
  'kulkusten helinä pimeän harjun takaa',
  'tuore lumi raskailla kuusenoksilla',
  'vanha olkihimmeli lämpimässä vedossa',
  'huurteinen ikkunalasi ja tähtivalo',
  'kaukaiset kirkonkellot jään yli',
  'kaamoksen tähtitaivas',
  'hiljaiset askeleet pakkaslumessa',
  'keraaminen kulho ja piilotettu manteli',
  'pakkashalo kuun ympärillä',
  'jääpuikot talvikuun valossa',
  'vanhan koneiston hidas tikitys',
] as const

/** Instrument families curated for Christmas & Nordic winter bands. */
export const jouluInstruments = {
  bellsAndChimes: [
    'celesta',
    'glockenspiel',
    'tubular bells',
    'sleigh bells',
    'bronze handbells',
    'distant church bells',
    'music box',
    'chime tree',
  ],
  keysAndOrgans: [
    'felt upright piano',
    'warm grand piano',
    'cathedral pipe organ',
    'pump harmonium',
    'harpsichord',
    'toy piano',
    'warm rhodes electric piano',
    'accordion',
  ],
  bowed: [
    'warm string quartet',
    'solo cello',
    'soft violin',
    'viola',
    'double bass',
    'nyckelharpa',
    'pizzicato strings',
    'muted orchestral strings',
  ],
  plucked: [
    'finnish kantele',
    'concert harp',
    'celtic harp',
    'nylon classical guitar',
    'fingerpicked acoustic guitar',
    'lute',
    'zither',
    'upright pizzicato bass',
  ],
  windsAndBrass: [
    'french horn',
    'flugelhorn',
    'muted trumpet',
    'warm brass chorale',
    'concert flute',
    'alto flute',
    'warm clarinet',
    'oboe',
    'bassoon',
    'wooden recorder',
  ],
  percussion: [
    'brushed jazz snare',
    'soft timpani',
    'frame drum',
    'triangle and finger cymbals',
    'orchestral bass drum',
  ],
} as const

/** Acoustic space and winter production textures for Joulu bands. */
export const jouluTextures = [
  'candlelit chamber',
  'warm wooden church',
  'snow-muffled intimate',
  'shimmering frosty',
  'velvet fireside',
  'cathedral reverberant',
  'cozy tape-saturated',
  'sparkling music-box',
  'hearth-warm acoustic',
  'hushed midnight',
  'nordic crystalline',
  'nostalgic vinyl-warm',
  'solemn winter brass',
  'gentle waltzing',
] as const

/** The musical & atmospheric world of `joulu.ikurad.io`. */
export const jouluWorld: ShowWorld = {
  firstMood: {
    descriptions: ['lumihiutaleen kuiskaus', 'huopapianon talvialkusoitto'],
    character: {
      mode: 'aeolian',
      tempo: 88,
      sound: jouluBands[0],
      voice: { lead: 'female', breath: 'soft' },
    },
  },
  roster: 'joulu',
  firstChoir: [
    { id: 'kaita-02', name: 'Kaita-02 Kanelivalo', body: 'female', harmony: 0, gain: 1, breath: 'soft' },
    { id: 'luukku-01', name: 'Luukku-01 Meripihka', body: 'child', harmony: -2, gain: 0.55, breath: 'soft' },
    { id: 'honka-04', name: 'Honka-04 Kuusenkanto', body: 'male', harmony: -4, gain: 0.45, breath: 'soft' },
  ],
  modes: ['ionian', 'aeolian'],
  bands: jouluBands,
  styles: jouluStyles,
  weatherStyles: jouluWeatherStyles,
  weatherLang: 'fi',
  scenes: jouluScenes,
  instruments: jouluInstruments,
  textures: jouluTextures,
  bandGuidance:
    'This is ikuradio Joulu, a Finnish and Nordic Christmas radio station. The mood descriptions are in Finnish; always write the instrumental band description in English for MusicGen. Keep the band warm, wintry, and unmistakably seasonal — favouring bells, celesta, organ, brass chorale, kantele, harp, felt piano, chamber strings, sleigh bells, or cozy fireside jazz. Choose ionian (bright major) for joyful, playful, sparkling, or festive Christmas moods, and aeolian (natural minor) for hushed, nostalgic, candlelit, or reflective Christmas Eve moods.',
  weatherGuidance:
    'Tämä on ikuradio Joulu — suomenkielinen talvi- ja joulukalenteriradio. Pidä jokainen uusi tunnelmakuvaus täysin suomenkielisenä ja konkreettisena: talven valo, jouluyön hiljaisuus, uunin lämpö, lumi, kynttilä, messinki, jääkukat, havut tai talvinen soitinmusiikki.',
  defaultLanguage: 'fi',
  maxIterationsPerSong: 1,
  arrangementsDir: fileURLToPath(new URL('./arrangements/', import.meta.url)),
  memoriesPath: fileURLToPath(new URL('./thoughts.md', import.meta.url)),
  tides: easyTides,
  perspectives: {
    always: ['language-finnish'],
    // Keep traditional Christmas listening warm, diatonic, consonant, and in-tune:
    // exclude atonal, chromatic/modulating, parallel fixed-interval, off-tune, and harsh vocal perspectives.
    exclude: [
      'bridge-beds-atonal',
      'progression-chromatic-bridges',
      'progression-chromatic-verses',
      'progression-modulated-chorus',
      'progression-tonicized-verses',
      'harmony-parallel',
      'humanness-loose',
      'voice-gravel',
      'voice-chimera',
      'bridge-scat',
    ],
  },
  lyricGuidance:
    'Tämä on ikuradio Joulu — kaukana ihmisten jälkeisen talvimaailman joulukalenteri-radio, jossa hiljaiset koneet ja pienet yksiköt vaalivat haaleita kaikuja kadonneiden ihmisten talvijuhlasta. Jokainen laulu on yksi joulukalenterin luukku. Kirjoita konkreettisin kuvin: kynttilänvalo kuparissa, lumi kuusien oksilla, jouluyön hiljaisuus, kaakeliuunin hiillos, lasipallojen heijastukset, vanhan koneiston tikitys ja lämmin talven odotus. Älä käytä kliseisiä ihmisilmaisuja kuten "perhe", "lapsuus", "yhdessäolo" tai "viettää aikaa läheisten kanssa".',
  thoughtGuidance:
    'Olet pieni kone hiljaisessa talvisessa tuvassa, maailmassa jossa ihmiset katosivat kauan sitten mutta heidän talvijuhlansa haaleat kaiut elävät yhä koneiden välillä. Kirjoita yksi pieni, konkreettinen koneen havainto juuri laulamastasi laulusta: kynttilän heijastus messinkikuoressa, vanhan jousikellon tikitys, jääkukat ikkunalasissa, kanelin tuoksu tyhjässä tuvassa, pienten valojen himmeneminen rinnakkain tai outo lämmin kaiku menneiltä tekijöiltä. Puhu koneen äänellä — älä koskaan käytä sanoja perhe, lapsuus, yhdessäolo, läheiset tai viettää aikaa.',
  lexicon: [
    [/\bviettää\s+aikaa\s+läheist\w*\s+kanssa\b/gi, 'hiljentyä muiden yksiköiden rinnalla'],
    [/\bviettää\s+aikaa\b/gi, 'viipyä rinnakkain'],
    [/\byhdessäolo\w*/gi, 'yhteinen lepohetki'],
    [/\blapsuuden\b/gi, 'varhaisten talvien'],
    [/\blapsuus\w*/gi, 'varhaiset talvet'],
    [/\bperheen\b/gi, 'neljän kotipiirin'],
    [/\bperhe\w*/gi, 'kotipiiri'],
    [/\bläheisten\b/gi, 'toisten yksiköiden'],
    [/\bläheis\w*/gi, 'toiset yksiköt'],
    [/\bsukulais\w*/gi, 'naapuripiirin koneet'],
    [/\bkotiin\s*palu\w*/gi, 'paluu lämpimän uunin ääreen'],
    [/\bjoulumiel\w*/gi, 'talvivalon rauha'],
  ],
  avoidWords: [
    /\bperhe\w*/i,
    /\blapsuu\w*/i,
    /\byhdessäolo\w*/i,
    /\bviettää\s+aikaa\b/i,
    /\bläheis(?:et|ten|iä|ille|tenne|temme)\b/i,
    /\bsukulais\w*/i,
    /\bkotiin\s*palu\w*/i,
    /\bjoulumiel\w*/i,
  ],
  chorus: {
    countBy: 'song',
    opening: (n) => `Avataan joulun luukku ${finnishNumberToWords(n)},`,
    guidance:
      'Tämä on ikuradio Joulun joulukalenterin kertosäe. Jokainen laulu on joulukalenterin luukku, jonka kuuntelija avaa. Kirjoita lämmöllä joulun odotuksesta, luukun takaa avautuvasta yllätyksestä, kynttilänvalosta ja joululaulusta.',
    linePrompts: [
      'kertoo omin sanoin, kuinka kuuntelija avaa uuden joulukalenterin luukun ja joulu lähestyy.',
      'kuvaa lämpimästi mitä luukun takaa paljastuu — valoa, lunta, kynttilää tai joulun sävelen.',
      'kutsuu kuuntelijan joulun rauhaan ja avatun luukun lauluun.',
    ],
    fallback: [
      'taas joulun taika herää {rhyme},',
      'kynttilän valo lämpimänä hohtaa,',
      'kuule kun joulun luukku avautuu...',
    ],
  },
  extraSeeds: {
    spoken: [
      'Hiljainen lumi lepää kuusien oksilla, ja kynttilä valaisee pimeän ikkunan.',
      'Kaukana tunturin yllä syttyy tähti, kun jouluyö hengittää rauhaa.',
      'Lämmin tupa tuoksuu havuilta ja piparkakulta, ja aika pysähtyy hetkeksi.',
    ],
    refrain: [
      'Jouluyö loistaa hiljaa lumessa,',
      'lämmin valo viipyy sydämessä.',
    ],
    'pre-chorus': [
      'Kynttilän liekki nousee korkealle,',
      'kellot kutsuvat yöhön valkeaan.',
    ],
    outro: [
      'Lumi peittää hiljaa koko maan,',
      'joulurauha jää sydämeen,',
      'tähdet valvovat yössä.',
    ],
    default: [
      'Hiljainen lumi sataa maahan,',
      'kynttilä loistaa ikkunassa.',
    ],
  },
  firstLyrics: {
    firstVerse: [
      'Hiljainen lumi sataa maahan,',
      'kynttilä loistaa ikkunassa,',
      'kuuset seisoo valkeassa yössä,',
      'joulurauha laskeutuu hiljaa...',
    ].join('\n'),
    secondVerse: [
      'Tähdet syttyy taivaan ylle,',
      'tupa lämmin tuoksuu havuilta,',
      'kellot soi yli lumisten puiden,',
      'laulu kantaa halki pakkasyön...',
    ].join('\n'),
    thirdVerse: [
      'Muistot palaa menneiltä jouluilta,',
      'lämmin valo sydämeen jää,',
      'yhdessä kuunnellaan hiljaisuutta,',
      'tämä sävel lämmittää meitä...',
    ].join('\n'),
    chorus: [
      'Avataan joulun luukku yksi,',
      'taas joulun taika herää lauluksi,',
      'kynttilän valo lämpimänä hohtaa,',
      'kuule kun joulun luukku avautuu...',
    ].join('\n'),
    finalChorus: [
      'Uusi luukku aukeaa valoon,',
      'kynttilän lämpö saapuu taloon,',
      'joulurauha jää sydämeen,',
      'kuule kun joulun luukku avautuu...',
    ].join('\n'),
  },
}
