import { computed } from 'vue'
import { useControllable } from '../../hooks/use-controllable'
import { compareDates, isDate, type DateRange, type IsoDate } from './date'
import { useDevWarning } from './dev-warning'

export function isRange(value: unknown): value is DateRange {
  if (typeof value !== 'object' || value === null) return false
  let { start, end } = value as Partial<DateRange>
  return isDate(start) && isDate(end) && compareDates(start, end) <= 0
}

/** The range from `a` to `b`, whichever comes first. */
export function rangeBetween(a: IsoDate, b: IsoDate): DateRange {
  return compareDates(a, b) <= 0 ? { start: a, end: b } : { start: b, end: a }
}

/** Identifies a range across copies of it. */
export function rangeKey({ start, end }: DateRange) {
  return `${start}/${end}`
}

/**
 * The Calendar's `v-model`: single mode's date, or range mode's committed range. A value of the
 * wrong shape for the mode gets a warning and is treated as empty.
 */
export function useCalendarValue(options: {
  modelValue: () => unknown
  defaultValue: () => unknown
  range: () => boolean
  onChange: (value: IsoDate | DateRange) => void
}) {
  let [rawValue, setValue] = useControllable(
    computed(options.modelValue),
    (value: unknown) => options.onChange(value as IsoDate | DateRange),
    computed(options.defaultValue)
  )

  useDevWarning(
    () => [rawValue.value, options.range()] as const,
    ([raw, range]) => {
      if (raw == null) return null
      let json = JSON.stringify(raw)
      let { start, end } = (typeof raw === 'object' ? raw : {}) as Partial<DateRange>
      let message: string
      if (!range) {
        if (isDate(raw)) return null
        message =
          start !== undefined && end !== undefined
            ? `<Calendar /> received a range: ${json}, but range is not set. ` +
              'Expected a YYYY-MM-DD date or null.'
            : `<Calendar /> received an invalid value: ${json}. ` +
              'Expected a YYYY-MM-DD date or null.'
      } else {
        if (isRange(raw)) return null
        message = isDate(raw)
          ? `<Calendar range /> received a date: ${json}, but range is set. ` +
            'Expected a { start, end } range or null.'
          : isDate(start) && isDate(end)
            ? `<Calendar range /> received a range whose start (${start}) is after its end ` +
              `(${end}).`
            : `<Calendar range /> received an invalid value: ${json}. ` +
              'Expected a { start, end } range of YYYY-MM-DD dates or null.'
      }
      return `${message} It is treated as empty.`
    }
  )

  let value = computed(() => (!options.range() && isDate(rawValue.value) ? rawValue.value : null))
  let committed = computed(() =>
    options.range() && isRange(rawValue.value) ? rawValue.value : null
  )

  return {
    /** Single mode's date. */
    value,
    /** Range mode's committed range. */
    committed,
    setValue,
    /** The date the tab stop goes to for the value: the date, or the range's start. */
    valueDate: computed(() => (options.range() ? committed.value?.start ?? null : value.value)),
    /** Identifies the value across copies of the same range. */
    valueKey: computed(() =>
      options.range() ? committed.value && rangeKey(committed.value) : value.value
    ),
  }
}
