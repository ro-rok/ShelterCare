import { describe, expect, it } from 'vitest'
import { addDays, diffDays, isValidDay, parseDateTime, shelterDay, toDateTimeInput } from '@/lib/domain/calendar'

describe('shelter calendar (Asia/Kolkata)', () => {
  it('rolls over at 18:30 UTC, which is midnight in India', () => {
    expect(shelterDay('2026-03-10T18:29:59.999Z')).toBe('2026-03-10')
    expect(shelterDay('2026-03-10T18:30:00.000Z')).toBe('2026-03-11')
  })

  it('reads a stored calendar date and a legacy server-local midnight as the same day', () => {
    expect(shelterDay('2026-03-10T00:00:00.000Z')).toBe('2026-03-10')
    expect(shelterDay('2026-03-09T18:30:00.000Z')).toBe('2026-03-10')
  })

  it('treats a time without a zone as Indian wall clock', () => {
    expect(parseDateTime('2026-03-10T10:00')!.toISOString()).toBe('2026-03-10T04:30:00.000Z')
    expect(toDateTimeInput('2026-03-10T04:30:00.000Z')).toBe('2026-03-10T10:00')
    expect(toDateTimeInput('2026-03-10T10:00')).toBe('2026-03-10T10:00')
  })

  it('rejects impossible or ambiguous values', () => {
    for (const value of ['2026-02-30T10:00', '10/03/2026', 'tomorrow', '2026-03-10', '']) {
      expect(parseDateTime(value)).toBeNull()
    }
    expect(isValidDay('2026-02-29')).toBe(false)
    expect(isValidDay('2028-02-29')).toBe(true)
  })

  it('counts whole days across month ends', () => {
    expect(addDays('2026-01-30', 3)).toBe('2026-02-02')
    expect(diffDays('2026-02-27', '2026-03-05')).toBe(6)
  })
})
