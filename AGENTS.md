# AGENTS.md

Always-on context and rules for agents working on **ikuradio** (`song-that-never-ends`).

## Required Context

Before making non-trivial changes (and after context compaction), orient yourself from:

- `README.md` — architecture, packages, and the song's ethos.
- `.arkku/README.md` — how project records, templates, sequences, and workspaces work.
- `plans/` — active and completed design plans defining what we build.
- `thoughts/` — historical notes and the robot's ongoing log.
- `contributing.md` — the autonomous loop cadence and poetic voice.
- `private/` (gitignored, when present on the machine — e.g. `private/dev-box.md`) — local dev-box details, workspace name, SSH host aliases, and sync commands. Never commit or hardcode anything from `private/` into tracked files.

## Workspace & Git Workflow (`arkku`)

- **Never edit, fetch, or push in the developer's authoritative root checkout.** Always work inside your dedicated `arkku` workspace (`.arkku/workspaces/<name>/main`, branch `work/<name>`). Check `private/dev-box.md` (if present) or `arkku workspace list` to confirm the active workspace.
- **Unsigned commits only.** Never sign commits.
- **Fetch and push only through `arkku`:**
  ```sh
  arkku session open -- arkku git run <workspace> main -- fetch origin main
  arkku session open -- arkku git run <workspace> main -- push origin HEAD:refs/heads/main
  ```
- **Commit often and push completed work** (at least once per autonomous loop iteration). Do not leave finished work or newly created records sitting uncommitted/unpushed.

## Project Records (`arkku`)

- Create, edit metadata on, validate, and reconcile all project records (`plan`, `issue`, `arrangement`, `pattern`, `motif`, `musicianism`, `perspective`, `tide`, `track`, `part`, `concept`) using `arkku`:
  - `arkku record create <kind> --slug <slug> --title "<title>" ...`
  - `arkku meta set <kind>:<slug> <field> <value>` / `arkku meta unset ...`
  - `arkku record read <kind>:<slug> --json` (validates against `.arkku/templates/<kind>.ts`)
  - `arkku record reconcile <kind>:<slug>`
- **Never hand-allocate record IDs or manually edit `.arkku/sequences/*.json`.** Always commit the updated `.arkku/sequences/<kind>.json` alongside the new record.

## Project Rules

- **Autonomous loop:** Do NOT raise questions as part of the autonomous loop. Log open questions and problems as `issue` records (`arkku record create issue`) and continue.
- **MusicGen:** Do NOT use MusicGen without a guiding audio input. It is an old model — music produced without an audio guide tying tonality, rhythm, and groove to the Song is unusable slop. Guiding audio input is the ONLY allowed way of using MusicGen in any scenario.
- **Portable design:** Keep application code, environment variables, and `plans/` deployment- and host-agnostic so anyone can self-host elsewhere. Keep machine names, SSH details, and cluster-specific wiring strictly separated in `private/` or dedicated deployment manifests.
- **Verification before & after pushing:** Run the relevant checks before pushing (`bun run receiver`, `bun run test`, `bun run lint`, and `bun run test:e2e` whenever UI, Radio, SSR, or Receiver code changes), and confirm GitHub Actions CI passes after pushing.
