// Time-based calendar reveal helpers (e.g. Advent calendar opening a new door
// at midnight Finland time — `Europe/Helsinki`).

import type { ShowCalendar } from './types.js'

const dayMs = 86_400_000

/** Extracts the calendar date & wall-clock components of `epochMs` in `timeZone`. */
function zonedParts(epochMs: number, timeZone: string) {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  })
  const parts = formatter.formatToParts(new Date(epochMs))
  const get = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((p) => p.type === type)?.value ?? '0')
  return {
    year: get('year'),
    month: get('month'),
    day: get('day'),
    hour: get('hour'),
    minute: get('minute'),
    second: get('second'),
  }
}

/**
 * Computes the exact UTC epoch milliseconds of local midnight (`00:00:00`) for
 * `(year, month, day)` in `timeZone`, handling DST transitions cleanly.
 */
export function zonedMidnightMs(year: number, month: number, day: number, timeZone: string): number {
  const targetUtc = Date.UTC(year, month - 1, day, 0, 0, 0)
  // Two fixed-point refinement iterations converge to exact local 00:00:00 even across DST shifts
  let guess = targetUtc
  for (let i = 0; i < 3; i++) {
    const p = zonedParts(guess, timeZone)
    const seenUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second)
    const diff = targetUtc - seenUtc
    if (diff === 0) break
    guess += diff
  }
  return guess
}

/**
 * Returns how many doors (`0..calendar.doors`) have been revealed at `nowMs`
 * according to midnight in `calendar.timeZone`.
 *
 * When `overrideDay` is provided (e.g. via `CALENDAR_DAY` during pre-launch
 * rehearsal), returns `clamp(overrideDay, 0, calendar.doors)`.
 */
export function revealedDoors(calendar: ShowCalendar, nowMs = Date.now(), overrideDay?: number): number {
  if (overrideDay !== undefined && Number.isFinite(overrideDay)) {
    return Math.max(0, Math.min(calendar.doors, Math.floor(overrideDay)))
  }
  const local = zonedParts(nowMs, calendar.timeZone)
  const localDay = Date.UTC(local.year, local.month - 1, local.day)
  const startDay = Date.UTC(calendar.year, calendar.month - 1, calendar.startDay)
  const deltaDays = Math.floor((localDay - startDay) / dayMs)
  if (deltaDays < 0) return 0
  return Math.min(calendar.doors, deltaDays + 1)
}

/**
 * Returns the exact UTC epoch milliseconds when door `door` (`1..calendar.doors`)
 * opens at local midnight in `calendar.timeZone`.
 */
export function revealTimeOf(calendar: ShowCalendar, door: number): number {
  const d = new Date(Date.UTC(calendar.year, calendar.month - 1, calendar.startDay + (door - 1)))
  return zonedMidnightMs(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), calendar.timeZone)
}

/**
 * Returns the UTC epoch milliseconds of the most recently revealed door, or
 * `null` if no door has opened yet.
 */
export function lastRevealAt(calendar: ShowCalendar, nowMs = Date.now(), overrideDay?: number): number | null {
  const opened = revealedDoors(calendar, nowMs, overrideDay)
  if (opened <= 0) return null
  return revealTimeOf(calendar, opened)
}

/**
 * Returns the UTC epoch milliseconds of the next door reveal, or `null` if all
 * doors are already open.
 */
export function nextRevealAt(calendar: ShowCalendar, nowMs = Date.now(), overrideDay?: number): number | null {
  const opened = revealedDoors(calendar, nowMs, overrideDay)
  if (opened >= calendar.doors) return null
  return revealTimeOf(calendar, opened + 1)
}

/** Parses an optional `CALENDAR_DAY` env override (`0..24`), returning `undefined` when unset or invalid. */
export function parseCalendarDay(raw: string | undefined): number | undefined {
  if (raw === undefined) return undefined
  const trimmed = raw.trim()
  if (!/^\d{1,3}$/.test(trimmed)) return undefined
  return Number(trimmed)
}

/**
 * Parses an optional `?reveal=YYYY-MM-DD` (or `MM-DD`, using `calendar.year`)
 * query parameter into the exact UTC epoch milliseconds of local midnight
 * (`00:00:00`) in `calendar.timeZone`. Returns `undefined` when unset or invalid.
 */
export function parseRevealDate(raw: string | null | undefined, calendar: ShowCalendar): number | undefined {
  if (!raw) return undefined
  const trimmed = raw.trim()
  const full = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed)
  const short = !full ? /^(\d{2})-(\d{2})$/.exec(trimmed) : null
  if (!full && !short) return undefined
  const year = full ? Number(full[1]) : calendar.year
  const month = Number(full ? full[2] : short![1])
  const day = Number(full ? full[3] : short![2])
  if (month < 1 || month > 12 || day < 1 || day > 31) return undefined
  const check = new Date(Date.UTC(year, month - 1, day))
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) {
    return undefined
  }
  return zonedMidnightMs(year, month, day, calendar.timeZone)
}

/**
 * Parses a `?reveal=<songId>` preview query parameter for live (`n + 1`) Shows.
 * Accepts a positive integer song number (commas ignored, e.g. `3765` or `3,765`).
 * Returns `undefined` when absent or malformed.
 */
export function parseRevealSong(raw: string | null | undefined): bigint | undefined {
  if (!raw) return undefined
  const cleaned = raw.trim().replace(/,/g, '')
  if (!/^[1-9]\d{0,399}$/.test(cleaned)) return undefined
  return BigInt(cleaned)
}

/**
 * Builds a clock function `() => epochMs` for calendar reveals.
 * When `startIso` (e.g. `CALENDAR_START=2026-11-30T21:59:50Z`) is provided for
 * local midnight-rollover testing, the clock begins at that instant and ticks
 * forward in real time; otherwise it returns real `Date.now()`.
 */
export function calendarClock(startIso: string | undefined, realNow = () => Date.now()): () => number {
  if (!startIso?.trim()) return realNow
  const parsed = Date.parse(startIso.trim())
  if (!Number.isFinite(parsed)) return realNow
  const bootedAt = realNow()
  return () => parsed + (realNow() - bootedAt)
}
