---
date: 2026-12-10
state: active
owner: scientist
id: 24
kind: plan
slug: rebuildable-indexes
---
# Rebuildable Indexes & Scaling Radio and Studio

As the Archive grows past 5,000 Songs and heads toward 50,000+, several shortcuts that worked at a few hundred Songs have become real UX and cost bottlenecks:

1. **Obsolete dropdown filters & slow `/songs/options` waterfall.** `GET /songs/options` takes ~3 seconds at ~4,250 cached Songs because `SongCache.options()` executes a correlated `O(N²)` subquery to resolve each Perspective's newest title alongside six other scans, blocking the single-threaded Bun event loop on every open/filter change while the UI waits serially before calling `/songs/page`. Meanwhile the Song model has grown from 2 properties (`mode`, `perspectives`) to ~20 searchable properties (name, mood, sound/band, arrangement, musicianism, patterns, motifs, tempo, tracks, parts, choir, thought, etc.), making the two hardcoded dropdowns obsolete. Text-only full-text search is both simpler UX and eliminates `/songs/options`, `song_perspectives`, and `songs_mode` entirely.
2. **Linear scans in `Tactus`.** `tactus.history` and `tactus.encores` allocate and filter the entire airings array on every property read (invoked multiple times per HTTP request), `tactus.next` scans linearly from index `0` even though future airings live at the tail, and `memory/tactus.jsonl` grows unbounded on disk with every encore.
3. **Unconditional manifest polling & full-table sync.** The Radio downloads the entire `names.json` (~158 KB and growing linearly) every 60 seconds and scans all cached rows even when nothing changed, polls `index.json` every 2 seconds whenever `tactus.next` is empty, and rebuilds `/sitemap.xml` from scratch on every crawler request.
4. **Volatile intro tracking & S3 re-probe storms.** `Introduced` keeps known intros only in RAM. Every Radio restart re-fetches every aired Song's DJ declaration, and every 10 minutes it re-probes every Song that still has no intro (~1,000 older Songs × 144/day = 140,000+ wasted 404/403 requests/day).
5. **Network-heavy Studio / Heart / Intro reads.** Every `bun run intro` run paginates S3 `ListObjectsV2` over every key under `sessions/` (~10,000+ objects and growing) just to find unintroduced Songs; Studio downloads full `names.json` and `index.json` multiple times per Song; `putDiary()` issues a `HEAD` request for every closed diary book; and Heart downloads `index.json` every 30 seconds.

This plan fixes all five in **three portable phases**, with zero vendor or deployment lock-in.

---

## Core Principle: Every Database Is a Disposable Index

The architecture stays strictly self-hostable on any S3-compatible object store and any runtime environment:

- **Durable sources of truth (never solely in a database):**
  - **Object storage (`ARCHIVE_*`):** `sessions/<song>.json`, `recordings/*`, `sessions/<song>/dj/rezzy.json`, `diary/*`, `thoughts/*`, and Archive manifests (`index.json`, `names.json`, `version.json`).
  - **Live airing log (`memory/tactus.jsonl`, optionally mirrored to object storage):** The only live state not present in `sessions/<song>.json` is the timestamp each Song actually began airing (`begins`) and encore history. Keeping `tactus.jsonl` as a tiny append-only log ensures live airing order and timestamps are never owned solely by the Radio's index database. (Calendar Shows derive `begins` deterministically from `revealTimeOf()` and need no airing log.)
- **Radio's index database (`DATABASE_URL` → PostgreSQL, or `CACHE_PATH` → SQLite fallback):** A pure materialized index of Song metadata, full-text search tokens, and intro status. It requires **no database backups** — dropping it triggers an automatic background rebuild from the Archive and `tactus.jsonl`.
- **Studio's local index cache (`STUDIO_CACHE_PATH` → local SQLite):** A pure writer-side cache of known Sessions, taken slugs, intro status, and shelved diary books beside Studio's `memory/` directory. Deleting it triggers a clean re-hydration from the Archive.

### Explicit Non-Goals
- **No Studio → Radio push webhook (`POST /internal/notify`).** With `ETag` (`If-None-Match`) polling and persisted intro status, `304 Not Modified` checks cover new Songs, rewrites/rewinds, renames, and intros cheaply without introducing shared secrets or coupling Studio directly to Radio. The Archive remains the sole handoff.
- **No deployment-specific manifests or vendor wiring in this plan.** Configuring a specific Postgres instance, cluster manifest, or object-storage provider stays separate from application code.

---

## Phase 1 — Text-Only Search, `Tactus`, & Conditional Polling

Zero new infrastructure; eliminates the ~3-second Songs stall and cuts idle network/CPU waste immediately.

### 1.1 Remove `mode` and `heard` dropdowns + add `key:value` search syntax
- **Files:** `packages/ui/public/index.html`, `packages/ui/shows/joulu/index.html`, `packages/ui/shows/joulu/theme.css`, `packages/ui/public/index.js`, `packages/radio/index.ts`, `packages/radio/lib/cache.ts`, `packages/radio/lib/cache.test.ts`, `packages/shows/demo.ts`
- Remove `<details id="search-filters">` (`#search-mode` and `#search-heard`) and associated CSS from main and Show UIs.
- Remove `GET /songs/options`, `SongCache.options()`, `loadOptions()`, and `fillFilter()`. Opening the Songs dialog or typing a query calls `GET /songs/page` directly in a single ~50 ms request, and uses the response's `searched: true` flag to show the search box.
- Drop the obsolete `song_perspectives` table, `songs_mode` index, and duplicate non-display metadata columns from SQLite (`schemaVersion = 5`); keep all ~20 properties (including singer names/ids, language, mode names, perspective titles/slugs/`plainly`, musicianism, patterns, motifs, arrangement, tracks, tempo, choir, mood, thought) indexed in the full-text search index (`songs_fts` in SQLite; GIN `tsvector` in PostgreSQL).
- Support inclusive `key:value` filtering in free-text search with official + friendly aliases (`heard`/`perspective`, `choir`/`singer`/`voice`, `music`/`musicianism`/`band`/`sound`, `arr`/`arrangement`/`form`, `mood`/`weather`, `mode`/`scale`, `name`/`title`, `pattern`, `motif`, `track`, `tempo`, `lang`, `thought`, `song`), comma-separated OR lists (`music:concrete,imaginarium`), and quoted phrases (`heard:"chorus coming home"`).
- Add a `?` toggle button next to the search box showing the available keys and syntax examples.

### 1.2 `O(1)` / tail-first `Tactus` & log compaction
- **Files:** `packages/radio/lib/tactus.ts`, `packages/radio/lib/tactus.test.ts`, `packages/radio/index.ts`
- Maintain incremental `live: Airing[]`, `encoreList: Airing[]`, and `liveIndex: Map<string, number>` updated only in the constructor and `announce()`.
  - `history` and `encores` return cached readonly views instead of allocating filtered copies on every access.
  - `next` scans backwards from the tail (`findLast` / tail loop) instead of scanning from index `0`.
  - `after(song)` resolves via `liveIndex.get(song)` in `O(1)` when present.
- Compact `memory/tactus.jsonl` atomically (write temp file + rename) on startup or periodically when pruned encores exceed a threshold, keeping every live airing forever while bounding encore history on disk as well as in RAM.

### 1.3 Conditional S3 fetches, bounded RAM maps, & cached sitemap
- **Files:** `packages/radio/index.ts`
- Track HTTP `ETag` per manifest URL (`index.json`, `names.json`, `version.json`) and send `If-None-Match`, returning a `'not-modified'` sentinel on `304`.
- In `keepCache()`:
  - Track the last synced `tactus.history.length` (or calendar size) so `cache.held()` is skipped when no new Songs arrived.
  - Skip `cache.renamed()` when `names.json` returned `304 Not Modified`.
- Cap `summaries` to a bounded LRU map (like `cards`, e.g. 500 entries) so Radio RAM stays flat regardless of catalog age.
- Cache the rendered `/sitemap.xml` string in memory, keyed by `(origin, introducedCount, namesEtag, revealedCeiling)`.

### Phase 1 Acceptance Criteria
- Opening Songs or typing a search renders rows in a single `/songs/page` request (<100 ms); `/songs/options`, `song_perspectives`, and `songs_mode` are gone.
- Full-text search matches across all Song metadata properties (mode, perspectives/`plainly`, arrangement, musicianism, patterns, motifs, mood, band, choir, tempo, tracks, thought, Song number).
- `Tactus` getters perform zero full-array allocations on steady-state requests.
- Idle Radio generates `304` responses (0 body bytes, 0 full-table SQL scans) on unchanged manifests.

---

## Phase 2 — Pluggable Radio Index Store (`PostgreSQL` + `SQLite`)

Allows any multi-show or production deployment to back the Radio's disposable index with PostgreSQL (non-blocking async queries, survives pod restarts, shared across Shows) while preserving zero-setup SQLite for local dev, tests, and lightweight self-hosting.

### 2.1 Environment & `SongStore` interface
- **Files:** `packages/tools/lib/env.ts`, `packages/radio/lib/store.ts` (new), `packages/radio/lib/cache.ts`, `packages/radio/lib/postgres.ts` (new)
- Add optional `DATABASE_URL` to `envSchema`.
  - When `DATABASE_URL` is set, Radio opens the PostgreSQL backend via Bun's built-in async client (`Bun.sql` — no extra npm dependency).
  - When `DATABASE_URL` is unset, Radio uses `SongCache` (SQLite at `CACHE_PATH`, defaulting to `:memory:`).
- Define a shared async `SongStore` interface covering:
  - `prepare()`, `close()`
  - `held()`, `addBatch(songs)`, `prune(keep)`, `fill(...)`, `renamed(...)`, `refresh(...)`
  - `page(search, offset, count, now, scope)`
  - `archiveVersion()`, `setArchiveVersion(v)`
  - Intro tracking: `introducedSongs()`, `introsToCheck(songs, now, retryPolicy)`, `recordIntroCheck(song, hasIntro, checkedAt)`

### 2.2 PostgreSQL schema (multi-show, rebuildable)
Every table is scoped by `show text not null` so one PostgreSQL database cleanly serves any number of Shows (`main`, `joulu`, etc.) with zero cross-show leakage. With text-only search, no separate `mode` index or `song_perspectives` join table is needed — GIN handles all ~20 Song properties:

```sql
create table if not exists radio_cache_meta (
  show  text not null,
  key   text not null,
  value text not null,
  primary key (show, key)
);

create table if not exists radio_songs (
  show        text not null,
  song        text not null,
  sortable    text not null,
  begins      bigint not null,
  seconds     double precision not null,
  mood        jsonb not null,
  name        text,
  slug        text,
  search_doc  tsvector not null,
  primary key (show, song)
);
create index if not exists radio_songs_begins on radio_songs (show, begins desc, sortable desc);
create index if not exists radio_songs_sortable on radio_songs (show, sortable);
create index if not exists radio_songs_search on radio_songs using gin (search_doc);

create table if not exists radio_song_intros (
  show       text not null,
  song       text not null,
  has_intro  boolean not null,
  checked_at bigint not null,
  primary key (show, song)
);
```

- **Search:** `search_doc` combines weighted `setweight(to_tsvector('simple', ...), 'A'..'D')` across all Song metadata fields plus field-tagged lexemes (`choir:tessa`, `heard:finnish`, `music:concrete`, etc.) so `parseSearchQuery()` compiles `key:value` filters, comma-separated OR lists, and quoted phrases straight into one single GIN index lookup — zero extra tables or B-tree indexes — with exact Song number boost.
- **Schema evolution:** Additive migrations where safe (`create table if not exists`, `alter table ... add column if not exists`); only drop-and-rebuild a Show's rows on an incompatible schema version bump.
- **Batched backfill:** Both SQLite and PostgreSQL insert fetched Sessions in chunked transactions (e.g. batches of 50) instead of one transaction per Song.

### 2.3 Persistent intro tracking & smart backoff
- **Files:** `packages/radio/lib/sitemap.ts`, `packages/radio/index.ts`
- Persist intro checks in `SongStore` (`radio_song_intros` / SQLite `song_intros`):
  - Once `has_intro = true`, never re-probe that Song again (even across Radio restarts).
  - For Songs with `has_intro = false`:
    - Recent Songs (aired within the last 48 hours): re-check every 10 minutes.
    - Older Songs: re-check at most once every 24 hours (or when `archiveVersion` changes), cutting wasted S3 checks by >99%.
- On restart with a populated DB, `/sitemap.xml` is immediately ready (`learnedOnce = true`) with **0 startup S3 intro requests**.

### Phase 2 Acceptance Criteria
- Full shared contract test suite passes identically against both SQLite and PostgreSQL backends.
- Radio boots cleanly with `DATABASE_URL` unset (SQLite) and with `DATABASE_URL` set (PostgreSQL), and degrades gracefully to `Tactus` fallback if PostgreSQL is temporarily unreachable.
- Restarting Radio against a warm database performs 0 Session fetches and 0 DJ intro fetches.

---

## Phase 3 — Studio / Heart / Intro Local SQLite Cache

Eliminates redundant cross-network S3 reads and bucket listings on the publishing machine while keeping S3 as the sole source of truth.

### 3.1 Local `StudioCache` (SQLite)
- **Files:** `packages/tools/lib/env.ts`, `packages/studio/lib/cache.ts` (new), `packages/studio/lib/cache.test.ts` (new)
- Add optional `STUDIO_CACHE_PATH` (defaulting to `<memoryDirForShow(show)>/cache.sqlite`).
- Schema (per Show):
  - `songs(song text primary key, sortable text not null, slug text, has_session integer not null, has_intro integer not null)`
  - `shelved_books(book text primary key)`
  - `meta(key text primary key, value text not null)` — stores `index_etag`, `names_etag`, `version_stamp`, and `hydrated_at`.
- **Automatic hydration & staleness check:**
  - If the cache file does not exist (new machine or deleted cache), hydrate once from S3 (`kept('sessions/')` + `names()` + `kept('diary/')`).
  - Before trusting the cache on startup, run a single cheap conditional check (`ETag` on `index.json` / `version.json` or `names.json`). If unchanged (`304`), skip all full reads; if modified externally (e.g. another machine ran `rewind`), incrementally reconcile or re-hydrate.

### 3.2 Wire Studio, Intro, Rewind, & Heart to `StudioCache`
- **`packages/studio/intro.ts`:**
  - Query missing intros locally (`SELECT song FROM songs WHERE has_session = 1 AND has_intro = 0 AND sortable <= ? ORDER BY sortable DESC`) instead of calling `store.kept('sessions/')` on every run.
  - Mark `has_intro = 1` locally as each intro finishes.
- **`packages/studio/index.ts` & `packages/archive/lib/bucket.ts`:**
  - Read taken slugs from `StudioCache` for `nameSong()` instead of downloading `names.json` before naming and again inside `putSession()`.
  - Record newly published `(song, slug, has_session = 1, has_intro = 0)` and updated `index_etag`/`names_etag` after `putSession()` succeeds.
  - Skip S3 `HEAD` (`exists`) calls in `putDiary()` for books already recorded in `shelved_books`.
- **`packages/studio/lib/rewind.ts`:**
  - Remove rewound Songs from `StudioCache` and update `version_stamp` / `etags` atomically with the S3 rewind.
- **`packages/heart/index.ts`:**
  - Count songs waiting ahead using `StudioCache` (validated via cheap `ETag` on `index.json`, or zero S3 reads when local Studio just published), leaving only the tiny `GET /tactus` heartbeat against Radio.

### Phase 3 Acceptance Criteria
- Steady-state `bun run intro` makes **0 `ListObjectsV2` calls** to S3.
- Steady-state `bun run studio` eliminates redundant `names.json` / `index.json` downloads and closed-book `HEAD` checks.
- Steady-state `bun run heart` downloads 0 full `index.json` bodies when no new Songs were added externally.
- Deleting `cache.sqlite` and re-running Studio, Intro, or Heart rebuilds it cleanly from S3 with identical results.

---

## Rollout Order

1. **Phase 1** → Ship text-only search (drop dropdowns, `/songs/options`, `song_perspectives`, `songs_mode`), `Tactus` optimizations, and `ETag` polling; verify UI responsiveness, tests, and `304` polling logs.
2. **Phase 2** → Ship `SongStore` + PostgreSQL backend + persisted intro tracking; verify dual-backend tests and zero-rebuild restarts; wire `DATABASE_URL` in deployment separately.
3. **Phase 3** → Ship `StudioCache` across Studio, Intro, Rewind, and Heart; verify 0 `ListObjectsV2` intro runs and clean delete-and-rebuild recovery.
