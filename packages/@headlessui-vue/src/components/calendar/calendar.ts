import {
  cloneVNode,
  computed,
  defineComponent,
  h,
  inject,
  isVNode,
  nextTick,
  provide,
  ref,
  watch,
  type ComputedRef,
  type InjectionKey,
  type PropType,
  type Ref,
} from 'vue'
import { useControllable } from '../../hooks/use-controllable'
import { useOutsideClick } from '../../hooks/use-outside-click'
import { useResolveButtonType } from '../../hooks/use-resolve-button-type'
import { Hidden, Features as HiddenFeatures } from '../../internal/hidden'
import { Keys } from '../../keyboard'
import { dom } from '../../utils/dom'
import { objectToFormEntries } from '../../utils/form'
import { compact, render } from '../../utils/render'
import {
  addDays,
  addMonths,
  addMonthsToMonth,
  addYears,
  compareDates,
  compareMonths,
  dayOfWeek,
  endOfWeek,
  isDate,
  isMonth,
  today as localToday,
  monthOf,
  monthWeeks,
  parseMonth,
  startOfWeek,
  toUTC,
  type DateRange,
  type IsoDate,
  type IsoMonth,
  type Weekday,
} from './date'
import { resolveLocale, weekInfo } from './locale'

export type { DateRange, IsoDate, IsoMonth } from './date'

declare let __DEV__: boolean

/** One day of a `Month`; the same fields as the `CalendarCell` slot props. */
export interface Day {
  date: IsoDate
  label: string
  number: string
  weekend: boolean
  selected: boolean
  today: boolean
  /** Holds the roving tab stop. */
  focused: boolean
  /** `isDateDisabled` returns true, or the root is `disabled`. */
  disabled: boolean
  /** Before `min` or after `max`. */
  outOfRange: boolean
  outsideMonth: boolean
  /** An end of the displayed range. */
  rangeStart: boolean
  rangeEnd: boolean
  /** Inside the displayed range, ends included. */
  inRange: boolean
}

export interface Month {
  /** `YYYY-MM` */
  key: IsoMonth
  label: string
  /** 7 items, starting on the week-start day */
  weekdays: { short: string; long: string }[]
  /** Always 6 weeks of 7 days */
  weeks: Day[][]
}

function createFormatters(locale: string) {
  // Every `Intl.DateTimeFormat` gets `timeZone: 'UTC'` and a `toUTC` value, or zones west of UTC
  // show the previous day.
  let format = (options: Intl.DateTimeFormatOptions) => {
    let formatter = new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' })
    return (value: IsoDate | IsoMonth) => formatter.format(toUTC(value))
  }
  return {
    monthLabel: format({ month: 'long', year: 'numeric' }),
    monthRange: (() => {
      let formatter = new Intl.DateTimeFormat(locale, {
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
      })
      return (first: IsoMonth, last: IsoMonth) => formatter.formatRange(toUTC(first), toUTC(last))
    })(),
    weekdayShort: format({ weekday: 'short' }),
    weekdayLong: format({ weekday: 'long' }),
    dayLabel: format({ dateStyle: 'full' }),
    dayNumber: format({ day: 'numeric' }),
    dateRange: (() => {
      let formatter = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' })
      return (start: IsoDate, end: IsoDate) => formatter.formatRange(toUTC(start), toUTC(end))
    })(),
  }
}

type Formatters = ReturnType<typeof createFormatters>

interface CalendarState {
  /** The `range` prop. */
  range: ComputedRef<boolean>
  /** The value in single mode. */
  value: ComputedRef<IsoDate | null>
  /** The range the cells show in range mode: the preview while pending, else the committed range. */
  displayedRange: ComputedRef<DateRange | null>
  today: Ref<IsoDate>
  /** The date holding the roving tab stop. */
  focusedDate: Ref<IsoDate>
  formatters: ComputedRef<Formatters>
  weekend: ComputedRef<Weekday[]>
  /** The root's `disabled`. */
  disabled: ComputedRef<boolean>
  isOutOfRange(date: IsoDate): boolean
  /** `isDateDisabled`, or the root's `disabled`. */
  isDisabled(date: IsoDate): boolean
  /** The cell under the pointer while it's over a grid: the preview runs to it. */
  hover(date: IsoDate | null): void
  /** Drops a Pending range, bringing back the committed one. Returns whether one was pending. */
  cancel(): boolean
  /** Picks `date`: the value in single mode, an anchor or a commit in range mode. */
  select(date: IsoDate): void
  /** Moves the roving tab stop, and DOM focus, to `date`, showing its month. */
  focus(date: IsoDate): void
  /** The date a key moves focus to from `date`, or `null` when the key doesn't move focus. */
  target(date: IsoDate, event: KeyboardEvent): IsoDate | null
  /** Moves the visible months by `amount` and announces the heading. DOM focus stays put. */
  page(amount: -1 | 1): void
  /** Whether `page(amount)` is blocked by the bounds or the root's `disabled`. */
  isPageDisabled(amount: -1 | 1): boolean
}

let CalendarContext = Symbol('CalendarContext') as InjectionKey<CalendarState>
let CalendarGridContext = Symbol('CalendarGridContext') as InjectionKey<ComputedRef<Month>>

function useContext<T>(key: InjectionKey<T>, component: string, parent: string) {
  let context = inject(key, null)
  if (context === null) {
    let err = new Error(`<${component} /> is missing a parent <${parent} /> component.`)
    if (Error.captureStackTrace) Error.captureStackTrace(err, useContext)
    throw err
  }
  return context
}

/** A cell's state, resolved against the month of the grid that shows it. */
function resolveDay(api: CalendarState, month: IsoMonth, date: IsoDate): Day {
  let outsideMonth = monthOf(date) !== month
  let outOfRange = api.isOutOfRange(date)
  let range = api.displayedRange.value
  let inRange = range !== null && date >= range.start && date <= range.end
  return {
    date,
    label: api.formatters.value.dayLabel(date),
    number: api.formatters.value.dayNumber(date),
    weekend: api.weekend.value.includes(dayOfWeek(date)),
    selected: api.value.value === date || inRange,
    today: api.today.value === date,
    focused: !outsideMonth && !outOfRange && !api.disabled.value && api.focusedDate.value === date,
    disabled: api.isDisabled(date),
    outOfRange,
    outsideMonth,
    rangeStart: range?.start === date,
    rangeEnd: range?.end === date,
    inRange,
  }
}

/** How many months `to` is after `from`. */
function monthsBetween(from: IsoMonth, to: IsoMonth) {
  let a = parseMonth(from)!
  let b = parseMonth(to)!
  return (b.year - a.year) * 12 + (b.month - a.month)
}

function isRange(value: unknown): value is DateRange {
  if (typeof value !== 'object' || value === null) return false
  let { start, end } = value as Partial<DateRange>
  return isDate(start) && isDate(end) && compareDates(start, end) <= 0
}

/** `a` and `b` in order. */
function ordered(a: IsoDate, b: IsoDate): DateRange {
  return compareDates(a, b) <= 0 ? { start: a, end: b } : { start: b, end: a }
}

function isMonthCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0
}

// ---

export let Calendar = defineComponent({
  name: 'Calendar',
  emits: {
    'update:modelValue': (_value: IsoDate | DateRange) => true,
    'update:visibleMonth': (_value: IsoMonth) => true,
  },
  props: {
    as: { type: [Object, String], default: 'div' },
    // Not type-checked by Vue: an invalid value gets our own warning and is treated as empty.
    // A `{ start, end }` range with `range`, else a date.
    modelValue: {
      type: null as unknown as PropType<IsoDate | DateRange | null>,
      default: undefined,
    },
    defaultValue: {
      type: null as unknown as PropType<IsoDate | DateRange | null>,
      default: undefined,
    },
    /** Selects a `{ start, end }` range in two picks. Changing it drops a Pending range. */
    range: { type: Boolean, default: false },
    /**
     * A BCP 47 tag. Defaults to the page's `lang`, then the browser's language, then `en-US`. The
     * server always renders `en-US`, so SSR apps must pass `locale` to hydrate without a mismatch.
     */
    locale: { type: String, default: undefined },
    /** 0 = Sunday … 6 = Saturday. Defaults to the locale's first day, else Monday. */
    weekStartsOn: { type: Number as PropType<Weekday>, default: undefined },
    /** No cell takes focus or accepts a click, and Prev/Next are disabled. */
    disabled: { type: Boolean, default: false },
    /**
     * Submits the value with a form: `name=YYYY-MM-DD`, or `name[start]` and `name[end]` in range
     * mode. A Pending range submits the committed one, and no value submits nothing.
     */
    name: { type: String, default: undefined },
    /** The `id` of the form the hidden inputs belong to, as on Listbox. */
    form: { type: String, default: undefined },
    // Inclusive bounds. Not type-checked by Vue: an invalid bound gets our own warning and is ignored.
    min: { type: null as unknown as PropType<IsoDate>, default: undefined },
    max: { type: null as unknown as PropType<IsoDate>, default: undefined },
    /** Marks Disabled dates: they still take focus, but can't be selected. */
    isDateDisabled: { type: Function as PropType<(date: IsoDate) => boolean>, default: undefined },
    // How many consecutive months are shown. Not type-checked by Vue: an invalid count gets our own
    // warning and is treated as 1.
    months: { type: null as unknown as PropType<number>, default: 1 },
    /**
     * The first visible month (`YYYY-MM`), for `v-model:visibleMonth`. Not clamped to the bounds.
     * Setting it from outside moves the tab stop by as many months and announces the heading. There
     * are no month or year components; bind your own controls, such as a year `<select>`:
     *
     * ```vue
     * <Calendar v-model="value" v-model:visibleMonth="visibleMonth" v-slot="{ months }">
     *   <select
     *     aria-label="Year"
     *     :value="visibleMonth.slice(0, 4)"
     *     @change="visibleMonth = `${$event.target.value}${visibleMonth.slice(4)}`"
     *   >
     *     <option v-for="year in [2025, 2026, 2027]" :key="year" :value="String(year)">
     *       {{ year }}
     *     </option>
     *   </select>
     *   <CalendarGrid v-for="month in months" :key="month.key" :month="month">…</CalendarGrid>
     * </Calendar>
     * ```
     */
    // Not type-checked by Vue: an invalid month gets our own warning, and is ignored.
    visibleMonth: { type: null as unknown as PropType<IsoMonth>, default: undefined },
    defaultVisibleMonth: { type: null as unknown as PropType<IsoMonth>, default: undefined },
  },
  inheritAttrs: false,
  setup(props, { emit, attrs, slots }) {
    let [rawValue, theirOnChange] = useControllable(
      computed(() => props.modelValue),
      (value: unknown) => emit('update:modelValue', value as IsoDate | DateRange),
      computed(() => props.defaultValue)
    )

    // Single mode's date, and range mode's committed range. A value of the wrong shape for the mode
    // is treated as empty.
    let value = computed(() => (!props.range && isDate(rawValue.value) ? rawValue.value : null))
    let committed = computed(() => (props.range && isRange(rawValue.value) ? rawValue.value : null))

    // The first pick of a Pending range, and the cell under the pointer while it's over a grid.
    let anchor = ref<IsoDate | null>(null)
    let hovered = ref<IsoDate | null>(null)

    // The date the tab stop goes to for the value: the date, or the range's start.
    let valueDate = computed(() => (props.range ? committed.value?.start ?? null : value.value))
    // Identifies the value across copies of the same range.
    let valueKey = computed(() =>
      props.range
        ? committed.value && `${committed.value.start}/${committed.value.end}`
        : value.value
    )
    // The key of the range this Calendar just committed, so its echo isn't an outside change.
    let commitKey: string | null = null

    watch(
      [rawValue, () => props.range] as const,
      ([raw, range]) => {
        if (!__DEV__ || raw == null) return
        let json = JSON.stringify(raw)
        let { start, end } = (typeof raw === 'object' ? raw : {}) as Partial<DateRange>
        let message: string | null = null
        if (!range) {
          if (isDate(raw)) return
          message =
            start !== undefined && end !== undefined
              ? `<Calendar /> received a range: ${json}, but range is not set. ` +
                'Expected a YYYY-MM-DD date or null.'
              : `<Calendar /> received an invalid value: ${json}. ` +
                'Expected a YYYY-MM-DD date or null.'
        } else {
          if (isRange(raw)) return
          message = isDate(raw)
            ? `<Calendar range /> received a date: ${json}, but range is set. ` +
              'Expected a { start, end } range or null.'
            : isDate(start) && isDate(end)
              ? `<Calendar range /> received a range whose start (${start}) is after its end ` +
                `(${end}).`
              : `<Calendar range /> received an invalid value: ${json}. ` +
                'Expected a { start, end } range of YYYY-MM-DD dates or null.'
        }
        console.warn(`${message} It is treated as empty.`)
      },
      { immediate: true }
    )

    // An invalid bound is ignored, and `min > max` ignores both.
    let bounds = computed(() => {
      let min = isDate(props.min) ? props.min : null
      let max = isDate(props.max) ? props.max : null
      if (min !== null && max !== null && compareDates(min, max) > 0)
        return { min: null, max: null }
      return { min, max }
    })

    watch(
      () => [props.min, props.max] as const,
      ([min, max]) => {
        if (!__DEV__) return
        for (let [name, bound] of [
          ['min', min],
          ['max', max],
        ] as const) {
          if (bound == null || isDate(bound)) continue
          console.warn(
            `<Calendar /> received an invalid ${name}: ${JSON.stringify(bound)}. ` +
              `Expected a YYYY-MM-DD date. The ${name} is ignored.`
          )
        }
        if (isDate(min) && isDate(max) && compareDates(min, max) > 0) {
          console.warn(
            `<Calendar /> received a min (${min}) after its max (${max}). Both are ignored.`
          )
        }
      },
      { immediate: true }
    )

    function isOutOfRange(date: IsoDate) {
      let { min, max } = bounds.value
      return (min !== null && date < min) || (max !== null && date > max)
    }

    /** The nearest date to `date` within the bounds. */
    function clamp(date: IsoDate): IsoDate {
      let { min, max } = bounds.value
      if (min !== null && date < min) return min
      if (max !== null && date > max) return max
      return date
    }

    let count = computed(() => (isMonthCount(props.months) ? props.months : 1))

    watch(
      () => props.months,
      (months) => {
        if (!__DEV__ || isMonthCount(months)) return
        console.warn(
          `<Calendar /> received an invalid months: ${JSON.stringify(months)}. ` +
            'Expected a positive integer. It is treated as 1.'
        )
      },
      { immediate: true }
    )

    let today = ref(localToday())
    // The roving tab stop. Keys and clicks move it through `api.focus`. It starts on the value if it's
    // in range, else today if it's in range, else the nearest bound.
    let focusedDate = ref<IsoDate>(
      valueDate.value !== null && !isOutOfRange(valueDate.value)
        ? valueDate.value
        : clamp(today.value)
    )

    let [rawVisibleMonth, setVisibleMonth] = useControllable(
      computed(() => props.visibleMonth),
      (month: unknown) => emit('update:visibleMonth', month as IsoMonth),
      computed(() => props.defaultVisibleMonth)
    )

    watch(
      rawVisibleMonth,
      (raw) => {
        if (!__DEV__ || raw == null || isMonth(raw)) return
        console.warn(
          `<Calendar /> received an invalid visibleMonth: ${JSON.stringify(raw)}. ` +
            'Expected a YYYY-MM month. It is ignored.'
        )
      },
      { immediate: true }
    )

    // The first visible month. A valid `visibleMonth` sets it; otherwise it's the tab stop's month.
    let firstMonth = ref<IsoMonth>(
      isMonth(rawVisibleMonth.value) ? rawVisibleMonth.value : monthOf(focusedDate.value)
    )
    let lastMonth = computed(() => addMonthsToMonth(firstMonth.value, count.value - 1))

    function isShown(month: IsoMonth) {
      return (
        compareMonths(month, firstMonth.value) >= 0 && compareMonths(month, lastMonth.value) <= 0
      )
    }

    // A window set by `visibleMonth` that doesn't show the initial tab stop moves it by as many months.
    if (!isShown(monthOf(focusedDate.value))) {
      let amount = monthsBetween(monthOf(focusedDate.value), firstMonth.value)
      focusedDate.value = clamp(addMonths(focusedDate.value, amount))
    }

    // A runtime `months` change keeps the first month and adds or removes grids at the end. A tab
    // stop in a removed month moves to the same day in the new last month. DOM focus stays put,
    // nothing is announced and nothing is emitted, because the first month didn't change.
    watch(count, () => {
      let amount = monthsBetween(monthOf(focusedDate.value), lastMonth.value)
      if (amount < 0) focusedDate.value = clamp(addMonths(focusedDate.value, amount))
    })

    function showMonth(month: IsoMonth) {
      if (month === firstMonth.value) return
      firstMonth.value = month
      setVisibleMonth(month)
    }

    /** Shifts the months just far enough to show `month`: it becomes the last shown month going
     * forward, or the first going back. */
    function reveal(month: IsoMonth) {
      if (compareMonths(month, firstMonth.value) < 0) showMonth(month)
      else if (compareMonths(month, lastMonth.value) > 0) {
        showMonth(addMonthsToMonth(month, 1 - count.value))
      }
    }

    // What the live region says. Each announcement is a new node, so a screen reader reads it even
    // when it repeats the last one's text.
    let announcement = ref<{ text: string; id: number } | null>(null)
    function announce(text: string) {
      announcement.value = { text, id: (announcement.value?.id ?? 0) + 1 }
    }

    let locale = computed(() => resolveLocale(props.locale))
    let localeWeek = computed(() => weekInfo(locale.value))
    let weekStart = computed(() => props.weekStartsOn ?? localeWeek.value.firstDay)
    let formatters = computed(() => createFormatters(locale.value))

    let rootRef = ref<HTMLElement | null>(null)

    // Read on each keydown, so a direction change needs no re-render.
    function isRtl() {
      let root = dom(rootRef)
      if (!root) return false
      return getComputedStyle(root).direction === 'rtl'
    }

    let displayedRange = computed(() => {
      if (anchor.value === null) return committed.value
      return ordered(anchor.value, hovered.value ?? focusedDate.value)
    })

    let api: CalendarState = {
      range: computed(() => props.range),
      value,
      displayedRange,
      today,
      focusedDate,
      formatters,
      weekend: computed(() => localeWeek.value.weekend),
      disabled: computed(() => props.disabled),
      isOutOfRange,
      hover(date) {
        hovered.value = date
      },
      cancel() {
        if (anchor.value === null) return false
        anchor.value = null
        return true
      },
      isDisabled(date) {
        return props.disabled || (props.isDateDisabled?.(date) ?? false)
      },
      select(date) {
        if (isOutOfRange(date) || api.isDisabled(date)) return
        if (!props.range) {
          if (value.value !== date) theirOnChange(date)
          return
        }
        if (anchor.value === null) {
          anchor.value = date
          return
        }
        let range = ordered(anchor.value, date)
        anchor.value = null
        // Only the immediate echo of this commit is ours: a parent that ignores it never echoes it.
        commitKey = `${range.start}/${range.end}`
        nextTick(() => (commitKey = null))
        announce(formatters.value.dateRange(range.start, range.end))
        theirOnChange(range)
      },
      focus(date) {
        if (props.disabled) return
        date = clamp(date)
        focusedDate.value = date
        reveal(monthOf(date))
        nextTick(() => {
          dom(rootRef)?.querySelector<HTMLElement>('[role="gridcell"][tabindex="0"]')?.focus()
        })
      },
      target(date, event) {
        let back = isRtl() ? 1 : -1
        switch (event.key) {
          case Keys.ArrowLeft:
            return addDays(date, back)
          case Keys.ArrowRight:
            return addDays(date, -back)
          case Keys.ArrowUp:
            return addDays(date, -7)
          case Keys.ArrowDown:
            return addDays(date, 7)
          case Keys.Home:
            return startOfWeek(date, weekStart.value)
          case Keys.End:
            return endOfWeek(date, weekStart.value)
          case Keys.PageUp:
            return event.shiftKey ? addYears(date, -1) : addMonths(date, -1)
          case Keys.PageDown:
            return event.shiftKey ? addYears(date, 1) : addMonths(date, 1)
          default:
            return null
        }
      },
      page(amount) {
        if (api.isPageDisabled(amount)) return
        showMonth(addMonthsToMonth(firstMonth.value, amount))
        if (!isShown(monthOf(focusedDate.value))) {
          focusedDate.value = clamp(addMonths(focusedDate.value, amount))
        }
        announce(heading.value)
      },
      isPageDisabled(amount) {
        if (props.disabled) return true
        let { min, max } = bounds.value
        let list = months.value
        // The month before the first visible one ends before `min`, or the month after the last one
        // starts after `max`.
        if (amount < 0) {
          return min !== null && compareMonths(addMonthsToMonth(list[0].key, -1), monthOf(min)) < 0
        }
        let last = list[list.length - 1].key
        return max !== null && compareMonths(addMonthsToMonth(last, 1), monthOf(max)) > 0
      },
    }

    provide(CalendarContext, api)

    // Blur drops a Pending range and never commits it: focus leaving the root, or a click outside it.
    watch(() => props.range, api.cancel)
    useOutsideClick(
      rootRef,
      api.cancel,
      computed(() => anchor.value !== null)
    )

    function handleFocusOut(event: FocusEvent) {
      let root = dom(rootRef)
      if (anchor.value === null || !root) return
      if (event.relatedTarget instanceof Node && root.contains(event.relatedTarget)) return
      // Focus can drop to the body for a moment while a key move re-renders the grids, so check
      // where it settles.
      nextTick(() => {
        if (!root!.contains(document.activeElement)) api.cancel()
      })
    }

    let months = computed<Month[]>(() => {
      let { monthLabel, weekdayShort, weekdayLong } = formatters.value
      return Array.from({ length: count.value }, (_, i) => {
        let key = addMonthsToMonth(firstMonth.value, i)
        let weeks = monthWeeks(key, weekStart.value).map((week) =>
          week.map(({ date }) => resolveDay(api, key, date))
        )
        return {
          key,
          label: monthLabel(key),
          weekdays: weeks[0].map(({ date }) => ({
            short: weekdayShort(date),
            long: weekdayLong(date),
          })),
          weeks,
        }
      })
    })

    let heading = computed(() => {
      let list = months.value
      return formatters.value.monthRange(list[0].key, list[list.length - 1].key)
    })

    // Outside changes. DOM focus never moves here.
    // - `visibleMonth` set from outside (not our own emit echoed back) shows that month without
    //   emitting, moves the tab stop by as many months and announces the heading. A value set in the
    //   same tick takes the tab stop instead, if the new window shows it.
    // - Any other value change (a single-mode pick in the Calendar is already focused and shown, so
    //   it's a no-op) moves the tab stop to the value (a range's start) if it's in range, and shifts
    //   the months just far enough to show it, quietly. `null` or an out-of-range value leaves
    //   everything put. In range mode it also drops a Pending range; a range this Calendar just
    //   committed is not an outside change.
    watch([rawVisibleMonth, valueKey], ([month, key], [, oldKey]) => {
      let date = valueDate.value
      let changed = key !== oldKey
      let ours = changed && key !== null && key === commitKey
      if (changed) commitKey = null
      if (changed && !ours) anchor.value = null
      let valueChanged = changed && !ours && date !== null && !isOutOfRange(date)

      if (isMonth(month) && month !== firstMonth.value) {
        let amount = monthsBetween(firstMonth.value, month)
        firstMonth.value = month
        focusedDate.value =
          valueChanged && isShown(monthOf(date!))
            ? date!
            : clamp(addMonths(focusedDate.value, amount))
        announce(heading.value)
        return
      }

      if (!valueChanged) return
      focusedDate.value = date!
      reveal(monthOf(date!))
    })

    return () => {
      let {
        modelValue,
        defaultValue,
        locale,
        weekStartsOn,
        disabled,
        min,
        max,
        isDateDisabled,
        months: _months,
        range,
        visibleMonth,
        defaultVisibleMonth,
        name,
        form,
        ...theirProps
      } = props
      // Never the preview: while pending, the committed range is what gets submitted.
      let submitted = range ? committed.value : value.value
      let slot = {
        months: months.value,
        heading: heading.value,
        focusedDate: focusedDate.value,
        visibleMonth: firstMonth.value,
        anchor: anchor.value,
        disabled: props.disabled,
        pending: anchor.value !== null,
      }

      return render({
        ourProps: { ref: rootRef, onFocusout: handleFocusOut },
        theirProps: { ...attrs, ...theirProps },
        slot,
        attrs,
        slots: {
          ...slots,
          default: (slot: Record<string, unknown>) => [
            ...(slots.default?.(slot) ?? []),
            h(Hidden, { 'aria-live': 'polite' }, () =>
              announcement.value
                ? h('span', { key: announcement.value.id }, announcement.value.text)
                : null
            ),
            ...(name != null && submitted != null
              ? objectToFormEntries({ [name]: submitted }).map(([name, value]) =>
                  h(
                    Hidden,
                    compact({
                      features: HiddenFeatures.Hidden,
                      key: name,
                      as: 'input',
                      type: 'hidden',
                      hidden: true,
                      readOnly: true,
                      form,
                      disabled,
                      name,
                      value,
                    })
                  )
                )
              : []),
          ],
        },
        name: 'Calendar',
      })
    }
  },
})

// ---

export let CalendarGrid = defineComponent({
  name: 'CalendarGrid',
  props: {
    as: { type: [Object, String], default: 'table' },
    month: { type: Object as PropType<Month>, required: true },
  },
  setup(props, { attrs, slots }) {
    let api = useContext(CalendarContext, 'CalendarGrid', 'Calendar')
    provide(
      CalendarGridContext,
      computed(() => props.month)
    )

    return () => {
      let { month, ...theirProps } = props
      let named = attrs['aria-label'] != null || attrs['aria-labelledby'] != null

      let ourProps = {
        role: 'grid',
        'aria-label': named ? undefined : month.label,
        'aria-multiselectable': api.range.value ? 'true' : undefined,
        onPointerleave: () => api.hover(null),
      }

      return render({ ourProps, theirProps, slot: {}, attrs, slots, name: 'CalendarGrid' })
    }
  },
})

// ---

export let CalendarCell = defineComponent({
  name: 'CalendarCell',
  props: {
    as: { type: [Object, String], default: 'td' },
    date: { type: String as PropType<IsoDate>, required: true },
  },
  setup(props, { attrs, slots }) {
    let api = useContext(CalendarContext, 'CalendarCell', 'Calendar')
    let month = useContext(CalendarGridContext, 'CalendarCell', 'CalendarGrid')

    let day = computed(() => resolveDay(api, month.value.key, props.date))

    // Outside-month and out-of-range cells, and every cell of a disabled root, take no focus.
    let inert = computed(() => day.value.outsideMonth || day.value.outOfRange || api.disabled.value)

    function handleClick() {
      if (inert.value) return
      api.focus(props.date)
      api.select(props.date)
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (inert.value) return

      if (event.key === Keys.Enter || event.key === Keys.Space) {
        event.preventDefault()
        api.select(props.date)
        return
      }

      if (event.key === Keys.Escape) {
        if (api.cancel()) event.preventDefault()
        return
      }

      let target = api.target(props.date, event)
      if (target === null) return
      event.preventDefault()
      api.focus(target)
    }

    return () => {
      let { date, ...theirProps } = props
      let slot = day.value

      let ourProps = {
        role: 'gridcell',
        'aria-label': attrs['aria-label'] ?? slot.label,
        'aria-selected': slot.selected && !slot.outsideMonth ? 'true' : undefined,
        'aria-current': slot.today ? 'date' : undefined,
        tabindex: inert.value ? undefined : slot.focused ? 0 : -1,
        onClick: handleClick,
        onKeydown: handleKeyDown,
        onPointerenter: () => api.hover(props.date),
      }

      let vnode = render({ ourProps, theirProps, slot, attrs, slots, name: 'CalendarCell' })

      // `render` drops every handler of an element with `aria-disabled`, but a Disabled date still
      // takes focus and keys (ADR 0002), so the attribute is added afterwards.
      if (!(slot.disabled || slot.outOfRange) || !isVNode(vnode)) return vnode
      return cloneVNode(vnode, { 'aria-disabled': 'true' })
    }
  },
})

// ---

function defineStepButton(name: 'CalendarPrev' | 'CalendarNext', amount: -1 | 1) {
  return defineComponent({
    name,
    props: {
      as: { type: [Object, String], default: 'button' },
    },
    setup(props, { attrs, slots }) {
      let api = useContext(CalendarContext, name, 'Calendar')
      let buttonRef = ref<HTMLElement | null>(null)
      let type = useResolveButtonType(
        computed(() => ({ as: props.as, type: attrs.type })),
        buttonRef
      )

      let disabled = computed(() => api.isPageDisabled(amount))

      function handleClick() {
        api.page(amount)
      }

      return () => {
        let ourProps = {
          ref: buttonRef,
          type: type.value,
          disabled: disabled.value ? true : undefined,
          onClick: handleClick,
        }
        let slot = { disabled: disabled.value }
        return render({ ourProps, theirProps: props, slot, attrs, slots, name })
      }
    },
  })
}

export let CalendarPrev = defineStepButton('CalendarPrev', -1)
export let CalendarNext = defineStepButton('CalendarNext', 1)
