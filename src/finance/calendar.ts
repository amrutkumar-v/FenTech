/**
 * Pure calendar arithmetic on 'yyyy-MM-dd' strings.
 *
 * Everything runs on UTC day numbers, so results never depend on the machine's
 * time zone or daylight saving. Shared by the server and the browser.
 */

const DAY_MS = 86_400_000

export function toDayNumber(iso: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  if (!m) throw new Error(`Invalid date: "${iso}"`)
  const [y, mo, da] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const ms = Date.UTC(y, mo - 1, da)
  const dt = new Date(ms)
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== da) {
    throw new Error(`Invalid date: "${iso}"`)
  }
  return ms / DAY_MS
}

export function fromDayNumber(n: number): string {
  return new Date(n * DAY_MS).toISOString().slice(0, 10)
}

export function isISODate(value: unknown): value is string {
  if (typeof value !== 'string') return false
  try {
    toDayNumber(value)
    return true
  } catch {
    return false
  }
}

export function addDays(iso: string, days: number): string {
  return fromDayNumber(toDayNumber(iso) + days)
}

/** Whole days from a to b (b − a). */
export function daysBetween(a: string, b: string): number {
  return toDayNumber(b) - toDayNumber(a)
}

/**
 * Add calendar months, keeping the day of month of `iso` and falling back to
 * the last day of a shorter month. Always call it with the original anchor
 * date: 31 Jan + 1 = 28 Feb, 31 Jan + 2 = 31 Mar (no drift to the 28th).
 */
export function addMonths(iso: string, months: number): string {
  toDayNumber(iso)
  const [y, m, day] = iso.split('-').map(Number) as [number, number, number]
  const index = y * 12 + (m - 1) + months
  const year = Math.floor(index / 12)
  const month = index - year * 12
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  return new Date(Date.UTC(year, month, Math.min(day, lastDay))).toISOString().slice(0, 10)
}

export function minDate(a: string, b: string): string {
  return a < b ? a : b
}

export function maxDate(a: string, b: string): string {
  return a > b ? a : b
}
