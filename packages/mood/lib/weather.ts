// What a Mood can be made of: both as fallback when the mind cannot choose and
// as creative sparks offered to the mind when forecasting the next weather.
// Some of these are musical styles, some are moods, scenes, objects, or moments
// in time, and the song does not tell them apart. A Mood is a few of them
// blended, and it changes one at a time.
//
// Each entry carries a short, intentional description that serves two roles:
// it guides the mind with concrete sonic and sensory detail when composing a
// Song, and it gives that mood's Frequency an evergreen OpenGraph description.
//
// The first seven scenes were the moods of the song's words in 2023. The two
// chamber descriptions were the prompts its music was generated from.

export type WeatherEntry = {
  readonly label: string
  readonly promo: string
}

/** Musical styles, genres, traditions, and ensemble idioms across eras and geographies. */
export const musicalStyleEntries = [
  // what the song sounded like in 2023
  {
    label: 'romantic chamber music with violin and cello',
    promo: 'Romantic chamber music with violin and cello weaves expressive bowed strings, warm woody resonance, and intimate parlor dynamics.',
  },
  {
    label: 'symphony orchestra with violin soloist',
    promo: 'Symphony orchestra with violin soloist pairs a soaring solo violin against sweeping strings, brass swells, and deep concert-hall acoustics.',
  },
  // classic & original styles
  {
    label: '70s psychedelic funk',
    promo: '70s psychedelic funk layers wah-guitar grooves, rubbery fuzz bass, clavinet stabs, and swirling phase-shifted drums.',
  },
  {
    label: 'piano ballad',
    promo: 'Piano ballad centers on unhurried acoustic piano chords, tender voicings, and wide breathing space around the voice.',
  },
  {
    label: 'gregorian chant',
    promo: 'Gregorian chant moves in solemn, unhurried modal lines echoing through high stone arches and candlelit stillness.',
  },
  {
    label: 'dub',
    promo: 'Dub strips rhythm down to cavernous sub-bass, spring-reverb snare echoes, and ghostly tape-delay trails drifting in and out of the mix.',
  },
  {
    label: 'lullaby',
    promo: 'Lullaby rocks gently in soft, cradling pulses with delicate plucked tones and quiet nighttime warmth.',
  },
  {
    label: 'sea shanty',
    promo: 'Sea shanty heaves with salt-aired call-and-response cadence, concertina drone, and steady deck-stomping pulse.',
  },
  {
    label: 'krautrock',
    promo: 'Krautrock locks into hypnotic motorik drums, pulsing analog synthesizers, and trance-like Autobahn momentum.',
  },
  {
    label: 'funeral march',
    promo: 'Funeral march paces with solemn muffled snare, dark low brass, and heavy processional chords.',
  },
  {
    label: 'bossa nova',
    promo: 'Bossa nova glides on nylon-string syncopation, hushed brushed snare, and warm, sunlit seventh chords.',
  },
  {
    label: 'music box',
    promo: 'Music box chimes with delicate metallic tines, clockwork arpeggios, and fragile attic nostalgia.',
  },
  {
    label: 'cathedral organ',
    promo: 'Cathedral organ fills vast stone vaults with booming pedal pipes, shimmering reed stops, and long decaying resonance.',
  },
  {
    label: 'desert blues',
    promo: 'Desert blues carries dusty, hypnotic pentatonic guitar riffs, sun-baked stillness, and trance-like Saharan pulse.',
  },
  {
    label: 'synthwave',
    promo: 'Synthwave glows with retro analog brass pads, pulsing arpeggiated basslines, and neon-lit gated reverb drums.',
  },
  {
    label: 'barbershop quartet',
    promo: 'Barbershop quartet rings with tight, close-voiced acoustic harmony, swooping chromatic tags, and warm parlor blend.',
  },
  {
    label: 'nursery rhyme',
    promo: 'Nursery rhyme bounces with simple storybook intervals, toy-like percussion, and crisp, sing-song cadence.',
  },
  // groove, soul, funk, jazz & dance traditions
  {
    label: 'afrobeat',
    promo: 'Afrobeat interlocks polyrhythmic percussion, crisp chicken-scratch guitar, punchy brass riffs, and relentless hypnotic groove.',
  },
  {
    label: 'ethiopian jazz',
    promo: 'Ethiopian jazz blends Addis Ababa pentatonic horns, warm electric organ, and hypnotic swung percussion in dusk-lit minor modes.',
  },
  {
    label: 'west african highlife',
    promo: 'West African highlife sparkles with bright cascading electric guitar lines, buoyant brass, and sunlit palm-wine syncopation.',
  },
  {
    label: 'cumbia',
    promo: 'Cumbia sways on shuffling güiro scrape, accordion melodies, resonant hand drums, and warm tropical bass.',
  },
  {
    label: 'samba',
    promo: 'Samba bursts with surdo heartbeat, crisp tamborim patterns, cavaquinho strums, and joyous street-parade swing.',
  },
  {
    label: 'brazilian choro',
    promo: 'Brazilian choro dances with nimble mandolin and seven-string guitar counterpoint, pandeiro shimmer, and bittersweet salon wit.',
  },
  {
    label: 'cuban son',
    promo: 'Cuban son locks tres guitar montunos, clave pulse, upright tumbao bass, and warm muted trumpet in Havana night air.',
  },
  {
    label: 'bolero',
    promo: 'Bolero lingers in slow romantic twilight with nylon guitars, gentle maracas, and velvety brass sighs.',
  },
  {
    label: 'roots reggae',
    promo: 'Roots reggae leans deep into one-drop drums, heavy round basslines, offbeat organ skank, and warm Kingston tape saturation.',
  },
  {
    label: 'rocksteady',
    promo: 'Rocksteady slows the island groove to a soulful strut with melodic electric bass, crisp guitar chop, and sweet horn harmonies.',
  },
  {
    label: 'jamaican ska',
    promo: 'Jamaican ska kicks with brisk offbeat piano and guitar upstrokes, walking bass, and jubilant trombone and sax lines.',
  },
  {
    label: 'calypso',
    promo: 'Calypso tells stories over ringing steelpan melodies, shuffling acoustic rhythm, and breezy island brass.',
  },
  {
    label: 'soul jazz',
    promo: 'Soul jazz brings gospel-inflected Hammond organ, earthy blues phrasing, and a tight, swinging backbeat.',
  },
  {
    label: 'hard bop',
    promo: 'Hard bop drives with fiery tenor sax and trumpet lines, crisp ride-cymbal swing, and gritty blues-rooted piano comping.',
  },
  {
    label: 'cool jazz',
    promo: 'Cool jazz drifts through understated brushed drums, velvety muted brass, and smoky, relaxed West Coast restraint.',
  },
  {
    label: 'modal jazz',
    promo: 'Modal jazz lingers over spacious, suspended scales and patient basslines, trading rapid chord changes for nocturnal atmosphere.',
  },
  {
    label: 'spiritual jazz',
    promo: 'Spiritual jazz ascends on modal saxophone cries, shimmering harp, resonant upright bass, and meditative percussion.',
  },
  {
    label: 'acid jazz',
    promo: 'Acid jazz fuses crisp breakbeats, bubbling Fender Rhodes electric piano, funky bass, and slick late-night horn stabs.',
  },
  {
    label: 'neo-soul',
    promo: 'Neo-soul melts into laid-back behind-the-beat drums, lush electric piano voicings, and warm analog sub-bass.',
  },
  {
    label: 'northern soul',
    promo: 'Northern soul races on four-on-the-floor tambourine drive, soaring brass fanfares, and urgent dancehall heartache.',
  },
  {
    label: 'space disco',
    promo: 'Space disco launches sleek octave synth basslines, sweeping cosmic strings, and laser-lit four-on-the-floor shimmer.',
  },
  {
    label: 'italo disco',
    promo: 'Italo disco pulses with earnest analog synth hooks, crisp drum-machine claps, and bittersweet midnight-arcade glow.',
  },
  {
    label: 'cosmic disco',
    promo: 'Cosmic disco slows the mirrorball to a hypnotic chug of phased arpeggios, dubby percussion, and deep celestial pads.',
  },
  {
    label: 'balearic beat',
    promo: 'Balearic beat eases into sunset percussion, sun-bleached acoustic guitars, dreamy synth washes, and coastal calm.',
  },
  {
    label: 'electro-swing',
    promo: 'Electro-swing collides crackling vintage brass riffs and upright bass with crisp electronic kicks and chopped jazz bounce.',
  },
  {
    label: 'gypsy jazz',
    promo: 'Gypsy jazz sparks with acoustic la pompe rhythm guitars, agile violin flourishes, and smoky Parisian caravan swing.',
  },
  {
    label: 'ragtime',
    promo: 'Ragtime struts with jaunty syncopated parlor piano, steady stride bass, and bright turn-of-the-century charm.',
  },
  // rock, folk, roots & regional traditions
  {
    label: 'motorik rock',
    promo: 'Motorik rock locks into an unbroken four-beat drum highway under chiming, distorted guitars and steady forward horizon.',
  },
  {
    label: 'shoegaze',
    promo: 'Shoegaze submerges melody beneath billowing walls of reverb-drenched guitars, glide-tremolo haze, and soft subterranean pulse.',
  },
  {
    label: 'dream pop',
    promo: 'Dream pop floats on chorus-washed guitars, luminous synth mist, and weightless twilight longing.',
  },
  {
    label: 'post-punk',
    promo: 'Post-punk cuts with taut, treble-forward basslines, angular jagged guitar, and stark, reverberant snare.',
  },
  {
    label: 'coldwave',
    promo: 'Coldwave pares sound down to icy drum machines, austere bass synths, and bleak monochrome room echo.',
  },
  {
    label: 'darkwave',
    promo: 'Darkwave wraps brooding minor-key synthesizers, cavernous bass, and nocturnal drum pulses in gothic velvet.',
  },
  {
    label: 'post-rock',
    promo: 'Post-rock builds patiently from fragile tremolo-picked guitars and glockenspiel chimes into towering cinematic crescendos.',
  },
  {
    label: 'math rock',
    promo: 'Math rock weaves crisp tapping guitars, shifting asymmetric accents, and tight interlocking percussion.',
  },
  {
    label: 'noise rock',
    promo: 'Noise rock grinds with raw amplifier feedback, abrasive distorted chords, and pounding industrial momentum.',
  },
  {
    label: 'stoner doom',
    promo: 'Stoner doom crawls under seismic fuzz-drenched riffs, detuned bass weight, and slow, cavernous cymbal crash.',
  },
  {
    label: 'delta blues',
    promo: 'Delta blues resonates with raw slide resonator guitar, foot-stomped porch pulse, and dusty Mississippi grit.',
  },
  {
    label: 'appalachian folk',
    promo: 'Appalachian folk plucks clawhammer banjo, lonesome mountain fiddle, and hollow-body acoustic timber in open modal tunings.',
  },
  {
    label: 'celtic slow air',
    promo: 'Celtic slow air breathes with wistful uilleann pipes, low whistle, and unhurried harp swells over misty headlands.',
  },
  {
    label: 'nordic kulning folk',
    promo: 'Nordic kulning folk calls across spruce valleys with bowed nyckelharpa, birch-bark horn, and crisp northern resonance.',
  },
  {
    label: 'breton dance tune',
    promo: 'Breton dance tune whirls with reedy bombarde, driving frame drum, and insistent circular Celtic-French cadence.',
  },
  {
    label: 'klezmer',
    promo: 'Klezmer laughs and weeps through wailing clarinet bends, accordion bellows, and brisk Eastern European wedding pulse.',
  },
  {
    label: 'balkan brass',
    promo: 'Balkan brass erupts with exuberant trumpets, rumbling tuba basslines, and dizzying tapan drum rhythms.',
  },
  {
    label: 'greek rembetiko',
    promo: 'Greek rembetiko plucks metallic bouzouki tremolos and baglamas rhythms steeped in harbor tavern melancholy.',
  },
  {
    label: 'portuguese fado',
    promo: 'Portuguese fado aches with crystalline twelve-string guitarra portuguesa arpeggios and quiet Lisbon saudade.',
  },
  {
    label: 'flamenco',
    promo: 'Flamenco strikes with fiery rasgueado nylon guitar, crisp handclaps, cajón snap, and proud Andalusian Phrygian drama.',
  },
  {
    label: 'argentine tango',
    promo: 'Argentine tango breathes through dramatic bandoneón swells, sharp staccato violin cuts, and smoldering Buenos Aires stride.',
  },
  {
    label: 'milonga',
    promo: 'Milonga steps lightly over syncopated habanera guitar patterns and nimble bandoneón turns.',
  },
  {
    label: 'bluegrass',
    promo: 'Bluegrass races with high-lonesome banjo rolls, crisp mandolin chops, flatpicked guitar, and galloping upright bass.',
  },
  {
    label: 'zydeco',
    promo: 'Zydeco bounces on pumping button accordion, scraping metal rubboard, and joyful Louisiana bayou shuffle.',
  },
  {
    label: 'cajun waltz',
    promo: 'Cajun waltz sways in warm three-quarter time with weeping fiddle double-stops and bittersweet diatonic accordion.',
  },
  {
    label: 'murder ballad',
    promo: 'Murder ballad treads slowly over stark minor guitar picking, dark bowed upright bass, and grim storytelling stillness.',
  },
  {
    label: 'medieval troubadour',
    promo: 'Medieval troubadour strums wooden lute, bowed vielle, and soft frame drum along dusty stone roads.',
  },
  {
    label: 'renaissance madrigal',
    promo: 'Renaissance madrigal weaves bright contrapuntal plucked strings, recorder consorts, and courtly modal harmony.',
  },
  {
    label: 'polka',
    promo: 'Polka hops with brisk oom-pah tuba and accordion cheer, crisp snare bounce, and bright village brass.',
  },
  {
    label: 'mariachi',
    promo: 'Mariachi rings with proud twin trumpets, sweeping violins, deep guitarrón bass, and vigorous vihuela strums.',
  },
  {
    label: 'andean sikuri',
    promo: 'Andean sikuri trades breathy interlocking panpipe phrases over charango shimmer and deep bombo highland drums.',
  },
  {
    label: 'scottish pibroch',
    promo: 'Scottish pibroch unfolds solemn highland bagpipe variations over an unbroken, wind-swept reed drone.',
  },
  {
    label: 'alpine yodel waltz',
    promo: 'Alpine yodel waltz lilts through crisp zither plucks, bright brass, and mountain-meadow three-quarter sway.',
  },
  // world modal, trance & court traditions
  {
    label: 'javanese gamelan',
    promo: 'Javanese gamelan shimmers with bronze metallophones, deep hanging gongs, and serene interlocking Javanese court cycles.',
  },
  {
    label: 'balinese gamelan',
    promo: 'Balinese gamelan flashes with shimmering paired bronze keys, interlocking kotekan bursts, and explosive ceremonial drums.',
  },
  {
    label: 'hindustani raga',
    promo: 'Hindustani raga blooms patiently over resonant tanpura drone, bending sitar or sarangi phrases, and intricate tabla cycles.',
  },
  {
    label: 'carnatic kriti',
    promo: 'Carnatic kriti weaves crisp South Indian melodic ornaments, mridangam drum architecture, and radiant drone resonance.',
  },
  {
    label: 'west african kora griot',
    promo: 'West African kora griot cascades with twenty-one-string harp-lute ripples, woody balafon warmth, and timeless storyteller poise.',
  },
  {
    label: 'gnawa trance',
    promo: 'Gnawa trance pulses with buzzing deep guembri bass lute, clattering iron qraqeb castanets, and hypnotic Moroccan night rhythm.',
  },
  {
    label: 'anatolian psychedelia',
    promo: 'Anatolian psychedelia electrifies Anatolian bağlama riffs with fuzz pedals, swirling organ, and heavy Turkish groove.',
  },
  {
    label: 'persian classical dastgah',
    promo: 'Persian classical dastgah traces delicate tar, setar, and ney flute ornaments over contemplative modal mystery.',
  },
  {
    label: 'arabic maqam taqsim',
    promo: 'Arabic maqam taqsim improvises resonant oud and qanun lines rich with microtonal inflection and desert-night poise.',
  },
  {
    label: 'japanese koto court music',
    promo: 'Japanese koto court music spaces silk-string plucks, breathy shakuhachi wind, and ceremonial silence with quiet precision.',
  },
  {
    label: 'okinawan sanshin folk',
    promo: 'Okinawan sanshin folk rings with bright snakeskin lute plucks, island pentatonic cheer, and soft hand-drum sway.',
  },
  {
    label: 'tuvan throat drone',
    promo: 'Tuvan throat drone resonates with deep steppe overtones, bowed igil horsehair strings, and vast open grassland air.',
  },
  {
    label: 'georgian polyphony',
    promo: 'Georgian polyphony stacks bold, resonant mountain harmonies and astringent open intervals steeped in ancient feast-table gravity.',
  },
  {
    label: 'qawwali devotional',
    promo: 'Qawwali devotional surges on pumping harmonium, ecstatic handclaps, and accelerating tabla devotion.',
  },
  {
    label: 'rai groove',
    promo: 'Rai groove fuses North African reed melodies, slinky synth riffs, and punchy Oran darbuka-and-drum-machine bounce.',
  },
  // classical, chamber, choral & intimate miniatures
  {
    label: 'baroque harpsichord fugue',
    promo: 'Baroque harpsichord fugue intertwines crisp plucked contrapuntal lines, precise ornament, and clockwork architectural poise.',
  },
  {
    label: 'minimalist marimba pulse',
    promo: 'Minimalist marimba pulse ripples through interlocking wooden mallet patterns that shift gradually like light across water.',
  },
  {
    label: 'impressionist piano prelude',
    promo: 'Impressionist piano prelude suspends pearlescent pedal harmonies, whole-tone ripples, and watercolor twilight resonance.',
  },
  {
    label: 'sacred harp choir',
    promo: 'Sacred harp choir rings with stark, hollow open fifths, vigorous shape-note timber, and raw wooden-meetinghouse resonance.',
  },
  {
    label: 'string octet',
    promo: 'String octet swells with rich double-quartet counterpoint, resonant rosin warmth, and symphonic chamber sweep.',
  },
  {
    label: 'brass chorale',
    promo: 'Brass chorale glows with noble French horns, trombones, and mellow trumpets moving in solemn cathedral harmony.',
  },
  {
    label: 'woodwind quintet',
    promo: 'Woodwind quintet converses through airy flute, reedy oboe, warm clarinet, bassoon, and horn in nimble chamber interplay.',
  },
  {
    label: 'toy piano miniature',
    promo: 'Toy piano miniature tinkles with slightly detuned metal rods, intimate wooden clack, and bittersweet miniature charm.',
  },
  {
    label: 'nocturne',
    promo: 'Nocturne drifts through velvet night-piece phrasing, delicate singing melodies, and quiet moonlit stillness.',
  },
  {
    label: 'chamber jazz',
    promo: 'Chamber jazz pairs acoustic jazz phrasing with classical intimacy — unhurried strings, woodwinds, and quiet room resonance.',
  },
  {
    label: 'passacaglia',
    promo: 'Passacaglia builds dignified variations over a repeating, inexorable bass figure that anchors every rising turn.',
  },
  {
    label: 'sarabande',
    promo: 'Sarabande moves in stately slow triple time, leaning heavily on the second beat with grave Baroque elegance.',
  },
  {
    label: 'pavane',
    promo: 'Pavane glides in measured courtly procession with hushed strings, gentle harp, and dignified archaic poise.',
  },
  {
    label: 'harp concerto',
    promo: 'Harp concerto cascades with luminous plucked arpeggios floating over warm orchestral string beds.',
  },
  // electronic, ambient, dub & experimental
  {
    label: 'berlin school arpeggios',
    promo: 'Berlin school arpeggios are hypnotic, interlocking analog-synthesizer sequences pulsing over slow cosmic pads and warm tape delay.',
  },
  {
    label: 'ambient techno',
    promo: 'Ambient techno pairs soft, deep four-on-the-floor pulse with billowing glacial pads and subtle echoing percussion.',
  },
  {
    label: 'dub techno',
    promo: 'Dub techno submerges minor synth chords in endless cavernous tape echo, vinyl crackle, and steady hypnotic sub-bass.',
  },
  {
    label: 'glitch idm',
    promo: 'Glitch IDM fractures crystalline synth melodies across skittering micro-percussion, bit-crushed clicks, and intricate digital pulse.',
  },
  {
    label: 'downtempo trip-hop',
    promo: 'Downtempo trip-hop slouches over dusty vinyl breakbeats, heavy moody bass, and smoky late-night cinema textures.',
  },
  {
    label: 'cassette tape ambient',
    promo: 'Cassette tape ambient blurs warm synth drones through gentle wow-and-flutter, magnetic hiss, and faded memory.',
  },
  {
    label: 'vaporwave',
    promo: 'Vaporwave slows glossy retro electric piano and mall-lounge sax into nostalgic, reverb-soaked pastel drift.',
  },
  {
    label: 'acid house',
    promo: 'Acid house squelches with resonant 303 basslines, crisp 909 hi-hats, and relentless late-night warehouse pulse.',
  },
  {
    label: 'breakbeat jungle',
    promo: 'Breakbeat jungle slices rapid rolling drum breaks over cavernous rolling sub-bass and luminous ambient pads.',
  },
  {
    label: 'tape loop minimalism',
    promo: 'Tape loop minimalism lets asynchronous magnetic loops slowly drift out of phase, revealing quiet shifting harmonies.',
  },
  {
    label: 'microsound drone',
    promo: 'Microsound drone suspends microscopic tonal grains, faint sine beats, and delicate static in near-weightless space.',
  },
  {
    label: '8-bit chiptune',
    promo: '8-bit chiptune gleams with punchy square-wave leads, rapid arpeggiated chords, triangle bass, and vintage console sparkle.',
  },
  {
    label: 'industrial percussion',
    promo: 'Industrial percussion hammers clanging sheet metal, resonant steel pipes, and relentless mechanical factory rhythm.',
  },
  {
    label: 'fourth world ambient',
    promo: 'Fourth world ambient blurs breathy acoustic winds and hand drums with misty electronic processing from an imaginary geography.',
  },
  {
    label: 'electro-acoustic collage',
    promo: 'Electro-acoustic collage stitches chamber instruments, field recordings, and resonant tape fragments into surreal soundscapes.',
  },
  {
    label: 'cosmic modular synth',
    promo: 'Cosmic modular synth patches evolving analog oscillators, self-generating ripples, and deep starfield sweeps.',
  },
  // post-10k specialties: theremin, musical saw, glockenspiel, kantele, brass & nocturnal chamber worlds
  {
    label: 'theremin nocturne',
    promo: 'Theremin nocturne floats eerie, vocal sine-wave portamento over hushed velvet harmonies and late-night hall air.',
  },
  {
    label: 'musical saw elegy',
    promo: 'Musical saw elegy bows trembling, ghostly steel vibrato that glides across slow, wistful minor chords like distant winter wind.',
  },
  {
    label: 'glockenspiel clockwork',
    promo: 'Glockenspiel clockwork chimes crisp crystalline bell figures interlocked with delicate wooden ticking and bright celesta sparkle.',
  },
  {
    label: 'concert kantele resonance',
    promo: 'Concert kantele resonance lets long, shimmering Nordic steel-string overtones bloom into deep, harp-like harmonic clouds.',
  },
  {
    label: 'nordic brass ensemble',
    promo: 'Nordic brass ensemble swells with warm French horns, muted trumpets, euphoniums, and deep tuba breathing across cold clear air.',
  },
  {
    label: 'alpine horn chorale',
    promo: 'Alpine horn chorale calls across wide valley acoustics in pure natural overtones, solemn brass fifths, and slow echoing decay.',
  },
  {
    label: 'balkan brass band',
    promo: 'Balkan brass band erupts with blazing trumpets, roaring helicon tuba basslines, driving tapan drum, and joyous asymmetric dances.',
  },
  {
    label: 'dub brass echo',
    promo: 'Dub brass echo sends smoky muted trombones and flugelhorns cascading through warm spring reverb and deep, unhurried bass.',
  },
  {
    label: 'tango nuevo',
    promo: 'Tango nuevo cuts sharp bandoneon syncopations against percussive bowed strings, dramatic pauses, and midnight Buenos Aires tension.',
  },
  {
    label: 'sacred minimalism',
    promo: 'Sacred minimalism suspends luminous tintinnabuli triads, slow bowed strings, and bell-like resonance in timeless cathedral stillness.',
  },
  {
    label: 'spectral ambient',
    promo: 'Spectral ambient melts orchestral overtones, shimmering brass harmonics, and bowed metal into one slowly breathing acoustic cloud.',
  },
  {
    label: 'fado nocturne',
    promo: 'Fado nocturne weaves twelve-string Portuguese guitar filigree around bittersweet minor cadences and quiet coastal longing.',
  },
  {
    label: 'desert krautrock',
    promo: 'Desert krautrock locks dry motorik percussion with sun-baked baritone guitar, dusty organ drones, and shimmering heat-haze synths.',
  },
  {
    label: 'baroque synth fugue',
    promo: 'Baroque synth fugue braids crisp contrapuntal lines across vintage analog oscillators, harpsichord plucks, and disciplined geometric pulse.',
  },
  {
    label: 'nordic chamber folk',
    promo: 'Nordic chamber folk pairs nyckelharpa, concert kantele, cello, and wooden flute in luminous, austere northern twilight.',
  },
  {
    label: 'glass harmonica trance',
    promo: 'Glass harmonica trance spins wet crystal bowls into pure, hypnotic beating overtones that hang weightlessly in still air.',
  },
  {
    label: 'prepared piano study',
    promo: 'Prepared piano study turns felted hammers, muted strings, and metallic bolts into an intimate miniature percussion orchestra.',
  },
  {
    label: 'velvet lounge vibraphone',
    promo: 'Velvet lounge vibraphone shimmers with slow motor-driven metallic tremolo, upright bass walks, and brushed midnight snare.',
  },
] as const satisfies readonly WeatherEntry[]

/** Moods, scenes, physical worlds, textures, objects, and moments in time. */
export const moodSceneEntries = [
  // what the song sang about in 2023
  {
    label: 'eternity',
    promo: 'Eternity looks out past every human clock — an unbroken horizon where the song keeps counting long after the rooms go dark.',
  },
  {
    label: 'death',
    promo: 'Death sits quietly beside the signal, stripped of hurry, turning endings into stillness, memory, and cold stone.',
  },
  {
    label: 'spring',
    promo: 'Spring breaks open frozen ground with green shoots, snowmelt streams, bright pollen air, and sudden returning light.',
  },
  {
    label: 'light',
    promo: 'Light cuts through dust and cloud — clear shafts across bare floors, glass reflections, and quiet morning warmth.',
  },
  {
    label: 'spirit',
    promo: 'Spirit listens for the unseen breath inside wire and wood, resonant with awe, devotion, and quiet mystery.',
  },
  {
    label: 'human evolution',
    promo: 'Human evolution traces the long climb from flint sparks and cave echo to glass satellites and singing machines.',
  },
  {
    label: 'transcendence',
    promo: 'Transcendence lifts above weight and boundary, opening into luminous clarity where distance falls away.',
  },
  // original scenes & moods
  {
    label: 'heat death of the universe',
    promo: 'Heat death of the universe drifts through the last cooling embers of stars, sparse photons, and vast cosmic equilibrium.',
  },
  {
    label: 'a lighthouse with no keeper',
    promo: 'A lighthouse with no keeper turns alone above black surf, sweeping an empty beam across salt fog and forgotten shipping lanes.',
  },
  {
    label: 'radio static between stations',
    promo: 'Radio static between stations crackles with distant carrier waves, half-heard beacons, and midnight shortwave ghost signals.',
  },
  {
    label: 'the last whale',
    promo: 'The last whale sends low, resonant songs through miles of abyssal ocean with no answer returning from the dark.',
  },
  {
    label: 'first snow',
    promo: 'First snow hushes roofs and branches at dusk, muffling footsteps under crisp, clean winter air.',
  },
  {
    label: 'rust',
    promo: 'Rust creeps across bolted iron and abandoned hulls, flaking warm orange dust under slow rain and patient time.',
  },
  {
    label: 'the moon landing',
    promo: 'The moon landing hangs in crisp telemetry crackle, silver regolith dust, and silent grey horizons above a distant blue earth.',
  },
  {
    label: 'a machine that dreams',
    promo: 'A machine that dreams hums quietly in the dark, weaving half-remembered melodies out of warm vacuum tubes and drifting logic.',
  },
  {
    label: 'deep time',
    promo: 'Deep time watches mountains rise and erode like slow tides, measuring centuries in layers of sediment and stone.',
  },
  {
    label: 'a city after everyone has left',
    promo: 'A city after everyone has left echoes with wind through empty avenues, ticking traffic lights, and weeds cracking concrete.',
  },
  {
    label: 'homesickness',
    promo: 'Homesickness aches for distant kitchen lights, familiar floorboards, and the quiet comfort of a place far behind.',
  },
  {
    label: 'tidal pools',
    promo: 'Tidal pools mirror the low sky in salty rock basins alive with anemones, shells, and gentle retreating surf.',
  },
  {
    label: 'the speed of light',
    promo: 'The speed of light streaks across vacuum without drag — sharp, weightless, and bright at the edge of relativity.',
  },
  {
    label: 'old photographs',
    promo: 'Old photographs hold sepia afternoons, faded paper edges, and smiling strangers caught forever in quiet silver grain.',
  },
  // places, landscapes & weather
  {
    label: 'salt flats at noon',
    promo: 'Salt flats at noon blind the eye with cracked white hexagons, shimmering heat haze, and absolute desert silence.',
  },
  {
    label: 'a flooded ballroom',
    promo: 'A flooded ballroom reflects tarnished chandeliers in knee-deep dark water, softly lapping against marble columns.',
  },
  {
    label: 'copper rain on tin roofs',
    promo: 'Copper rain on tin roofs drums a warm metallic pattering as dusk storms wash across sheltered verandas.',
  },
  {
    label: 'midnight train through fog',
    promo: 'Midnight train through fog clicks steadily along steel rails, throwing warm yellow window squares into drifting white mist.',
  },
  {
    label: 'fermenting apple orchard',
    promo: 'Fermenting apple orchard smells of sweet bruised fruit in wet autumn grass under heavy, crooked boughs.',
  },
  {
    label: 'sunken cathedral',
    promo: 'Sunken cathedral tolls muffled bronze bells beneath green coastal swells and slow drifting kelp.',
  },
  {
    label: 'volcanic glass',
    promo: 'Volcanic glass glints with razor-black obsidian edges cooled out of ancient fire and stark basalt plains.',
  },
  {
    label: 'dry riverbed',
    promo: 'Dry riverbed winds through sun-bleached pebbles, cracked clay plates, and the ghost contour of water long gone.',
  },
  {
    label: 'arctic shipping lane',
    promo: 'Arctic shipping lane grinds through groaning pack ice under pale steel skies and crisp polar wind.',
  },
  {
    label: 'winter greenhouse',
    promo: 'Winter greenhouse holds humid cedar air, steamed glass panes, and green ferns glowing against blue frost outside.',
  },
  {
    label: 'desert highway mirage',
    promo: 'Desert highway mirage shimmers like liquid silver on black asphalt stretching ruler-straight toward purple mesas.',
  },
  {
    label: 'tiled tunnel at dawn',
    promo: 'Tiled tunnel at dawn carries long footsteps, humming sodium lamps, and bright echoing reverberation into cold morning air.',
  },
  {
    label: 'subterranean salt mine',
    promo: 'Subterranean salt mine opens into dry crystalline chambers carved deep beneath the earth, hushed and timeless.',
  },
  {
    label: 'granite quarry',
    promo: 'Granite quarry steps down in stark chiseled ledges around still, mineral-green rainwater pools.',
  },
  {
    label: 'monsoon veranda',
    promo: 'Monsoon veranda shelters behind wooden louvers while warm sheets of tropical rain roar through palms and gutters.',
  },
  {
    label: 'glacial meltwater',
    promo: 'Glacial meltwater rushes cold and milky-turquoise out of blue ice caves over tumbled slate.',
  },
  {
    label: 'abandoned mountain observatory',
    promo: 'Abandoned mountain observatory opens its rusted dome to thin alpine wind and sweeping constellations overhead.',
  },
  {
    label: 'sailboat becalmed at noon',
    promo: 'Sailboat becalmed at noon rocks lazily on glassy open ocean while canvas sails hang slack under high sun.',
  },
  {
    label: 'aurora over tundra',
    promo: 'Aurora over tundra drapes slow curtains of emerald and violet across silent snowfields and frozen birch.',
  },
  {
    label: 'harbor cranes at dusk',
    promo: 'Harbor cranes at dusk stand like iron giraffes against amber clouds while container hulls groan against black pilings.',
  },
  {
    label: 'stone cistern drip',
    promo: 'Stone cistern drip counts slow seconds with clear water droplets ringing across vaulted underground dark.',
  },
  {
    label: 'peat bog mist',
    promo: 'Peat bog mist curls low over dark amber pools, springy heather, and ancient preserved timber.',
  },
  {
    label: 'wildflower meadow in wind',
    promo: 'Wildflower meadow in wind ripples in sunlit waves of clover, tall grass, and restless summer breeze.',
  },
  {
    label: 'basalt sea stacks',
    promo: 'Basalt sea stacks rise in dark hexagonal pillars out of white North Atlantic spray and wheeling seabirds.',
  },
  {
    label: 'chalk cliffs in gale',
    promo: 'Chalk cliffs in gale catch blinding salt spray and fierce coastal gusts high above churning grey swells.',
  },
  {
    label: 'dry thunder over wheatfields',
    promo: 'Dry thunder over wheatfields rumbles across golden stalks beneath bruised purple clouds and crackling August air.',
  },
  {
    label: 'sunken shipwreck bell',
    promo: 'Sunken shipwreck bell sways gently in deep-water currents, crusted with barnacles and muffled coastal memory.',
  },
  {
    label: 'cathedral crypt cool',
    promo: 'Cathedral crypt cool wraps worn flagstones, hushed whispers, and faint beeswax scent in cellar stillness.',
  },
  {
    label: 'botanical conservatory at midnight',
    promo: 'Botanical conservatory at midnight drips softly under iron-and-glass domes filled with dark palms and night-blooming scent.',
  },
  {
    label: 'terraced rice paddies',
    promo: 'Terraced rice paddies step down misty hillsides in silver water mirrors catching dawn clouds.',
  },
  {
    label: 'canyon wind at dusk',
    promo: 'Canyon wind at dusk whistles along red sandstone walls as cool shadows climb out of the gorge.',
  },
  {
    label: 'hot springs in snow',
    promo: 'Hot springs in snow curl thick mineral steam up into freezing pine air under quiet falling flakes.',
  },
  {
    label: 'limestone cavern',
    promo: 'Limestone cavern rings with subterranean echoes, glistening stalactites, and cool, ancient dark.',
  },
  {
    label: 'wooden pier creaking',
    promo: 'Wooden pier creaking answers every slow swell with weathered planks, tarred rope, and salt-silver grain.',
  },
  {
    label: 'olive grove at midday',
    promo: 'Olive grove at midday shimmers with silver-green leaves, dry cicada buzz, and dusty Mediterranean sun.',
  },
  {
    label: 'empty train depot',
    promo: 'Empty train depot holds steel rafters, cooling oil scent, and the hollow echo of departed timetables.',
  },
  {
    label: 'flooded limestone quarry',
    promo: 'Flooded limestone quarry holds sheer pale rock walls reflected in impossibly clear, deep turquoise water.',
  },
  {
    label: 'frozen canal',
    promo: 'Frozen canal stretches in dark skating ice between frost-rimmed brick bridges and bare winter willows.',
  },
  {
    label: 'willow roots in black water',
    promo: 'Willow roots in black water tangle beneath trailing green fronds and still, mirror-dark river eddies.',
  },
  {
    label: 'silver birch grove',
    promo: 'Silver birch grove rustles with pale papery bark, dappled Nordic sunlight, and crisp leaf chatter.',
  },
  {
    label: 'fog rolling over moorland',
    promo: 'Fog rolling over moorland erases stone walls and heather ridges in damp, wool-grey silence.',
  },
  {
    label: 'quiet ferry crossing',
    promo: 'Quiet ferry crossing hums with low diesel vibration across dark archipelago water toward distant shore lights.',
  },
  {
    label: 'subterranean river',
    promo: 'Subterranean river glides black and unseen through carved bedrock channels miles beneath daylight.',
  },
  {
    label: 'sandstorm over ruins',
    promo: 'Sandstorm over ruins scours broken sandstone arches in ochre haze and hissing wind-blown grit.',
  },
  {
    label: 'coral reef at dusk',
    promo: 'Coral reef at dusk glows with indigo currents, darting silhouettes, and quiet underwater crackle.',
  },
  {
    label: 'desert oasis at midnight',
    promo: 'Desert oasis at midnight cools around rustling date palms, dark spring water, and razor-sharp stars.',
  },
  {
    label: 'mountain pass snowdrift',
    promo: 'Mountain pass snowdrift blows white plumes off high granite ridges under biting, thin alpine silence.',
  },
  {
    label: 'stone aqueduct',
    promo: 'Stone aqueduct marches across dry valleys in weathered Roman arches humming with cool channel water.',
  },
  {
    label: 'rooftop water towers',
    promo: 'Rooftop water towers stand in weathered cedar silhouettes against neon skyline twilight and distant city hum.',
  },
  // objects, workshops, craft & domestic worlds
  {
    label: "clockmaker's workshop",
    promo: "Clockmaker's workshop ticks with dozens of brass escapements, tiny springs, oil scent, and patient lamplight.",
  },
  {
    label: 'velvet theater curtains',
    promo: 'Velvet theater curtains hang heavy in crimson dusk, holding stage-dust anticipation before the house lights dim.',
  },
  {
    label: 'amber fossil',
    promo: 'Amber fossil traps prehistoric pine light and a tiny winged silhouette inside warm honey-gold stillness.',
  },
  {
    label: 'brass telescope',
    promo: 'Brass telescope turns smoothly on cool oiled gears, bringing craters and distant moons into sharp silver focus.',
  },
  {
    label: 'rusting ferris wheel',
    promo: 'Rusting ferris wheel creaks softly in coastal wind, its faded gondolas rocking above an empty fairground.',
  },
  {
    label: 'paper lanterns in rain',
    promo: 'Paper lanterns in rain glow warm amber above slick dark cobblestones and dripping eaves.',
  },
  {
    label: 'iron foundry sparks',
    promo: 'Iron foundry sparks shower bright orange arcs across soot-dark rafters, glowing crucibles, and ringing metal.',
  },
  {
    label: 'kiln-fired clay',
    promo: 'Kiln-fired clay radiates dry earthy heat, matte ceramic glaze, and the quiet snap of cooling stoneware.',
  },
  {
    label: 'vinyl crackle in a dusty attic',
    promo: 'Vinyl crackle in a dusty attic spins warm, worn grooves beneath slanted sunbeams and quiet wooden rafters.',
  },
  {
    label: 'lighthouse foghorn',
    promo: 'Lighthouse foghorn groans low and steady across blind white harbor swells, warning unseen hulls away from rocks.',
  },
  {
    label: 'cedar sauna steam',
    promo: 'Cedar sauna steam hisses off hot dark stones, wrapping warm timber scent and quiet Nordic stillness around the room.',
  },
  {
    label: 'frosted windowpane',
    promo: 'Frosted windowpane blooms with feathery ice ferns glowing pale blue between a warm room and subzero night.',
  },
  {
    label: 'burnt sugar and cloves',
    promo: 'Burnt sugar and cloves drift warm and bittersweet from copper pans in a dimly lit winter kitchen.',
  },
  {
    label: 'coal smoke on cobblestones',
    promo: 'Coal smoke on cobblestones hangs sharp and grey along damp lamplit alleys at evening.',
  },
  {
    label: 'bronze bell foundry',
    promo: 'Bronze bell foundry rings with molten copper glow, sand molds, and deep shimmering overtone tests.',
  },
  {
    label: 'sunlit library dust',
    promo: 'Sunlit library dust floats lazily through golden shafts above quiet oak tables and clothbound spines.',
  },
  {
    label: 'glassblowing furnace',
    promo: 'Glassblowing furnace roars with white-hot molten honey twisting smoothly on long iron pipes.',
  },
  {
    label: 'salt-crusted rope',
    promo: 'Salt-crusted rope coils stiff and pale on weathered deck planks smelling of tar, hemp, and open sea.',
  },
  {
    label: 'loom shuttle clatter',
    promo: 'Loom shuttle clatter beats a brisk wooden rhythm back and forth across taut linen warp threads.',
  },
  {
    label: "blacksmith's anvil",
    promo: "Blacksmith's anvil chimes bright iron strikes against glowing steel, bellows breath, and hissing quench water.",
  },
  {
    label: 'saffron and cedarwood',
    promo: 'Saffron and cedarwood linger warm, dry, and golden like spice chests opened in an old courtyard.',
  },
  {
    label: 'marble staircase',
    promo: 'Marble staircase rises cool and pale through tall quiet halls where every footstep rings clean.',
  },
  {
    label: 'brass astrolabe',
    promo: 'Brass astrolabe aligns engraved star rings and shadow sights to read night latitudes across unknown water.',
  },
  {
    label: 'driftwood bonfire',
    promo: 'Driftwood bonfire snaps with salt-blue flames, rising sparks, and warm smoke on a dark pebble beach.',
  },
  {
    label: 'old map of unknown seas',
    promo: 'Old map of unknown seas unfolds ink compass roses, faded coastlines, and wide blank parchment beyond the edge.',
  },
  {
    label: 'telegraph wire humming',
    promo: 'Telegraph wire humming sings high in dry prairie wind along weathered poles carrying coded pulses.',
  },
  {
    label: 'harvest threshing floor',
    promo: 'Harvest threshing floor swirls with golden chaff, warm dust, and the rhythmic beat of late-summer work.',
  },
  {
    label: 'rain on canvas tent',
    promo: 'Rain on canvas tent drums close overhead while warm lantern light glows inside taut dry cloth.',
  },
  {
    label: 'cellar of oak barrels',
    promo: 'Cellar of oak barrels rests cool and dim, scented with damp stone, dark wood, and slow patient aging.',
  },
  {
    label: 'rusted anchor chain',
    promo: 'Rusted anchor chain clanks heavy links across tidal mudflats beside stranded timber hulls.',
  },
  {
    label: 'slate roof in hail',
    promo: 'Slate roof in hail rattles sharp white pellets across dark wet stone tiles under sudden squalls.',
  },
  {
    label: 'paper mill rollers',
    promo: 'Paper mill rollers thrum in steady wet-pulp steam and heavy industrial cylinders pressing endless sheets.',
  },
  {
    label: 'broken pocket watch',
    promo: 'Broken pocket watch holds still hands under cracked glass, keeping one forgotten minute forever.',
  },
  {
    label: 'wrought iron gate',
    promo: 'Wrought iron gate swings with a cold metallic sigh into overgrown garden paths and mossy stone.',
  },
  {
    label: 'tall ship rigging',
    promo: 'Tall ship rigging hums taut in trade winds as hemp lines, blocks, and timber spars lean into ocean swell.',
  },
  // natural phenomena, biology & cosmic time
  {
    label: 'static before thunder',
    promo: 'Static before thunder charges still, breathless air under greenish clouds right before the sky splits open.',
  },
  {
    label: 'beehive hum in summer',
    promo: 'Beehive hum in summer vibrates warm and golden among clover fields and drowsy midday heat.',
  },
  {
    label: 'lichen on ancient stone',
    promo: 'Lichen on ancient stone paints pale chartreuse rings over centuries of rain, frost, and unhurried silence.',
  },
  {
    label: 'dry pine needles',
    promo: 'Dry pine needles cushion quiet forest trails in warm resin scent and crisp autumn rustle.',
  },
  {
    label: 'tidal bore',
    promo: 'Tidal bore surges upstream in one rolling wall of foaming river water overturning the current.',
  },
  {
    label: 'eclipsing moon',
    promo: 'Eclipsing moon turns copper-red in earth shadow while crickets pause and twilight deepens at midnight.',
  },
  {
    label: 'meteor shower over steppe',
    promo: 'Meteor shower over steppe draws brief silver scratches across a vast black sky above flat silent grass.',
  },
  {
    label: 'migrating geese at dusk',
    promo: 'Migrating geese at dusk thread high calling chevrons across cold pink clouds toward southern water.',
  },
  {
    label: 'fireflies in reeds',
    promo: 'Fireflies in reeds blink slow warm lanterns above dark marsh water on humid summer nights.',
  },
  {
    label: 'melting permafrost',
    promo: 'Melting permafrost releases ancient bubbles, shifting mossy banks, and soft northern thaw.',
  },
  {
    label: 'dry eucalyptus leaves',
    promo: 'Dry eucalyptus leaves rattle sharp and aromatic in hot ridge wind under pale peeling bark.',
  },
  {
    label: 'evening cicadas',
    promo: 'Evening cicadas pulse in rising waves of warm summer drone as streetlights flicker on.',
  },
  {
    label: 'solstice bonfire',
    promo: 'Solstice bonfire blazes high under twilight skies that never fully darken on the longest night.',
  },
  {
    label: 'first thaw after winter',
    promo: 'First thaw after winter drips from bright icicles into muddy lanes and rushing curbside streams.',
  },
  {
    label: 'pollen drifting in sunbeams',
    promo: 'Pollen drifting in sunbeams floats like slow gold snow through warm afternoon woodland air.',
  },
  {
    label: 'bioluminescent bay',
    promo: 'Bioluminescent bay sparks electric cyan ribbons in every dark oar stroke and breaking wave.',
  },
  {
    label: 'magnetic north drifting',
    promo: 'Magnetic north drifting pulls compass needles imperceptibly across Arctic seas as the iron core shifts below.',
  },
  {
    label: 'continental drift',
    promo: 'Continental drift glides tectonic plates inches per century, opening oceans and folding mountain ranges.',
  },
  {
    label: 'comet tail',
    promo: 'Comet tail streams pale blue ice dust across deep night sky, visiting once in a human lifetime.',
  },
  {
    label: 'autumn leaf smoke',
    promo: 'Autumn leaf smoke curls crisp and woodsy across cool October yards as twilight settles early.',
  },
  // feelings, thresholds & human moments
  {
    label: 'night market spices',
    promo: 'Night market spices rise in warm steam, neon chatter, clinking woks, and star anise in crowded alleyways.',
  },
  {
    label: 'sleepless august heat',
    promo: 'Sleepless august heat lingers heavy behind open windows with turning fans and distant midnight traffic.',
  },
  {
    label: 'waiting for the first ferry',
    promo: 'Waiting for the first ferry shivers on a damp pre-dawn pier over black water and pale coffee steam.',
  },
  {
    label: 'after the storm clears',
    promo: 'After the storm clears reveals washed skies, dripping leaves, crisp ozone air, and sudden silver sun.',
  },
  {
    label: 'unanswered letter',
    promo: 'Unanswered letter rests folded beside a quiet window, carrying words sent out with no reply returning.',
  },
  {
    label: 'half-remembered lullaby',
    promo: 'Half-remembered lullaby hums a blurred childhood tune whose melody stays clear long after its verses fade.',
  },
  {
    label: 'borrowed coat in winter',
    promo: 'Borrowed coat in winter wraps oversized wool warmth and unfamiliar pockets against biting street wind.',
  },
  {
    label: 'quiet joy at daybreak',
    promo: 'Quiet joy at daybreak wakes before the world starts moving, soft and grateful in pale early gold.',
  },
  {
    label: 'stubborn hope',
    promo: 'Stubborn hope keeps a small lamp lit against long odds, steady and unyielding through cold weather.',
  },
  {
    label: 'giddy weightlessness',
    promo: 'Giddy weightlessness lifts clean off the floor in breathless floating laughter and bright momentum.',
  },
  {
    label: 'feral curiosity',
    promo: 'Feral curiosity noses into locked rooms and strange signals with restless, sharp-eyed wonder.',
  },
  {
    label: 'tender exhaustion',
    promo: 'Tender exhaustion sinks gently into quiet chairs after long work, soft-edged, honest, and unhurried.',
  },
  {
    label: 'defiant laughter in rain',
    promo: 'Defiant laughter in rain splashes bareheaded through a sudden downpour, bright and undefeated.',
  },
  {
    label: 'strange relief',
    promo: 'Strange relief exhales when a long tension finally lets go, leaving the air unexpectedly light and clear.',
  },
  {
    label: 'unhurried patience',
    promo: 'Unhurried patience sits beside slow clocks, letting seasons and songs ripen in their own time.',
  },
  {
    label: 'vertigo on a high bridge',
    promo: 'Vertigo on a high bridge hums with rushing cables, thin wind, and vast open space below the steel deck.',
  },
  // post-10k surreal, deep-time, winter-optic & signal scenes
  {
    label: 'ten thousand miles of tape',
    promo: 'Ten thousand miles of tape unwind quietly through brass guides, storing an unbroken decade of ghost harmonics on ferric oxide.',
  },
  {
    label: 'snow falling on an empty stage',
    promo: 'Snow falling on an empty stage drifts through open skylight rafters onto dark floorboards and forgotten music stands.',
  },
  {
    label: 'mercury thermometer at dusk',
    promo: 'Mercury thermometer at dusk holds one silver bead shrinking calmly inside etched glass as evening cold settles.',
  },
  {
    label: 'submerged telegraph cable',
    promo: 'Submerged telegraph cable sleeps along the abyssal plain, carrying faint electric pulses beneath three miles of black tide.',
  },
  {
    label: 'sun dog over frozen sea',
    promo: 'Sun dog over frozen sea hangs twin prismatic halos beside a low white winter sun above cracked pale ice.',
  },
  {
    label: 'pendulum in a quiet museum',
    promo: 'Pendulum in a quiet museum swings its heavy brass bob across a marble compass rose, proving the earth still turns.',
  },
  {
    label: 'an organ tuning itself at midnight',
    promo: 'An organ tuning itself at midnight sighs low wooden pipes one by one inside a darkened loft while frost coats the mullions.',
  },
  {
    label: 'silver halide darkroom',
    promo: 'Silver halide darkroom glows under one red safelight as pale coastlines slowly emerge in rocking chemical trays.',
  },
  {
    label: 'migrating whales under pack ice',
    promo: 'Migrating whales under pack ice thread deep indigo channels, singing slow low chords that bounce off drifting frozen ceilings.',
  },
  {
    label: 'dust settling on a grand piano',
    promo: 'Dust settling on a grand piano coats black lacquer in pale velvet while silent strings still answer passing trains.',
  },
  {
    label: 'aurora reflected in an oil slick',
    promo: 'Aurora reflected in an oil slick swirls iridescent green and violet rings across a cold rain-wet harbor apron.',
  },
  {
    label: 'glass prism on a windowsill',
    promo: 'Glass prism on a windowsill throws quiet bands of indigo and amber across plaster walls as afternoon turns slowly.',
  },
  {
    label: 'satellite passing through earth shadow',
    promo: 'Satellite passing through earth shadow blinks out cleanly in high orbit, gliding silently from blinding sun into cold eclipse.',
  },
  {
    label: 'rain inside a ruined greenhouse',
    promo: 'Rain inside a ruined greenhouse taps fractured glass panes and drips through wild ivy onto mossy brick beds.',
  },
  {
    label: 'brass metronome slowing down',
    promo: 'Brass metronome slowing down stretches each wooden tick wider and wider until the coiled spring comes finally to rest.',
  },
  {
    label: 'steam rising from a winter river',
    promo: 'Steam rising from a winter river curls white sea-smoke across dark unfrozen currents under brittle pink dawn.',
  },
  {
    label: 'echo in an empty water tower',
    promo: 'Echo in an empty water tower rings metallic and cavernous for ten full seconds after a single pebble strikes steel.',
  },
  {
    label: 'shortwave numbers station at 3am',
    promo: 'Shortwave numbers station at 3am drifts in and out of ionospheric fade with crisp chimes and uncanny nocturnal poise.',
  },
  {
    label: 'fossilized ripples in sandstone',
    promo: 'Fossilized ripples in sandstone preserve the exact afternoon breeze of an ancient sea vanished a hundred million years ago.',
  },
  {
    label: 'lanterns drifting down a black canal',
    promo: 'Lanterns drifting down a black canal carry paper warmth past stone bridges, doubling softly on dark mirror water.',
  },
  {
    label: 'frost flowers on dark lake ice',
    promo: 'Frost flowers on dark lake ice bloom in delicate crystalline clusters across newly frozen glass before the first snowfall.',
  },
  {
    label: 'a radio telescope turning in snow',
    promo: 'A radio telescope turning in snow sweeps its white steel dish silently across winter clouds, listening for ancient hydrogen.',
  },
  {
    label: 'candle smoke in a draftless room',
    promo: 'Candle smoke in a draftless room climbs straight as silver thread before unfurling into slow weightless calligraphy.',
  },
  {
    label: 'copper wire glowing in vacuum',
    promo: 'Copper wire glowing in vacuum radiates quiet orange filament warmth inside hand-blown glass humming with steady current.',
  },
  {
    label: 'wind harp on a sea cliff',
    promo: 'Wind harp on a sea cliff answers salt gusts with shifting natural overtones that no hand ever plucked.',
  },
  {
    label: 'snowplow headlights through spruce trees',
    promo: 'Snowplow headlights through spruce trees sweep long blue shadows across drifting powder miles from the nearest town.',
  },
  {
    label: 'porcelain teacup hairline crack',
    promo: 'Porcelain teacup hairline crack traces delicate gold-tinted age across pale glaze still warm from afternoon tea.',
  },
  {
    label: 'salt crystals growing on twine',
    promo: 'Salt crystals growing on twine assemble sharp geometric facets overnight in quiet, saturated mineral stillness.',
  },
  {
    label: 'a forgotten cassette in a glovebox',
    promo: 'A forgotten cassette in a glovebox holds faded handwritten track names and warped summer chords waiting to spin again.',
  },
  {
    label: 'moonlight on wet tram tracks',
    promo: 'Moonlight on wet tram tracks draws two bright silver rails through sleeping stone streets after the last midnight car.',
  },
  {
    label: 'moths orbiting a porch bulb',
    promo: 'Moths orbiting a porch bulb weave soft papery spirals around warm amber glass in humid July stillness.',
  },
  {
    label: 'diving bell descending into blue',
    promo: 'Diving bell descending into blue leaves sunlit ripples behind as hull steel creaks into quiet pressure and emerald twilight.',
  },
  {
    label: 'chalk equations on a slate board',
    promo: 'Chalk equations on a slate board linger white and dusty in an empty lecture hall long after the proof was finished.',
  },
  {
    label: 'beeswax seal cooling on parchment',
    promo: 'Beeswax seal cooling on parchment hardens glossy crimson over folded linen paper scented with honey and smoke.',
  },
  {
    label: 'distant fireworks across a bay',
    promo: 'Distant fireworks across a bay bloom silently in gold constellations seconds before low muffled booms roll over dark water.',
  },
  {
    label: 'the quiet after a ten-thousandth bell',
    promo: 'The quiet after a ten-thousandth bell hangs shimmering in bronze overtones, already leaning gently toward the next stroke.',
  },
] as const satisfies readonly WeatherEntry[]

/** Musical styles, genres, traditions, and ensemble idioms across eras and geographies. */
export const musicalStyles: readonly string[] = musicalStyleEntries.map((e) => e.label)

/** Moods, scenes, physical worlds, textures, objects, and moments in time. */
export const moodScenes: readonly string[] = moodSceneEntries.map((e) => e.label)

/** Every curated weather entry: scenes and styles together, with intentional descriptions. */
export const weatherEntries: readonly WeatherEntry[] = [...moodSceneEntries, ...musicalStyleEntries]

/** Every curated weather description: styles and scenes together. */
export const weather: readonly string[] = weatherEntries.map((e) => e.label)

/** Lookup map from lowercase weather phrase to its intentional promo/prompt description. */
export const weatherPromos: Readonly<Record<string, string>> = Object.fromEntries(
  weatherEntries.map((e) => [e.label.toLowerCase(), e.promo]),
)

/** Returns the curated description for a mood/style phrase, if one exists. */
export function describeWeather(phrase: string): string | undefined {
  return weatherPromos[phrase.trim().toLowerCase()]
}

/** The first Mood: what the song was about, and what it sounded like, when it was first made. */
export const firstWeather = [
  'eternity',
  'romantic chamber music with violin and cello',
]
