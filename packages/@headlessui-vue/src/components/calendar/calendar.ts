import {
  computed,
  defineComponent,
  inject,
  provide,
  ref,
  watch,
  type ComputedRef,
  type InjectionKey,
  type PropType,
  type Ref,
} from 'vue'
import { useControllable } from '../../hooks/use-controllable'
import { render } from '../../utils/render'
import {
  isDate,
  today as localToday,
  monthOf,
  monthWeeks,
  toUTC,
  type IsoDate,
  type IsoMonth,
  type Weekday,
} from './date'

export type { DateRange, IsoDate, IsoMonth } from './date'

declare let __DEV__: boolean

/** One day of a `Month`; the same fields as the `CalendarCell` slot props. */
export interface Day {
  date: IsoDate
  label: string
  number: string
  selected: boolean
  today: boolean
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

// TODO("Localization and SSR"): the locale and week start come from props and `Intl`.
const LOCALE = 'en-US'
const WEEK_START: Weekday = 1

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
  formatters: ComputedRef<Formatters>
  /** Picks `date` as the value. */
  select(date: IsoDate): void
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
  return {
    date,
    label: api.formatters.value.dayLabel(date),
    number: api.formatters.value.dayNumber(date),
    selected: api.value.value === date,
    today: api.today.value === date,
    outsideMonth: monthOf(date) !== month,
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
    // TODO("Keyboard navigation and roving focus"): the roving tab stop moves.
    let focusedDate = ref<IsoDate>(value.value ?? today.value)
    // TODO("Prev/Next", "Multiple months"): the visible months move.
    let firstMonth = ref<IsoMonth>(monthOf(focusedDate.value))

    let formatters = computed(() => createFormatters(LOCALE))

    let api: CalendarState = {
      value,
      today,
      formatters,
      select(date) {
        if (value.value === date) return
        theirOnChange(date)
      },
    }

    provide(CalendarContext, api)

    let months = computed<Month[]>(() => {
      let key = firstMonth.value
      let { monthLabel, weekdayShort, weekdayLong } = formatters.value
      let weeks = monthWeeks(key, WEEK_START).map((week) =>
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
      let { modelValue, defaultValue, ...theirProps } = props
      let slot = { months: months.value, focusedDate: focusedDate.value }

      return render({
        ourProps: {},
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
      api.select(props.date)
    }

    return () => {
      let { date, ...theirProps } = props
      let slot = day.value

      let ourProps = {
        role: 'gridcell',
        'aria-label': attrs['aria-label'] ?? slot.label,
        'aria-selected': slot.selected && !slot.outsideMonth ? 'true' : undefined,
        'aria-current': slot.today ? 'date' : undefined,
        onClick: handleClick,
      }

      return render({ ourProps, theirProps, slot, attrs, slots, name: 'CalendarCell' })
    }
  },
})
