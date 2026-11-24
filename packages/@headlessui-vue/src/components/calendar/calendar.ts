import {
  computed,
  defineComponent,
  inject,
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
import { Keys } from '../../keyboard'
import { dom } from '../../utils/dom'
import { render } from '../../utils/render'
import {
  addDays,
  addMonths,
  addYears,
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
  /** Picks `date` as the value. */
  select(date: IsoDate): void
  /** Moves the roving tab stop, and DOM focus, to `date`, showing its month. */
  focus(date: IsoDate): void
  /** The date a key moves focus to from `date`, or `null` when the key doesn't move focus. */
  target(date: IsoDate, event: KeyboardEvent): IsoDate | null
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
  return {
    date,
    label: api.formatters.value.dayLabel(date),
    number: api.formatters.value.dayNumber(date),
    weekend: api.weekend.value.includes(dayOfWeek(date)),
    selected: api.value.value === date,
    today: api.today.value === date,
    focused: !outsideMonth && api.focusedDate.value === date,
    outsideMonth,
  }
}

// ---

export let Calendar = defineComponent({
  name: 'Calendar',
  emits: { 'update:modelValue': (_value: IsoDate) => true },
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

    let today = ref(localToday())
    // The roving tab stop. Keys and clicks move it through `api.focus`.
    let focusedDate = ref<IsoDate>(value.value ?? today.value)
    // TODO("Prev/Next", "Multiple months"): the visible months move.
    let firstMonth = ref<IsoMonth>(monthOf(focusedDate.value))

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
      select(date) {
        if (value.value === date) return
        theirOnChange(date)
      },
      focus(date) {
        focusedDate.value = date
        // TODO("Prev/Next", "Multiple months"): shift the window just far enough.
        if (monthOf(date) !== firstMonth.value) firstMonth.value = monthOf(date)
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

    return () => {
      let { modelValue, defaultValue, locale, weekStartsOn, ...theirProps } = props
      let slot = { months: months.value, focusedDate: focusedDate.value }

      return render({
        ourProps: { ref: rootRef },
        theirProps: { ...attrs, ...theirProps },
        slot,
        attrs,
        slots,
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

    function handleClick() {
      if (day.value.outsideMonth) return
      api.focus(props.date)
      api.select(props.date)
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (day.value.outsideMonth) return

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
        tabindex: slot.outsideMonth ? undefined : slot.focused ? 0 : -1,
        onClick: handleClick,
        onKeydown: handleKeyDown,
      }

      return render({ ourProps, theirProps, slot, attrs, slots, name: 'CalendarCell' })
    }
  },
})
