import type { Show } from '../lib/types.js'

/**
 * The original ikuradio Show at ikurad.io: a lost receiver adrift in deep space,
 * singing across every genre and weather. Uses the global Mood pools and base UI.
 */
export const mainShow: Show = {
  id: 'main',
  site: 'ikuradio',
  host: 'ikurad.io',
  hosts: ['ikurad.io', 'www.ikurad.io'],
  tagline: 'A lost receiver, adrift online, still tuned to a song that never ends.',
  address: 'ikurad.io',
  lang: 'en',
  themeColor: '#05070b',
  archivePrefix: '',
  visuals: {
    scenes: [
      'cloud',
      'pillars',
      'sunrise',
      'early',
      'formation',
      'nebula',
      'atmosphere',
      'blackhole',
      'pulsar',
      'supercluster',
      'embergalaxy',
      'centaurus',
      'anomalous',
      'lion',
      'beacon',
      'darkmatter',
      'ghost',
      'einstein',
      'supernova',
      'ringed',
      'binary',
      'quasar',
      'comet',
    ],
    fonts: {
      display: 'Doto',
      lyrics: 'Doto',
      readout: 'Doto',
    },
    palette: {
      night: '#05070b',
      accent: '#ffb347',
      secondary: '#cfe6ff',
      text: '#ffffff',
    },
  },
}
