---
date: 2026-12-11
state: done
owner: scientist
id: 25
kind: plan
slug: frequencies
---
# Frequencies: Synchronized Evolving Stations

The live broadcast plays whatever the Studio is making now, and search lets a listener browse past Songs by any metadata (`heard:finnish`, `choir:tessa`, `music:concrete`, `arr:"long breath"`). **Frequencies** turn recurring musical qualities into living, synchronized radio stations of their own — endless broadcasts that every listener hears at the exact same moment, evolving quietly whenever new matching Songs air.

Rather than exposing raw user-defined `?q=` queries as public station URLs (which introduces reflected user content, link-preview spoofing, and search-engine spam), every Frequency is a named, Archive-derived or project-curated signal at **`/f/<slug>`** (for example `/f/harmony-parallel` → *"Parallel Harmony"*, `/f/tessa` → *"Tessa"*, `/f/concrete` → *"Musique Concrète"*).

---

## Design Principles

1. **Zero reflected user content.** Only Frequencies registered in the catalog exist at `/f/<slug>`; any unknown slug returns `404`. Arbitrary user search strings are never rendered into `<title>`, OpenGraph tags, JSON-LD, or prominent receiver headings.
2. **The words speak for themselves.** A Frequency has a calm human name and a slug — *"Parallel Harmony"*, *"The Long Breath"*, *"Tessa"*, *"Drone"*, *"Finnish"* — without exposing internal machinery labels like *"Perspective"* or *"Musicianism"*. Natural overlaps across facets (e.g. `drone` as both a Track and a Pattern, or `finnish` as both a Perspective and a Language) merge cleanly under one Frequency.
3. **Album threshold (`minSongs = 7`).** A signal does not crystallize into a Frequency on the dial until at least **7 revealed Songs** match it (roughly an album's worth — 20–30+ minutes per cycle). Below 7 Songs, search still lists the matching Songs normally; once the 7th matching Song airs, the Frequency emerges automatically.
4. **Endless, age-independent, synchronized.** Every listener tuned to `/f/<slug>` hears the exact same Song at the exact same second. Rotation uses a **deterministic shuffle** rather than chronological order, with a fresh shuffle seed on every cycle, a cycle-boundary anti-repeat swap, and seamless weaving of newly aired Songs without ever interrupting the Song currently playing.
5. **Causal audible inputs only — no composition technicalities or post-hoc mind text.** Frequency membership is determined strictly by what audibly *shaped* the Song: its audible structured properties (`perspectives`, `arrangement`, named `singers`, `musicianism`, `tracks`, non-English `lang`) plus the generative inputs fed to MusicGen (`mood` and `sound`, e.g. band and Imaginarium prompts). Composition technicalities (`mode`, `pattern`, `motif`) stay searchable via `?q=`, but do not become Frequencies. Post-hoc mind outputs (`name`, `thought`) and song lyrics are **never** consulted for Frequency membership — a Song titled *"Tessa's Concrete Echo"* sung by Leo never leaks into `/f/tessa` or `/f/concrete` — while `name` and `thought` remain fully searchable in regular `?q=` search so listeners can still find a Song by its remembered title.
6. **Evergreen OpenGraph metadata (no volatile counts).** Social cards (`og:description`, `twitter:description`, `<meta name="description">`, `RadioChannel` JSON-LD) never embed Song counts (which go stale as new matches air). Instead, Radio compiles a static catalog combining each record kind's opening sentence (`.arkku/frequencies.ts` & `.arkku/templates/*.ts`) with the record's own `promo`, choir singer backstory, or curated mood description (`packages/mood/lib/weather.ts`), which also guides the mind during Song production.
7. **Rebuildable & zero-maintenance.** The Frequency catalog is derived automatically by `SongStore` as Sessions are indexed (100% rebuildable from S3 `sessions/*.json`, requiring no database backups or manual list upkeep).

---

## How the Frequency Catalog Stays Up to Date

### 1. Automatic derivation in `SongStore`
Whenever `SongStore` indexes a `Session` (`add` / `addBatch`), it extracts structured discrete string properties and maintains a tiny rebuildable `radio_frequencies` table (scoped by `show` in PostgreSQL, or `frequencies` in SQLite):

| Source property on `Session` | Example slug | Example name | Underlying query |
| --- | --- | --- | --- |
| Perspectives (`perspectives[]`) | `harmony-parallel` | Parallel Harmony | `heard:harmony-parallel` |
| Arrangements (`arrangement`, `arrangementTitle`) | `the-long-breath` | The Long Breath | `arr:the-long-breath` |
| Singers (`singers[].id`, `name`) | `tessa-07` | Tessa-07 Staticwire | `choir:tessa` |
| Musicianism (`musicianism`) | `concrete`, `imaginarium` | Musique Concrète, Imaginarium | `music:concrete` |
| Tracks (`tracks[]`) | `drone`, `pulse` | Drone, Pulse | `track:drone` |
| Languages (`lang`) | `finnish` | Finnish | `lang:fi` |
| Recurring Moods & Sounds (`mood[]`, `sound`) | `desert-blues` | Desert Blues | `mood:"desert blues"` *(auto-emerges once ≥ 7 Songs share it)* |

- **Exact structured tags vs generative prompts:** At index time, `SongStore` stamps each Song's exact Frequency slugs (`f_freq_<slug>`) directly from its structured `Session` properties (and exact `mood` descriptions) into the same single GIN / FTS index, so structured Frequencies never suffer accidental substring collisions. Curated or prompt-based Frequencies may match `mood` and `sound` (the band / Imaginarium / Concrète prompts fed into MusicGen), while `name`, `thought`, and lyrics are strictly excluded from all Frequency resolution.
- **Overlapping slugs merge:** If two properties resolve to the same slug (e.g. `drone` from Track + Pattern, or `finnish` from Perspective + `lang:fi`), their memberships union into a single Frequency.
- **Visibility respected:** Counts and eligibility (`>= 7` Songs) always respect `begins <= now` on live Shows and `maxSong` on calendar Shows so unrevealed Songs never leak.

### 2. Optional curated Frequencies
Hand-authored Frequency definitions (via project records) can either:
- Define curated compound stations (e.g. `/f/midnight-concrete` combining multiple filters), or
- Override the display title or short description of an auto-derived Frequency.

---

## Synchronized Playback: Lazy `FrequencyTactus`

Each active Frequency behaves like a mini `Tactus` served from **`GET /tactus?f=<slug>`** (returning the exact same `{ now, show, archive, release, archiveVersion, playing, next, frequency: { slug, name, count } }` contract the Receiver already speaks):

- **Lazy & zero-cost when idle:** No per-frequency background timers. A Frequency advances only when a listener requests `/tactus?f=<slug>`, held in a bounded in-memory LRU (e.g. 500 active frequencies) and optionally mirrored in a lightweight `radio_frequency_tactus` row in PostgreSQL so restarts preserve the active beat.
- **Locked `playing`, smooth `next`:**
  - Once `playing` starts (`begins`, `seconds`), it is **never interrupted or moved** mid-song, even if new Songs match the Frequency. Anyone joining mid-song lands at `now - playing.begins` in sync with all other listeners.
  - When `endOf(playing) - now <= 45s` and `next` is not yet scheduled, Radio selects `next` and locks `next.begins = endOf(playing)`.
- **Deterministic per-cycle shuffle + evolution:**
  - Within cycle `c`, candidate Songs are ordered by `hash(slug + ":" + c + ":" + song)` — completely independent of Song age.
  - When cycle `c` finishes and cycle `c + 1` begins, if `cycle[0] === lastPlayedSong`, swap indices `0` and `1` so no Song ever repeats back-to-back across a cycle boundary.
  - When a newly aired Song matches the Frequency while a cycle is underway, it is inserted into the unplayed remainder of the current cycle (or picked up at the next transition) without disturbing `playing`.

---

## Discovery & Receiver UX

1. **Search-driven suggestions (zero extra requests):**
   - Radio keeps the small eligible (`count >= 7`) Frequency list in RAM (refreshed when `keepCache()` adds or prunes Songs).
   - When `GET /songs/page?q=...` runs, Radio checks `q` against eligible Frequencies (matching exact `key:value` like `choir:tessa`, exact slug like `harmony-parallel`, or close name/word match like `parallel harmony` or `tessa`) and includes `frequency?: { slug, name, count }` in the `/songs/page` response.
   - When present, the Songs dialog displays a calm suggestion next to the result summary: **`tune to Parallel Harmony ↗`** linking to `/f/harmony-parallel`.
2. **Tuning in (`/f/<slug>`):**
   - Server-side renders the Receiver with the Frequency's curated/derived title (`"Parallel Harmony — ikuradio"`), OpenGraph metadata, and canonical URL (`/f/harmony-parallel`).
   - Receiver passes `?f=<slug>` to `fetchTactus()` — reusing the full live audio, lyrics, shader, clock-sync, and crossfade engine out of the box.
   - Knob panel shows the active Frequency name, Song count, and a one-click link back to live (`/`).

---

## Rollout Order

1. **Frequency extraction & catalog in `SongStore`:** Add `radio_frequencies` / SQLite `frequencies` extraction, overlap merging, `minSongs = 7` threshold, and `frequency` suggestion matching in `/songs/page`.
2. **Synchronized `FrequencyTactus` & `/tactus?f=<slug>`:** Implement deterministic per-cycle shuffle, boundary anti-repeat, live-arrival weaving, and `GET /tactus?f=<slug>` + `/f/<slug>` SSR.
3. **Receiver UI & E2E:** Add search suggestion pill, `/f/<slug>` tuning mode in `index.js`, knob indicator + return-to-live link, and Playwright E2E coverage.
