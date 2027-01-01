// Operational calendar: Asia/Kolkata. Storage: UTC.
//
// - A *calendar date* (admission, release, treatment day, report date) is stored as
//   00:00:00.000Z of the shelter's calendar day.
// - The calendar day of any stored instant is its Asia/Kolkata date. This also reads
//   older records written at server-local midnight correctly.
// - A *date-time* without a zone (from <input type="datetime-local">) is shelter wall
//   clock and is converted to UTC before storage.
//
// India observes no daylight saving, so a fixed offset is exact.

export const SHELTER_TIME_ZONE = 'Asia/Kolkata'
const OFFSET_MS = 330 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000

export function shelterDay(instant: Date | string | number): string {
  return new Date(new Date(instant).getTime() + OFFSET_MS).toISOString().slice(0, 10)
}

/** Null for missing or invalid historical values; never repairs or invents one. */
export function validShelterDay(instant: unknown): string | null {
  if (!(instant instanceof Date) && typeof instant !== 'string' && typeof instant !== 'number') return null
  const time = new Date(instant).getTime()
  return Number.isNaN(time) ? null : shelterDay(time)
}

export function today(now: Date = new Date()): string {
  return shelterDay(now)
}

export function isValidDay(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const parsed = new Date(`${value}T00:00:00.000Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}

export function dayToDate(day: string): Date {
  return new Date(`${day}T00:00:00.000Z`)
}

export function addDays(day: string, count: number): string {
  return new Date(dayToDate(day).getTime() + count * DAY_MS).toISOString().slice(0, 10)
}

export function diffDays(from: string, to: string): number {
  return Math.round((dayToDate(to).getTime() - dayToDate(from).getTime()) / DAY_MS)
}

const LOCAL_DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?$/
const ZONED_DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/

/** Returns null for anything that is not a real, unambiguous date-time. */
export function parseDateTime(value: string): Date | null {
  const local = LOCAL_DATE_TIME.test(value)
  if (!local && !ZONED_DATE_TIME.test(value)) return null
  if (!isValidDay(value.slice(0, 10))) return null
  const parsed = new Date(local ? `${value}+05:30` : value)
  return Number.isNaN(parsed.getTime()) ? null : parsed
}

/** Value for <input type="datetime-local">, in shelter wall clock. */
export function toDateTimeInput(value: Date | string | undefined | null): string {
  if (!value) return ''
  if (typeof value === 'string' && LOCAL_DATE_TIME.test(value)) return value.slice(0, 16)
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return ''
  return new Date(parsed.getTime() + OFFSET_MS).toISOString().slice(0, 16)
}
