/**
 * Date math for the Calendar (ADR 0001). Values are strictly zero-padded ISO strings, parsed to
 * parts and computed in UTC. The only local-time read is `today()`.
 */

/** A Date: a strictly zero-padded ISO `YYYY-MM-DD` string for a real calendar date. */
export type IsoDate = `${number}-${number}-${number}`

/** A month: a strictly zero-padded ISO `YYYY-MM` string. */
export type IsoMonth = `${number}-${number}`

/** A Date range, inclusive at both ends, with `start <= end`. */
export interface DateRange {
  start: IsoDate
  end: IsoDate
}

export interface MonthParts {
  year: number
  /** 1–12 */
  month: number
}

export interface DateParts extends MonthParts {
  /** 1–31 */
  day: number
}

let DATE = /^(\d{4})-(\d{2})-(\d{2})$/
let MONTH = /^(\d{4})-(\d{2})$/

export function parseDate(value: unknown): DateParts | null {
  if (typeof value !== 'string') return null
  let match = DATE.exec(value)
  if (!match) return null
  let [year, month, day] = match.slice(1).map(Number)
  if (!isValidMonth(year, month) || day < 1 || day > daysInMonth(year, month)) return null
  return { year, month, day }
}

export function parseMonth(value: unknown): MonthParts | null {
  if (typeof value !== 'string') return null
  let match = MONTH.exec(value)
  if (!match) return null
  let [year, month] = match.slice(1).map(Number)
  if (!isValidMonth(year, month)) return null
  return { year, month }
}

export function isDate(value: unknown): value is IsoDate {
  return parseDate(value) !== null
}

export function isMonth(value: unknown): value is IsoMonth {
  return parseMonth(value) !== null
}

// Strictly zero-padded ISO strings sort lexically, so comparing the strings compares the dates.

/** Negative, zero or positive as `a` is before, equal to or after `b`. */
export function compareDates(a: IsoDate, b: IsoDate): -1 | 0 | 1 {
  return a < b ? -1 : a > b ? 1 : 0
}

/** Negative, zero or positive as `a` is before, equal to or after `b`. */
export function compareMonths(a: IsoMonth, b: IsoMonth): -1 | 0 | 1 {
  return a < b ? -1 : a > b ? 1 : 0
}

export function monthOf(date: IsoDate): IsoMonth {
  return date.slice(0, 7) as IsoMonth
}

export function formatDate({ year, month, day }: DateParts): IsoDate {
  return `${pad(year, 4)}-${pad(month, 2)}-${pad(day, 2)}` as IsoDate
}

export function formatMonth({ year, month }: MonthParts): IsoMonth {
  return `${pad(year, 4)}-${pad(month, 2)}` as IsoMonth
}

/**
 * The UTC timestamp of a Date's midnight (or a month's first day), for `Intl.DateTimeFormat` calls
 * made with `timeZone: 'UTC'`. Unlike `Date.UTC`, years 0–99 aren't mapped to 1900–1999.
 */
export function toUTC(value: IsoDate | IsoMonth): number {
  let [year, month, day = 1] = value.split('-').map(Number)
  let date = new Date(0)
  date.setUTCFullYear(year, month - 1, day)
  return date.getTime()
}

/** The user's local calendar date. This is the only local-time read in the Calendar. */
export function today(): IsoDate {
  let now = new Date()
  return formatDate({ year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() })
}

// The arguments are valid Dates (callers validate input with `parseDate` or `isDate` first), and
// every helper below computes in UTC, so DST and the local zone never shift a day.

export function addDays(date: IsoDate, amount: number): IsoDate {
  return fromUTC(toUTC(date) + amount * DAY)
}

/** Adds months, clamping the day to the end of the target month (Jan 31 + 1 month → Feb 28/29). */
export function addMonths(date: IsoDate, amount: number): IsoDate {
  let { year, month, day } = parseDate(date)!
  let target = shiftMonth({ year, month }, amount)
  return formatDate({ ...target, day: Math.min(day, daysInMonth(target.year, target.month)) })
}

/** Adds years, clamping Feb 29 to Feb 28 in a non-leap year. */
export function addYears(date: IsoDate, amount: number): IsoDate {
  return addMonths(date, amount * 12)
}

export function addMonthsToMonth(month: IsoMonth, amount: number): IsoMonth {
  return formatMonth(shiftMonth(parseMonth(month)!, amount))
}

/** 0 = Sunday … 6 = Saturday, as in `Date#getDay`. */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6

export function dayOfWeek(date: IsoDate): Weekday {
  return new Date(toUTC(date)).getUTCDay() as Weekday
}

/** The first Date of the week that holds `date`, for weeks starting on `weekStart`. */
export function startOfWeek(date: IsoDate, weekStart: Weekday): IsoDate {
  return addDays(date, -((dayOfWeek(date) - weekStart + 7) % 7))
}

/** The last Date of the week that holds `date`, for weeks starting on `weekStart`. */
export function endOfWeek(date: IsoDate, weekStart: Weekday): IsoDate {
  return addDays(startOfWeek(date, weekStart), 6)
}

export interface GridDay {
  date: IsoDate
  /** The Date belongs to the previous or next month and only fills the grid. */
  outsideMonth: boolean
}

/**
 * The layout of a month: always 6 weeks of 7 days, starting on `weekStart`, from the week that holds
 * the month's first day.
 */
export function monthWeeks(month: IsoMonth, weekStart: Weekday): GridDay[][] {
  let first = startOfWeek(`${month}-01` as IsoDate, weekStart)
  return Array.from({ length: 6 }, (_, week) =>
    Array.from({ length: 7 }, (_, day) => {
      let date = addDays(first, week * 7 + day)
      return { date, outsideMonth: monthOf(date) !== month }
    })
  )
}

export function daysInMonth(year: number, month: number) {
  if (month === 2) return isLeapYear(year) ? 29 : 28
  return month === 4 || month === 6 || month === 9 || month === 11 ? 30 : 31
}

const DAY = 24 * 60 * 60 * 1000

function fromUTC(time: number): IsoDate {
  let date = new Date(time)
  return formatDate({
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
  })
}

function shiftMonth({ year, month }: MonthParts, amount: number): MonthParts {
  let index = year * 12 + (month - 1) + amount
  return { year: Math.floor(index / 12), month: (((index % 12) + 12) % 12) + 1 }
}

function pad(value: number, length: number) {
  return String(value).padStart(length, '0')
}

function isValidMonth(year: number, month: number) {
  return year >= 1 && month >= 1 && month <= 12
}

function isLeapYear(year: number) {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0
}
