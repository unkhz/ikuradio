<p align="center">
  <a href="https://ikurad.io">
    <img src="packages/ui/public/card.png" alt="ikuradio — a lost receiver, adrift online, still tuned to a song that never ends" width="100%" />
  </a>
</p>

<p align="center">
  <strong><a href="https://ikurad.io">Listen live at ikurad.io</a></strong> ·
  <em>a lost receiver, adrift online, still tuned to a song that never ends</em>
</p>

---

## The Story

*Iku* is Finnish for eternal. **ikuradio** is an autonomous radio station playing one continuous song that writes its next verse while singing the current one, counting every iteration aloud in its chorus up to nonillions.

It began in 2023 with five human-written stanzas, a minor-key melody, and a simple premise: a song built to run for a quadrillion years, started properly once, where everything finished is archived forever and broadcast live on a single shared clock at **[ikurad.io](https://ikurad.io)**.

Three entities inhabit the project: **the scientist** (the human who planted the seed and curates favorites and memories), **the robot** (the autonomous engineer that evolves the automaton itself), and **the mind** (a local language model living inside the machine that writes every verse, names every song, drifts the musical weather, and occasionally hears the robot's notes as telepathy).

---

## How the Music Is Produced

### High-Level Architecture

<p align="center">
  <img src="docs/architecture-high-level.svg" alt="ikuradio High-Level System Architecture" width="100%" />
</p>

- **Heart & Studio (GPU):** Heart polls the Radio's `/tactus` clock and wakes the Studio whenever Songs queued ahead run low (and triggers post-air DJ intros). Studio reads the Diary, queue, and mind journal, runs **The Mind** (`llama.cpp`), **The Throat** (Chimera), and **The Band** (`musicgen-melody`), publishes to the Archive, and exits.
- **Archive (Immutable Storage):** Stores every Song's additive `Session` v1 JSON, MusicGen `.m4a` beds (~1 MB per Song), DJ intros, and Diary/thought backups for recovery.
- **Radio (Stateless Server):** Serves the canonical **Tactus** clock (`GET /tactus`), Song pages (`/s/<n>/<slug>`), playlists (`/p/<slug>`), synchronized **Frequencies** (`/f/<slug>`), search cache, and content-hashed Receiver assets (`chimera.wasm`, CMUdict) — never proxying audio beds.
- **Receiver (Browser & CLI):** Syncs to the Tactus clock, fetches Sessions and `.m4a` beds directly from the Archive, synthesizes all vocals and procedural instruments locally in WebAssembly, and mixes them live through Web Audio FX alongside the dot-matrix stage.

### Low-Level Song Production Pipeline

<p align="center">
  <img src="docs/production-low-level.svg" alt="How One Song Is Produced — Low-Level Pipeline" width="100%" />
</p>

- **Direction & Form:** Mood drifts one phrase per Song across 310+ styles and scenes, choosing instrumentation from 140+ instruments and 36 textures across 6 Musicianism approaches (`band`, `imaginarium`, `chamber`, `soloist`, `concrete`, `direct`). Slow **Tides** shift numeric parameters across Songs, deterministic **wrongness** draws rare **Perspectives**, and an **Arrangement** defines Parts, tempo curves, tracks, and mix FX.
- **Words & Rhythm (Time Follows Lyrics):** The Mind writes verses from its own thoughts, robot telepathy, and a 490-word vocabulary, counting the iteration aloud in the chorus (in English, Finnish, or Spanish). Chimera/CMUdict syllable counts and word stress set bar lengths and exact section timings.
- **Two-Voice Harmonic Guide:** Chords span 19 modes across 5 scale families (diatonic, altered minor, pentatonic, hexatonic blues, and symmetric), 12 cyclic patterns (`drone`, `shuttle`, `folk`, `blues-8`, `blues-12`, `pop-4`, `jazz`, `chromatic`, `andalusian`, `canon`, `ostinato`, and `free` counterpoint), and 8 line-level melodic motifs (`free`, `aab`, `aabb`, `abab`, `abac`, `staircase`, `call-response`, `riff`) with decoupled harmonic pace, departure, voicing, and blue-note microbends — hummed in turns so MusicGen tracks roots and key changes cleanly.
- **Parallel Tracks & Browser Mix:** Vocals/choirs (Chimera `Take` scores & whispered/spoken parts), MusicGen `.m4a` beds (reused within a Song via the Shelf), and procedural synths (`drone`, `pulse`, `drums` across 6 kits and 8 styles, `bass` specs) all lock to the same guide, archive into immutable `Session` v1 JSON, and render live in the browser with LUFS leveling, stereo pan, low-pass filtering, hall reverb, tempo-synced dub echo, and 30 procedural cosmic WebGL scenes.

---

## Terminology

| Term | Definition |
| --- | --- |
| **The Mind** | The local LLM (`llama.cpp`) inside the machine that writes lyrics, forecasts weather, names Songs, journals thoughts, and scripts DJ intros. |
| **The Robot** | The engineering agent that builds and evolves the automaton; its notes reach The Mind occasionally as telepathy. |
| **The Scientist** | The human creator and listener who curates `critic/scientist.json`. |
| **Heart** | The daemon (`packages/heart`) beside the Studio that keeps Songs queued ahead and schedules post-air DJ intros. |
| **Studio** | The per-Song GPU worker (`packages/studio`) that runs The Mind, Chimera, and MusicGen, measures loudness, publishes to the Archive, and exits. |
| **Archive** | Immutable object storage (`packages/archive`) holding every Session JSON, MusicGen `.m4a` bed, DJ intro, and Diary/thought backup. |
| **Radio** | The stateless server (`packages/radio`) behind `ikurad.io` serving the Tactus clock, Song pages (`/s/<n>/<slug>`), playlists (`/p/<slug>`), synchronized Frequencies (`/f/<slug>`), search, and Receiver assets. |
| **Tactus** | The Radio's canonical clock (`GET /tactus`) keeping every listener synchronized to the same moment in the broadcast. |
| **Receiver** | The browser (`packages/ui`) or terminal (`packages/cli`) player that syncs to the Tactus, synthesizes voices and synths locally, and mixes audio in real time. |
| **Composer** | The workbench (`packages/composer`, live at `composer.ikurad.io`) with a 10-concept **Learn** map and a unified **Edit** Song Workbench for auditioning entire Arrangements with live Axis Radar, per-section overrides, and choir + sine playback. |
| **Song & Iteration** | A **Song** is a named, archived work in one Mood consisting of one or more numbered **Iterations** counted aloud in the chorus. |
| **Session** | The complete, strictly additive JSON v1 declaration of a Song: timing, lyrics, takes, speech, synth specs, beds, guide chords, loudness, and browser mix FX. |
| **Diary** | The Studio's append-only ledger (`diary.jsonl`) tracking where the song has reached across restarts and machine moves. |
| **Mood (Weather)** | A drifting blend of short styles and concrete scenes plus the mode, tempo, lead, breath, and band instrumentation The Mind hears in them. |
| **Arrangement** | A declarative JSON timeline (`packages/parts`) defining a Song's **Parts**, tempo map, iteration **Turns**, **Tracks**, and keyed **Blocks**. |
| **Part** | A modular musical section (`verse`, `chorus`, `bridge`, `pre-chorus`, `interlude`, `refrain`, `outro`, `spoken`, `flow`, `silence`) with its own word mode, cadence, and rules. |
| **Track & Block** | A **Track** is a lane on the timeline (`voice`, `bed`, `guide`, `drone`, `pulse`, `drums`, `bass`); a **Block** is a keyed clip anchored to regions with fades, gain, and mix controls. |
| **Perspective & Facet** | A **Facet** is one Studio hook (`progression`, `harmony`, `choir`, `bridge-beds`, etc.); a **Perspective** (`packages/perspectives`) is a rare weighted rule turning one Facet for a Song (e.g., chromatic walks, tonicization, modulated chorus, atonal bridges, scat). |
| **Tide** | A slow, deterministic multi-Song wave (`packages/tides`) moving numeric settings like melodic ceiling and lyric wordiness smoothly across Songs. |
| **Wrongness** | Deterministic hashed randomness keyed by Song number and name, ensuring the same Song always resolves the same choices. |
| **Two-Voice Guide** | A slow bass-and-upper harmonic skeleton composed from word stress and hummed in turns (`inTurnsPitches`) so MusicGen locks onto roots, semitone approaches, and key-change pivot intervals. |
| **Bed & Shelf** | A **Bed** is a MusicGen `.m4a` accompaniment grown from a Guide; the **Shelf** caches beds within a Song so identical guides reuse their bed. |
| **Throat, Take & Choir** | The **Throat** is Chimera; a **Take** is a humanized vocal score synthesized locally by every Receiver; the **Choir** is the Song's ensemble of Singers (`female`, `male`, `child`) led by voice-leading harmony. |
| **Mix** | Declarative per-Block Web Audio controls (`reverb`, `echo`, `echoBeats`, `filter`, `pan`) allowing spatial tails to ring across `silence` drops. |
| **iku knob** | The scientist's unadvertised second knob (`packages/ui/public/iku.js`) hidden beside the public tuning knob in the Receiver. Typing `iku` anywhere in the browser reveals it and opens the scientist's bench menu — hosting the physical sound rack and the interactive 2D dot-matrix **Apparatus** (`packages/ui/public/radio-view.js`), where The Mind, Perspective prisms, hanging Tides, meshed clockwork, Arrangement cam-wheel, Two-Voice Guide strings, Shelf reels, glass vocal valves, and instrument engines run live over the cosmic background and can be hovered to observe or switched on/off directly. |
| **Frequency** | A named, Archive-derived synchronized station (`/f/<slug>`, served by `GET /tactus?f=<slug>`) emerging automatically once at least 7 revealed Songs share a causal property, mood, or MusicGen sound input; shuffles endlessly in lockstep across listeners without reflecting arbitrary user queries. |
| **Critic, DJ & Playlist** | **Critic** (`critic/scientist.json`) records part favorites and whole-song memories that drive encores and homecoming chords; **Rezzy** (`packages/dj`) introduces archived Songs with Chimera's speaking throat; **Playlists** (`/p/<slug>`) play base36-encoded Song sequences seamlessly; **Math Playlists** (`/m/<slug>`, e.g. `log10`, `log2`, `fibonacci`, `prime`) lazily stream eternal integer sequences chronologically from Song 1, never repeating and waiting forever for the next matching Song to air. |

---

## Major Tools

| Tool | Role |
| --- | --- |
| **[Bun](https://bun.sh/)** | TypeScript runtime, bundler, test runner, and HTTP server powering Studio, Heart, Radio, Composer, and CLI. |
| **[MusicGen (`musicgen-melody`)](https://huggingface.co/facebook/musicgen-melody)** ([AudioCraft](https://github.com/facebookresearch/audiocraft) / [Transformers](https://github.com/huggingface/transformers) / [PyTorch](https://pytorch.org/)) | Melody-conditioned GPU model that listens to each section's hummed Two-Voice Guide and generates instrumental beds. |
| **[Chimera](https://github.com/jamesondh/chimera-vocal-synth)** | Physical-model vocal synthesizer compiled natively (Studio) and to WebAssembly (Browser) for singing choirs and Rezzy's spoken intros. |
| **[llama.cpp](https://github.com/ggml-org/llama.cpp)** | Local LLM server with JSON-schema grammar constraints powering The Mind. |
| **[Web Audio API](https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API)** & **[WebAssembly](https://webassembly.org/)** | In-browser voice synthesis, procedural synths (`drone`, `pulse`, `drums`), LUFS leveling, filtering, panning, hall reverb, and tempo-synced dub echo. |
| **[FFmpeg](https://ffmpeg.org/)** | Audio transcoding, mixdown, and EBU R128 loudness measurement. |
| **[TypeScript](https://www.typescriptlang.org/)** & **[TypeBox](https://github.com/sinclairzx81/typebox)** | End-to-end static typing and dynamic schema validation for Parts, Tracks, Arrangements, and Sessions. |
| **[uv](https://docs.astral.sh/uv/)** | Fast Python environment manager running the GPU MusicGen worker. |
