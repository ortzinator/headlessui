import { env } from '../../utils/env'
import type { Weekday } from './date'

const FALLBACK_LOCALE = 'en-US'

/**
 * The locale to format with: the `locale` prop, else the page's `lang`, else the browser's
 * language, else `en-US`. The server always uses `en-US`, so SSR apps must pass `locale` to hydrate
 * without a mismatch.
 */
export function resolveLocale(locale: string | undefined): string {
  if (locale) return locale
  if (env.isServer) return FALLBACK_LOCALE
  return document.documentElement.lang || navigator.language || FALLBACK_LOCALE
}

export interface WeekInfo {
  firstDay: Weekday
  weekend: Weekday[]
}

// `Intl.Locale#getWeekInfo()` (Baseline 2026) and the older, non-standard `weekInfo` getter (Chrome
// 99–129, Safari 15.4–16) both number days 1 = Monday … 7 = Sunday.
interface NativeWeekInfo {
  firstDay: number
  weekend: number[]
}

interface LocaleWithWeekInfo {
  getWeekInfo?: () => NativeWeekInfo | undefined
  weekInfo?: NativeWeekInfo
}

function toWeekday(day: number) {
  return (day % 7) as Weekday
}

/**
 * The locale's first day of the week and its weekend, from `Intl`. Without `Intl` week data, the
 * week starts on Monday and the weekend is Saturday and Sunday. There's no CLDR table.
 */
export function weekInfo(locale: string): WeekInfo {
  let native: NativeWeekInfo | undefined
  if (typeof Intl.Locale === 'function') {
    let instance = new Intl.Locale(locale) as unknown as LocaleWithWeekInfo
    native = typeof instance.getWeekInfo === 'function' ? instance.getWeekInfo() : instance.weekInfo
  }

  return {
    firstDay: native?.firstDay ? toWeekday(native.firstDay) : 1,
    weekend: native?.weekend ? native.weekend.map(toWeekday) : [6, 0],
  }
}
