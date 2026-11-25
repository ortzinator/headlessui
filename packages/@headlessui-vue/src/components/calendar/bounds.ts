import { computed } from 'vue'
import { compareDates, isDate, type IsoDate } from './date'
import { useDevWarning } from './dev-warning'

/** The inclusive `min` and `max` bounds. An invalid bound is ignored, and `min > max` ignores both. */
export function useBounds(min: () => unknown, max: () => unknown) {
  useDevWarning(
    () => [min(), max()] as const,
    ([min, max]) => {
      let messages: string[] = []
      for (let [name, bound] of [
        ['min', min],
        ['max', max],
      ] as const) {
        if (bound == null || isDate(bound)) continue
        messages.push(
          `<Calendar /> received an invalid ${name}: ${JSON.stringify(bound)}. ` +
            `Expected a YYYY-MM-DD date. The ${name} is ignored.`
        )
      }
      if (isDate(min) && isDate(max) && compareDates(min, max) > 0) {
        messages.push(
          `<Calendar /> received a min (${min}) after its max (${max}). Both are ignored.`
        )
      }
      return messages
    }
  )

  let bounds = computed(() => {
    let minDate = isDate(min()) ? (min() as IsoDate) : null
    let maxDate = isDate(max()) ? (max() as IsoDate) : null
    if (minDate !== null && maxDate !== null && compareDates(minDate, maxDate) > 0) {
      return { min: null, max: null }
    }
    return { min: minDate, max: maxDate }
  })

  function isOutOfRange(date: IsoDate) {
    let { min, max } = bounds.value
    return (
      (min !== null && compareDates(date, min) < 0) || (max !== null && compareDates(date, max) > 0)
    )
  }

  /** The nearest date to `date` within the bounds. */
  function clamp(date: IsoDate): IsoDate {
    let { min, max } = bounds.value
    if (min !== null && compareDates(date, min) < 0) return min
    if (max !== null && compareDates(date, max) > 0) return max
    return date
  }

  return { bounds, isOutOfRange, clamp }
}
