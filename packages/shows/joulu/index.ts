import type { Show } from '../lib/types.js'
import { jouluDemoSessions } from './demo.js'
import { jouluWorld } from './world.js'

export { jouluBands, jouluInstruments, jouluScenes, jouluStyles, jouluTextures, jouluWorld } from './world.js'
export { jouluDemoSessions } from './demo.js'

/**
 * ikuradio · joulu (`joulu.ikurad.io`): a Finnish & Nordic Christmas radio Show.
 * Separate visual UI (`packages/ui/shows/joulu/`), curated Christmas bands and
 * winter weather, isolated archive prefix (`shows/joulu/`), and offline demo mode.
 */
export const jouluShow: Show = {
  id: 'joulu',
  site: 'ikuradio · joulu',
  host: 'joulu.ikurad.io',
  hosts: ['joulu.ikurad.io', 'joulu.localhost', 'joulu.127.0.0.1'],
  tagline: 'A winter receiver tuned to endless Nordic Christmas songs, drifting through candlelight, northern lights, and snow.',
  address: 'joulu.ikurad.io',
  lang: 'fi',
  themeColor: '#071412',
  archivePrefix: 'shows/joulu/',
  ui: 'joulu',
  world: jouluWorld,
  visuals: {
    scenes: ['forest', 'window', 'stove', 'aurora', 'starlight', 'bokeh', 'kaamos', 'halo', 'embers', 'steam', 'drift', 'blackice'],
    fonts: {
      display: 'Baskerville / Palatino Holiday Serif',
      lyrics: 'Iowan Old Style / Palatino Editorial Serif',
      readout: 'Doto Dot-Matrix',
    },
    palette: {
      night: '#071412',
      accent: '#f5c469',
      secondary: '#d94c4c',
      text: '#fbf5e8',
    },
  },
  demo: {
    sessions: jouluDemoSessions,
    port: 4173,
  },
}
