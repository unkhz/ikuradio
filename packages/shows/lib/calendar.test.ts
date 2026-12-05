import { describe, expect, it } from 'bun:test'
import { calendarClock, lastRevealAt, nextRevealAt, parseCalendarDay, parseRevealDate, parseRevealSong, revealedDoors, revealTimeOf, zonedMidnightMs } from './calendar.js'
import type { ShowCalendar } from './types.js'

const jouluCalendar: ShowCalendar = {
  year: 2026,
  month: 12,
  startDay: 1,
  doors: 24,
  timeZone: 'Europe/Helsinki',
}

describe('calendar time-based reveal (Europe/Helsinki midnight)', () => {
  it('computes exact UTC epoch ms for midnight in Europe/Helsinki (UTC+2 in winter)', () => {
    // 2026-12-01 00:00:00 EET (UTC+2) === 2026-11-30T22:00:00.000Z
    expect(zonedMidnightMs(2026, 12, 1, 'Europe/Helsinki')).toBe(Date.parse('2026-11-30T22:00:00.000Z'))
    // 2026-12-24 00:00:00 EET (UTC+2) === 2026-12-23T22:00:00.000Z
    expect(zonedMidnightMs(2026, 12, 24, 'Europe/Helsinki')).toBe(Date.parse('2026-12-23T22:00:00.000Z'))
  })

  it('reveals 0 doors before Dec 1 00:00 FI time, and reveals each door at the exact second of FI midnight', () => {
    // 23:59:59 FI time on Nov 30 → 0 doors
    expect(revealedDoors(jouluCalendar, Date.parse('2026-11-30T21:59:59.000Z'))).toBe(0)
    // 00:00:00 FI time on Dec 1 → Door 1 opens!
    expect(revealedDoors(jouluCalendar, Date.parse('2026-11-30T22:00:00.000Z'))).toBe(1)
    // 23:59:59 FI time on Dec 1 → still 1 door
    expect(revealedDoors(jouluCalendar, Date.parse('2026-12-01T21:59:59.000Z'))).toBe(1)
    // 00:00:00 FI time on Dec 2 → Door 2 opens!
    expect(revealedDoors(jouluCalendar, Date.parse('2026-12-01T22:00:00.000Z'))).toBe(2)
    // 14:30 FI time on Dec 12 → 12 doors
    expect(revealedDoors(jouluCalendar, Date.parse('2026-12-12T12:30:00.000Z'))).toBe(12)
    // 00:00:00 FI time on Dec 24 → all 24 doors open!
    expect(revealedDoors(jouluCalendar, Date.parse('2026-12-23T22:00:00.000Z'))).toBe(24)
    // After Christmas and into the next year, all 24 doors remain open
    expect(revealedDoors(jouluCalendar, Date.parse('2026-12-25T10:00:00.000Z'))).toBe(24)
    expect(revealedDoors(jouluCalendar, Date.parse('2027-01-15T10:00:00.000Z'))).toBe(24)
  })

  it('computes revealTimeOf, lastRevealAt, and nextRevealAt accurately', () => {
    expect(revealTimeOf(jouluCalendar, 1)).toBe(Date.parse('2026-11-30T22:00:00.000Z'))
    expect(revealTimeOf(jouluCalendar, 5)).toBe(Date.parse('2026-12-04T22:00:00.000Z'))
    expect(lastRevealAt(jouluCalendar, Date.parse('2026-11-29T18:00:00.000Z'))).toBeNull()
    expect(lastRevealAt(jouluCalendar, Date.parse('2026-12-01T10:00:00.000Z'))).toBe(Date.parse('2026-11-30T22:00:00.000Z'))
    expect(lastRevealAt(jouluCalendar, Date.parse('2026-12-05T08:30:00.000Z'))).toBe(Date.parse('2026-12-04T22:00:00.000Z'))
    expect(lastRevealAt(jouluCalendar, Date.parse('2026-12-25T10:00:00.000Z'))).toBe(Date.parse('2026-12-23T22:00:00.000Z'))
    expect(lastRevealAt(jouluCalendar, Date.parse('2026-11-29T18:00:00.000Z'), 3)).toBe(Date.parse('2026-12-02T22:00:00.000Z'))
    expect(nextRevealAt(jouluCalendar, Date.parse('2026-11-29T18:00:00.000Z'))).toBe(Date.parse('2026-11-30T22:00:00.000Z'))
    expect(nextRevealAt(jouluCalendar, Date.parse('2026-12-01T10:00:00.000Z'))).toBe(Date.parse('2026-12-01T22:00:00.000Z'))
    expect(nextRevealAt(jouluCalendar, Date.parse('2026-12-24T00:00:00.000Z'))).toBeNull()
  })

  it('supports clamped CALENDAR_DAY override for pre-launch rehearsal', () => {
    const nov29 = Date.parse('2026-11-29T18:00:00.000Z')
    expect(revealedDoors(jouluCalendar, nov29, 0)).toBe(0)
    expect(revealedDoors(jouluCalendar, nov29, 5)).toBe(5)
    expect(revealedDoors(jouluCalendar, nov29, 99)).toBe(24)
    expect(parseCalendarDay(undefined)).toBeUndefined()
    expect(parseCalendarDay('')).toBeUndefined()
    expect(parseCalendarDay('abc')).toBeUndefined()
    expect(parseCalendarDay('0')).toBe(0)
    expect(parseCalendarDay('5')).toBe(5)
  })

  it('ticks a virtual calendarClock forward across midnight FI time for local rollover testing', () => {
    let real = 1_000_000
    const clock = calendarClock('2026-11-30T21:59:55.000Z', () => real)
    expect(revealedDoors(jouluCalendar, clock())).toBe(0)
    expect(nextRevealAt(jouluCalendar, clock())).toBe(Date.parse('2026-11-30T22:00:00.000Z'))
    // 4 seconds later → 23:59:59 FI time → still 0
    real += 4_000
    expect(revealedDoors(jouluCalendar, clock())).toBe(0)
    // 1 more second later → 00:00:00 FI time Dec 1 → Door 1 opens!
    real += 1_000
    expect(revealedDoors(jouluCalendar, clock())).toBe(1)
    expect(nextRevealAt(jouluCalendar, clock())).toBe(Date.parse('2026-12-01T22:00:00.000Z'))
  })

  it('parses ?reveal=YYYY-MM-DD and MM-DD preview dates in Europe/Helsinki', () => {
    const nov30 = parseRevealDate('2026-11-30', jouluCalendar)!
    expect(nov30).toBe(Date.parse('2026-11-29T22:00:00.000Z'))
    expect(revealedDoors(jouluCalendar, nov30)).toBe(0)

    const dec1 = parseRevealDate('2026-12-01', jouluCalendar)!
    expect(dec1).toBe(Date.parse('2026-11-30T22:00:00.000Z'))
    expect(revealedDoors(jouluCalendar, dec1)).toBe(1)

    const dec5Short = parseRevealDate('12-05', jouluCalendar)!
    expect(dec5Short).toBe(Date.parse('2026-12-04T22:00:00.000Z'))
    expect(revealedDoors(jouluCalendar, dec5Short)).toBe(5)

    const dec24 = parseRevealDate('2026-12-24', jouluCalendar)!
    expect(revealedDoors(jouluCalendar, dec24)).toBe(24)
    expect(nextRevealAt(jouluCalendar, dec24)).toBeNull()

    expect(parseRevealDate(null, jouluCalendar)).toBeUndefined()
    expect(parseRevealDate('', jouluCalendar)).toBeUndefined()
    expect(parseRevealDate('2026-02-31', jouluCalendar)).toBeUndefined()
    expect(parseRevealDate('2026-13-01', jouluCalendar)).toBeUndefined()
    expect(parseRevealDate('tomorrow', jouluCalendar)).toBeUndefined()
  })

  it('parses ?reveal=<songId> positive integer preview IDs for live Shows', () => {
    expect(parseRevealSong('3765')).toBe(3765n)
    expect(parseRevealSong(' 3,765 ')).toBe(3765n)
    expect(parseRevealSong('1')).toBe(1n)
    expect(parseRevealSong('999999999999999999999999')).toBe(999999999999999999999999n)
    expect(parseRevealSong(null)).toBeUndefined()
    expect(parseRevealSong('')).toBeUndefined()
    expect(parseRevealSong('0')).toBeUndefined()
    expect(parseRevealSong('-5')).toBeUndefined()
    expect(parseRevealSong('2026-12-05')).toBeUndefined()
    expect(parseRevealSong('abc')).toBeUndefined()
  })
})
