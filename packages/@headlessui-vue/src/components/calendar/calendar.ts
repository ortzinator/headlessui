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
import { useResolveButtonType } from '../../hooks/use-resolve-button-type'
import { Hidden } from '../../internal/hidden'
import { Keys } from '../../keyboard'
import { dom } from '../../utils/dom'
import { render } from '../../utils/render'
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
  today as localToday,
  monthOf,
  monthWeeks,
  startOfWeek,
  toUTC,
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
  }
}

type Formatters = ReturnType<typeof createFormatters>

interface CalendarState {
  value: ComputedRef<IsoDate | null>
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
  /** Picks `date` as the value. */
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
  return {
    date,
    label: api.formatters.value.dayLabel(date),
    number: api.formatters.value.dayNumber(date),
    weekend: api.weekend.value.includes(dayOfWeek(date)),
    selected: api.value.value === date,
    today: api.today.value === date,
    focused: !outsideMonth && !outOfRange && !api.disabled.value && api.focusedDate.value === date,
    disabled: api.isDisabled(date),
    outOfRange,
    outsideMonth,
  }
}

// ---

export let Calendar = defineComponent({
  name: 'Calendar',
  emits: {
    'update:modelValue': (_value: IsoDate) => true,
    'update:visibleMonth': (_value: IsoMonth) => true,
  },
  props: {
    as: { type: [Object, String], default: 'div' },
    // Not type-checked by Vue: an invalid value gets our own warning and is treated as empty.
    modelValue: { type: null as unknown as PropType<IsoDate | null>, default: undefined },
    defaultValue: { type: null as unknown as PropType<IsoDate | null>, default: undefined },
    /**
     * A BCP 47 tag. Defaults to the page's `lang`, then the browser's language, then `en-US`. The
     * server always renders `en-US`, so SSR apps must pass `locale` to hydrate without a mismatch.
     */
    locale: { type: String, default: undefined },
    /** 0 = Sunday … 6 = Saturday. Defaults to the locale's first day, else Monday. */
    weekStartsOn: { type: Number as PropType<Weekday>, default: undefined },
    /** No cell takes focus or accepts a click, and Prev/Next are disabled. */
    disabled: { type: Boolean, default: false },
    // Inclusive bounds. Not type-checked by Vue: an invalid bound gets our own warning and is ignored.
    min: { type: null as unknown as PropType<IsoDate>, default: undefined },
    max: { type: null as unknown as PropType<IsoDate>, default: undefined },
    /** Marks Disabled dates: they still take focus, but can't be selected. */
    isDateDisabled: { type: Function as PropType<(date: IsoDate) => boolean>, default: undefined },
  },
  inheritAttrs: false,
  setup(props, { emit, attrs, slots }) {
    let [rawValue, theirOnChange] = useControllable(
      computed(() => props.modelValue),
      (value: unknown) => emit('update:modelValue', value as IsoDate),
      computed(() => props.defaultValue)
    )

    let value = computed(() => (isDate(rawValue.value) ? rawValue.value : null))

    watch(
      rawValue,
      (raw) => {
        if (!__DEV__ || raw == null || isDate(raw)) return
        console.warn(
          `<Calendar /> received an invalid value: ${JSON.stringify(raw)}. ` +
            'Expected a YYYY-MM-DD date or null. It is treated as empty.'
        )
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

    let today = ref(localToday())
    // The roving tab stop. Keys and clicks move it through `api.focus`. It starts on the value if it's
    // in range, else today if it's in range, else the nearest bound.
    let focusedDate = ref<IsoDate>(
      value.value !== null && !isOutOfRange(value.value) ? value.value : clamp(today.value)
    )
    // TODO("Controlled visible month"): the `visibleMonth` prop.
    let firstMonth = ref<IsoMonth>(monthOf(focusedDate.value))

    function showMonth(month: IsoMonth) {
      if (month === firstMonth.value) return
      firstMonth.value = month
      emit('update:visibleMonth', month)
    }

    // What the live region says. Only Prev/Next write it here.
    let announcement = ref('')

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

    let api: CalendarState = {
      value,
      today,
      focusedDate,
      formatters,
      weekend: computed(() => localeWeek.value.weekend),
      disabled: computed(() => props.disabled),
      isOutOfRange,
      isDisabled(date) {
        return props.disabled || (props.isDateDisabled?.(date) ?? false)
      },
      select(date) {
        if (value.value === date) return
        if (isOutOfRange(date) || api.isDisabled(date)) return
        theirOnChange(date)
      },
      focus(date) {
        if (props.disabled) return
        date = clamp(date)
        focusedDate.value = date
        // TODO("Multiple months"): shift the window just far enough.
        showMonth(monthOf(date))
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
        // TODO("Multiple months"): "visible" means any shown month.
        if (monthOf(focusedDate.value) !== firstMonth.value) {
          focusedDate.value = clamp(addMonths(focusedDate.value, amount))
        }
        announcement.value = heading.value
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

    let months = computed<Month[]>(() => {
      let key = firstMonth.value
      let { monthLabel, weekdayShort, weekdayLong } = formatters.value
      let weeks = monthWeeks(key, weekStart.value).map((week) =>
        week.map(({ date }) => resolveDay(api, key, date))
      )
      return [
        {
          key,
          label: monthLabel(key),
          weekdays: weeks[0].map(({ date }) => ({
            short: weekdayShort(date),
            long: weekdayLong(date),
          })),
          weeks,
        },
      ]
    })

    let heading = computed(() => {
      let list = months.value
      return formatters.value.monthRange(list[0].key, list[list.length - 1].key)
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
        ...theirProps
      } = props
      let slot = {
        months: months.value,
        heading: heading.value,
        focusedDate: focusedDate.value,
        visibleMonth: firstMonth.value,
        disabled: props.disabled,
      }

      return render({
        ourProps: { ref: rootRef },
        theirProps: { ...attrs, ...theirProps },
        slot,
        attrs,
        slots: {
          ...slots,
          default: (slot: Record<string, unknown>) => [
            ...(slots.default?.(slot) ?? []),
            h(Hidden, { 'aria-live': 'polite' }, () => announcement.value),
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
    useContext(CalendarContext, 'CalendarGrid', 'Calendar')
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
