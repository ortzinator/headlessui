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
import { useBounds } from './bounds'
import {
  addDays,
  addMonths,
  addMonthsToMonth,
  addYears,
  compareDates,
  compareMonths,
  dayOfWeek,
  endOfWeek,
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
import { useDevWarning } from './dev-warning'
import { useLiveRegion } from './live-region'
import { resolveLocale, weekInfo } from './locale'
import { useRangePicking } from './range-picking'
import { useCalendarValue } from './value'

export type { DateRange, IsoDate, IsoMonth } from './date'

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
  /**
   * Always 6 weeks of 7 days. To drop a sixth week made only of Outside-month dates, skip it with
   * `v-if`:
   *
   * ```vue
   * <template v-for="(week, i) in month.weeks" :key="i">
   *   <tr v-if="!week.every((day) => day.outsideMonth)">
   *     <CalendarCell v-for="day in week" :key="day.date" :date="day.date" />
   *   </tr>
   * </template>
   * ```
   */
  weeks: Day[][]
}

function createFormatters(locale: string) {
  // Every `Intl.DateTimeFormat` gets `timeZone: 'UTC'` and a `toUTC` value, or zones west of UTC
  // show the previous day.
  let formatter = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' })
  let format = (options: Intl.DateTimeFormatOptions) => {
    let it = formatter(options)
    return (value: IsoDate | IsoMonth) => it.format(toUTC(value))
  }
  let formatRange = <T extends IsoDate | IsoMonth>(options: Intl.DateTimeFormatOptions) => {
    let it = formatter(options)
    return (start: T, end: T) => it.formatRange(toUTC(start), toUTC(end))
  }
  return {
    monthLabel: format({ month: 'long', year: 'numeric' }),
    monthRange: formatRange<IsoMonth>({ month: 'long', year: 'numeric' }),
    weekdayShort: format({ weekday: 'short' }),
    weekdayLong: format({ weekday: 'long' }),
    dayLabel: format({ dateStyle: 'full' }),
    dayNumber: format({ day: 'numeric' }),
    dateRange: formatRange<IsoDate>({ dateStyle: 'medium' }),
  }
}

type Formatters = ReturnType<typeof createFormatters>

type StateDefinition = {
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
  keyTarget(date: IsoDate, event: KeyboardEvent): IsoDate | null
  /**
   * Prev/Next: moves the visible months back or forward by one month and announces the heading.
   * DOM focus stays put.
   */
  stepMonth(amount: -1 | 1): void
  /** Whether `stepMonth(amount)` is blocked by the bounds or the root's `disabled`. */
  isStepDisabled(amount: -1 | 1): boolean
}

let CalendarContext = Symbol('CalendarContext') as InjectionKey<StateDefinition>
let CalendarGridContext = Symbol('CalendarGridContext') as InjectionKey<ComputedRef<Month>>

function useCalendarContext(component: string) {
  let context = inject(CalendarContext, null)
  if (context === null) {
    let err = new Error(`<${component} /> is missing a parent <Calendar /> component.`)
    if (Error.captureStackTrace) Error.captureStackTrace(err, useCalendarContext)
    throw err
  }
  return context
}

function useCalendarGridContext(component: string) {
  let context = inject(CalendarGridContext, null)
  if (context === null) {
    let err = new Error(`<${component} /> is missing a parent <CalendarGrid /> component.`)
    if (Error.captureStackTrace) Error.captureStackTrace(err, useCalendarGridContext)
    throw err
  }
  return context
}

/** A cell's state, resolved against the month of the grid that shows it. */
function resolveDay(api: StateDefinition, month: IsoMonth, date: IsoDate): Day {
  let outsideMonth = monthOf(date) !== month
  let outOfRange = api.isOutOfRange(date)
  let range = api.displayedRange.value
  let inRange =
    range !== null && compareDates(date, range.start) >= 0 && compareDates(date, range.end) <= 0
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
    let { value, committed, setValue, valueDate, valueKey } = useCalendarValue({
      modelValue: () => props.modelValue,
      defaultValue: () => props.defaultValue,
      range: () => props.range,
      onChange: (value) => emit('update:modelValue', value),
    })

    let { bounds, isOutOfRange, clamp } = useBounds(
      () => props.min,
      () => props.max
    )

    // How many months are shown.
    let monthCount = computed(() => (isMonthCount(props.months) ? props.months : 1))

    useDevWarning(
      () => props.months,
      (months) =>
        isMonthCount(months)
          ? null
          : `<Calendar /> received an invalid months: ${JSON.stringify(months)}. ` +
            'Expected a positive integer. It is treated as 1.'
    )

    let today = ref(localToday())
    // The roving tab stop. Keys and clicks move it through `api.focus`. It starts on the value if it's
    // in range, else today if it's in range, else the nearest bound.
    let focusedDate = ref<IsoDate>(
      valueDate.value !== null && !isOutOfRange(valueDate.value)
        ? valueDate.value
        : clamp(today.value)
    )

    /** Moves the tab stop by `amount` months, clamped to the end of the month and to the bounds. */
    function moveTabStopByMonths(amount: number) {
      focusedDate.value = clamp(addMonths(focusedDate.value, amount))
    }

    let [rawVisibleMonth, setVisibleMonth] = useControllable(
      computed(() => props.visibleMonth),
      (month: unknown) => emit('update:visibleMonth', month as IsoMonth),
      computed(() => props.defaultVisibleMonth)
    )

    useDevWarning(rawVisibleMonth, (raw) =>
      raw == null || isMonth(raw)
        ? null
        : `<Calendar /> received an invalid visibleMonth: ${JSON.stringify(raw)}. ` +
          'Expected a YYYY-MM month. It is ignored.'
    )

    // The first visible month. A valid `visibleMonth` sets it; otherwise it's the tab stop's month.
    let firstMonth = ref<IsoMonth>(
      isMonth(rawVisibleMonth.value) ? rawVisibleMonth.value : monthOf(focusedDate.value)
    )
    let lastMonth = computed(() => addMonthsToMonth(firstMonth.value, monthCount.value - 1))

    function isShown(month: IsoMonth) {
      return (
        compareMonths(month, firstMonth.value) >= 0 && compareMonths(month, lastMonth.value) <= 0
      )
    }

    // A window set by `visibleMonth` that doesn't show the initial tab stop moves it by as many months.
    if (!isShown(monthOf(focusedDate.value))) {
      moveTabStopByMonths(monthsBetween(monthOf(focusedDate.value), firstMonth.value))
    }

    // A runtime `months` change keeps the first month and adds or removes grids at the end. A tab
    // stop in a removed month moves to the same day in the new last month. DOM focus stays put,
    // nothing is announced and nothing is emitted, because the first month didn't change.
    watch(monthCount, () => {
      let amount = monthsBetween(monthOf(focusedDate.value), lastMonth.value)
      if (amount < 0) moveTabStopByMonths(amount)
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
        showMonth(addMonthsToMonth(month, 1 - monthCount.value))
      }
    }

    let liveRegion = useLiveRegion()

    let locale = computed(() => resolveLocale(props.locale))
    let localeWeek = computed(() => weekInfo(locale.value))
    let weekStart = computed(() => props.weekStartsOn ?? localeWeek.value.firstDay)
    let formatters = computed(() => createFormatters(locale.value))

    let heading = computed(() => formatters.value.monthRange(firstMonth.value, lastMonth.value))

    let rootRef = ref<HTMLElement | null>(null)

    // Read on each keydown, so a direction change needs no re-render.
    function isRtl() {
      let root = dom(rootRef)
      if (!root) return false
      return getComputedStyle(root).direction === 'rtl'
    }

    let rangePicking = useRangePicking({ committed, focusedDate })
    let { anchor } = rangePicking

    let api: StateDefinition = {
      range: computed(() => props.range),
      value,
      displayedRange: rangePicking.displayedRange,
      today,
      focusedDate,
      formatters,
      weekend: computed(() => localeWeek.value.weekend),
      disabled: computed(() => props.disabled),
      isOutOfRange,
      hover(date) {
        rangePicking.hovered.value = date
      },
      cancel: rangePicking.cancel,
      isDisabled(date) {
        return props.disabled || (props.isDateDisabled?.(date) ?? false)
      },
      select(date) {
        if (isOutOfRange(date) || api.isDisabled(date)) return
        if (!props.range) {
          if (value.value !== date) setValue(date)
          return
        }
        let range = rangePicking.pick(date)
        if (range === null) return
        liveRegion.announce(formatters.value.dateRange(range.start, range.end))
        setValue(range)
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
      keyTarget(date, event) {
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
      stepMonth(amount) {
        if (api.isStepDisabled(amount)) return
        showMonth(addMonthsToMonth(firstMonth.value, amount))
        if (!isShown(monthOf(focusedDate.value))) moveTabStopByMonths(amount)
        liveRegion.announce(heading.value)
      },
      isStepDisabled(amount) {
        if (props.disabled) return true
        let { min, max } = bounds.value
        // The month before the first visible one ends before `min`, or the month after the last one
        // starts after `max`.
        if (amount < 0) {
          return (
            min !== null && compareMonths(addMonthsToMonth(firstMonth.value, -1), monthOf(min)) < 0
          )
        }
        return max !== null && compareMonths(addMonthsToMonth(lastMonth.value, 1), monthOf(max)) > 0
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
      return Array.from({ length: monthCount.value }, (_, i) => {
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

    // Outside changes. DOM focus never moves here.
    // - `visibleMonth` set from outside (not our own emit echoed back) shows that month without
    //   emitting, moves the tab stop by as many months and announces the heading. A value set in the
    //   same tick takes the tab stop instead, if the new window shows it.
    // - Any other value change (a single-mode pick in the Calendar is already focused and shown, so
    //   it's a no-op) moves the tab stop to the value (a range's start) if it's in range, and shifts
    //   the months just far enough to show it, quietly. `null` or an out-of-range value leaves
    //   everything put. In range mode it also drops a Pending range; the echo of a range this
    //   Calendar just committed is not an outside change.
    watch([rawVisibleMonth, valueKey], ([month, key], [, oldKey]) => {
      let date = valueDate.value
      let changed = key !== oldKey && !rangePicking.isOwnCommit(key)
      if (changed) anchor.value = null
      let valueChanged = changed && date !== null && !isOutOfRange(date)

      if (isMonth(month) && month !== firstMonth.value) {
        let amount = monthsBetween(firstMonth.value, month)
        firstMonth.value = month
        if (valueChanged && isShown(monthOf(date!))) focusedDate.value = date!
        else moveTabStopByMonths(amount)
        liveRegion.announce(heading.value)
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
            liveRegion.render(),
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
    let api = useCalendarContext('CalendarGrid')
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

/**
 * One day of a `CalendarGrid`. Every cell is rendered, Outside-month dates included; to hide them,
 * render an empty cell in their place with `v-if`, so the columns stay aligned:
 *
 * ```vue
 * <tr v-for="(week, i) in month.weeks" :key="i">
 *   <template v-for="day in week" :key="day.date">
 *     <CalendarCell v-if="!day.outsideMonth" :date="day.date" />
 *     <td v-else />
 *   </template>
 * </tr>
 * ```
 */
export let CalendarCell = defineComponent({
  name: 'CalendarCell',
  props: {
    as: { type: [Object, String], default: 'td' },
    date: { type: String as PropType<IsoDate>, required: true },
  },
  setup(props, { attrs, slots }) {
    let api = useCalendarContext('CalendarCell')
    let month = useCalendarGridContext('CalendarCell')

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

      let target = api.keyTarget(props.date, event)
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
      let api = useCalendarContext(name)
      let buttonRef = ref<HTMLElement | null>(null)
      let type = useResolveButtonType(
        computed(() => ({ as: props.as, type: attrs.type })),
        buttonRef
      )

      let disabled = computed(() => api.isStepDisabled(amount))

      function handleClick() {
        api.stepMonth(amount)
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
