# Themed Shows (`joulu.ikurad.io` and beyond)

A Show is a complete, self-contained radio world that shares ikuradio's engine — Chimera singing throat, two-voice guides, MusicGen beds, procedural synths, Tactus clock, and browser Receiver — while owning its own **subdomain**, **visual Receiver UI**, **musical bands & weather**, **archive namespace**, and **editorial identity**.

Perspectives and Tides vary individual Songs inside a Show. A **Show** lets us spin up a distinct seasonal or thematic station alongside `ikurad.io` (for example `joulu.ikurad.io` for Finnish/Nordic Christmas radio, or future stations like `juhannus.ikurad.io` or `kaamos.ikurad.io`) in the same codebase, without duplicating the audio engine or over-parameterizing the core.

## Design principles

1. **Code modules, not config schemas.** Each Show is a TypeScript module under `packages/shows/<slug>/` plus an optional UI overlay folder under `packages/ui/shows/<slug>/`. A Show may write bespoke WebGL shaders, SVG dot-matrix art, CSS typography, curated band pools, weather prompts, and lyric guidance directly in code.
2. **Zero regression on main `ikuradio`.** When `SHOW` is unset (or `SHOW=main`), every package behaves identically to today: same Archive root, same diary, same Receiver page, same global Mood palette.
3. **One Radio image, manual subdomain spin-up.** The existing `ghcr.io/unkhz/ikuradio/radio` binary embeds all registered Show UIs with **deduplicated shared assets** (`chimera.wasm`, `cmudict.txt.gz`, `index.js`, `synth.js`, `dj.js`, `verses.js`). Spinning up a new themed subdomain manually is:
   - adding a dedicated Kubernetes manifest under `.khz-k3s/shows/<slug>.yaml` with `SHOW=<slug>` and its own `Ingress` host (`<slug>.ikurad.io`), PVC (`memory/tactus.jsonl`), and Archive prefix (`shows/<slug>/`), and
   - running Studio with `SHOW=<slug>` (or serving a curated/local Archive) to populate `shows/<slug>/`.
4. **Local-first demoability.** Any Show can provide offline demo Sessions (synthesized directly in the browser via Chimera WASM + procedural WebAudio synths) so we can iterate on backgrounds, fonts, typography, bands, and Finnish/English vocals locally (`bun run demo:joulu`) with no S3 bucket or GPU.

## Package & module boundaries

```
packages/
  shows/                        # Show contract, registry, and per-show code modules
    index.ts                    # Registry: shows, showById(), showForHost(), activeShow()
    lib/
      types.ts                  # Show, ShowWorld, ShowVisuals, ShowDemo contracts
    main/
      index.ts                  # Default ikuradio (ikurad.io) show descriptor
    joulu/
      index.ts                  # Finnish/Nordic Christmas show (joulu.ikurad.io)
      world.ts                  # Christmas bands, instruments, textures, winter weather & scenes
      demo.ts                   # 3 playable offline Christmas demo Songs (Finnish + English)
    demo.ts                     # Standalone local demo server (`bun run demo:joulu`)

  ui/
    public/                     # Shared Receiver engine + main ikuradio UI assets
    shows/
      joulu/                    # Overlay-only Christmas UI assets (overrides public/ files)
        index.html              # Christmas Receiver page (serif + Doto typography, festive chrome)
        theme.css               # Deep spruce, candle-gold, cranberry, snow & editorial font stack
        space.js                # 5 bespoke Christmas WebGL dot-matrix shaders
        receiver.svg            # Lost receiver in a crimson tonttulakki (Santa hat) & holly
        wordmark.svg            # `ikuradio · joulu` dot-matrix display wordmark
        favicon.svg             # Festive evergreen & candle-gold tab emblem
        manifest.webmanifest    # PWA metadata for ikuradio · joulu
    drawing/
      draw-joulu.ts             # Generates joulu's dot-matrix SVGs using drawing/lib/*
    build.ts                    # Builds main + every packages/ui/shows/<id>/ overlay,
                                # sharing identical hashed assets once in dist/receiver.ts

  mood/                         # Accepts optional ShowWorld / palette override
    lib/palette.ts              # samplePalette/sampleSparks accept custom pools
    lib/character.ts            # hear() accepts ShowWorld band guidance + custom palette
    lib/forecast.ts             # forecast() accepts ShowWorld weather guidance + custom pools
    index.ts                    # nextMood() forwards optional world

  archive/
    lib/open.ts                 # Respects show archivePrefix ('' for main, 'shows/<id>/' for shows)

  radio/
    index.ts                    # Selects Show via SHOW env (plus host/?show= preview),
                                # serves show's Receiver bundle, site title, tagline, canonical host

  studio/
    index.ts                    # SHOW=<id> isolates diary, thoughts, archive prefix, and world
    lib/compose.ts              # Feeds ShowWorld into firstMood, nextMood, and default language

.khz-k3s/
  shows/
    joulu.yaml                  # Manual k8s Deployment + PVC + Service + Ingress for joulu.ikurad.io
```

## How UI overlays stay small and modular

`packages/ui/build.ts` walks `packages/ui/public/` for the base (`main`) file map, then for every folder under `packages/ui/shows/<id>/` creates an overlaid map `{ ...baseFiles, ...showFiles }`.

- Files untouched by a Show (such as `throat/chimera.wasm`, `throat/cmudict.txt.gz`, `index.js`, `synth.js`, `verses.js`, `dj.js`, `throat-worker.js`, `speech-worker.js`) hash to the **exact same content hash** and are emitted **once** in `dist/` and imported **once** in `dist/receiver.ts`.
- Files overridden by a Show (`index.html`, `theme.css`, `space.js`, `receiver.svg`, `wordmark.svg`, `manifest.webmanifest`, plus any Show-only fonts under `fonts/`) are hashed under `<show>/...` (with `<show>/index.html` keeping its unhashed logical name inside `shows[id].named['index.html']`) so two Shows never collide in `dist/`.
- `packages/radio/index.ts` selects the active Show's `{ files, named }` bundle at startup (via `SHOW=<id>`) or per-request in preview mode (`Host: joulu.*` or `?show=joulu`).

## Archive & Studio isolation

Each Show owns its own path inside the same object-storage bucket:
- `main`: `https://hel1.your-objectstorage.com/ikuradio/` (`archivePrefix: ''`)
- `joulu`: `https://hel1.your-objectstorage.com/ikuradio/shows/joulu/` (`archivePrefix: 'shows/joulu/'`)

Local Studio state mirrors the same isolation:
- `main`: `memory/diary.jsonl`, `memory/thoughts`, `memory/queue.jsonl`
- `joulu`: `memory/shows/joulu/diary.jsonl`, `memory/shows/joulu/thoughts`, `memory/shows/joulu/queue.jsonl`

## Joulu (`joulu.ikurad.io`) creative direction

- **Backgrounds (`packages/ui/shows/joulu/space.js`):** 5 WebGL dot-matrix winter/Christmas scenes tuned deterministically per Song (and inspectable via `?scene=<name>`):
  1. `snowfall` — deep midnight spruce sky, multi-layered drifting snow dots, dark pine silhouettes, and warm village window lights along the horizon
  2. `aurora` — Finnish Lapland *revontulet* (emerald, teal, and violet northern lights) rippling above snow-dusted fells
  3. `candlelight` — warm *kynttilänvalo* and hearth embers pulsing softly behind frosted evergreen branches
  4. `starlight` — *Joulutähti* (radiant Christmas Star) casting golden rays through sparkling winter ice crystals
  5. `frost` — intricate crystalline frost ferns drifting across a candlelit winter pane
- **Fonts & Typography (`packages/ui/shows/joulu/theme.css`):** Editorial Nordic Christmas serif stack for sung lyrics and titles paired with `Doto` dot-matrix for the glowing receiver readout, song numbers, and panel details — with clean `@font-face` hooks ready for optional self-hosted `.woff2` display fonts.
- **Bands & Weather (`packages/shows/joulu/world.ts`):** Curated Christmas/Nordic winter band styles, instruments (celesta, tubular bells, glockenspiel, sleigh bells, kantele, cathedral pipe organ, brass chorale, felt upright piano, string quartet, pump harmonium, harp, acoustic guitar, warm jazz trio, brushed snare), acoustic textures, and evocative winter/Joulu scenes.
- **Identity:** Lost receiver wearing a crimson *tonttulakki* (Santa hat) with golden pom-pom and holly berries, `ikuradio · joulu` dot-matrix display wordmark, Finnish-first with bilingual charm.

## Adding another Show in the future

1. Create `packages/shows/<slug>/index.ts` exporting a `Show` module (identity, `host`, `archivePrefix`, optional `world`, `visuals`, optional `demo`) and register it in `packages/shows/index.ts`.
2. Add a UI overlay folder `packages/ui/shows/<slug>/` with only the files you want to customize (`index.html`, `theme.css`, `space.js`, SVGs, fonts).
3. Run `bun run receiver` to compile all Shows into `dist/receiver.ts`.
4. Preview locally (`bun run demo --show=<slug>` or `?show=<slug>`), then copy `.khz-k3s/shows/joulu.yaml` to `.khz-k3s/shows/<slug>.yaml` when ready to launch on `<slug>.ikurad.io`.
