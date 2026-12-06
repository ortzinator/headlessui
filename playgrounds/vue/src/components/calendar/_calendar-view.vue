<script setup lang="ts">
import { Calendar, CalendarCell, CalendarGrid, CalendarNext, CalendarPrev } from '@headlessui/vue'
import { computed, useAttrs } from 'vue'

// Every attribute (v-model, range, months, locale, min, max, …) goes to the Calendar.
defineOptions({ inheritAttrs: false })

const props = defineProps<{
  /** Hides Outside-month dates with `v-if`, and drops an all-outside sixth week. */
  hideOutsideMonth?: boolean
  /**
   * Shows one-letter weekday headers. Some locales' `short` weekday is the full name (Arabic gives
   * الثلاثاء), too wide for a day column. The header's `abbr` keeps the long name either way.
   */
  narrowWeekdays?: boolean
}>()

const attrs = useAttrs()

// `date` is `YYYY-MM-DD`: format it at UTC midnight, as the Calendar does, so no zone shifts the day.
const narrowWeekday = computed(() => {
  let format = new Intl.DateTimeFormat(attrs.locale as string | undefined, {
    weekday: 'narrow',
    timeZone: 'UTC',
  })
  return (date: string) => format.format(new Date(`${date}T00:00:00Z`))
})

type CellState = {
  selected: boolean
  today: boolean
  disabled: boolean
  outOfRange: boolean
  outsideMonth: boolean
  weekend: boolean
  rangeStart: boolean
  rangeEnd: boolean
  inRange: boolean
}

function classNames(...classes: (string | false)[]) {
  return classes.filter(Boolean).join(' ')
}

const baseCellClass =
  'relative h-9 w-9 cursor-default select-none p-0 text-center text-sm tabular-nums focus:outline-2 focus:outline-offset-1 focus:outline-indigo-500'

function cellClass(day: CellState) {
  // A hidden Outside-month cell is blank: no selection, range or hover styling either.
  if (props.hideOutsideMonth && day.outsideMonth) return baseCellClass

  let end = day.rangeStart || day.rangeEnd
  let filled = end || (day.selected && !day.inRange)
  return classNames(
    baseCellClass,
    day.inRange && 'bg-indigo-100',
    day.rangeStart && 'rounded-s-full',
    day.rangeEnd && 'rounded-e-full',
    !day.inRange && 'rounded-full',
    filled && 'bg-indigo-600 font-semibold text-white',
    !filled && day.outsideMonth && 'text-gray-300',
    !filled && !day.outsideMonth && day.weekend && 'text-rose-600',
    !filled && !day.outsideMonth && !day.weekend && 'text-gray-900',
    !filled && !day.outsideMonth && !day.outOfRange && 'hover:bg-indigo-50',
    (day.disabled || day.outOfRange) && 'cursor-not-allowed line-through opacity-40',
    day.today && 'underline decoration-2 underline-offset-4'
  )
}
</script>

<template>
  <Calendar
    v-bind="$attrs"
    v-slot="{ months, heading, pending }"
    class="inline-block rounded-lg border border-gray-200 bg-white p-3 shadow-sm"
  >
    <div class="mb-2 flex items-center justify-between gap-2">
      <CalendarPrev
        aria-label="Previous month"
        class="rounded p-1 text-gray-600 hover:bg-gray-100 focus:outline-2 focus:outline-indigo-500 disabled:opacity-30"
      >
        <svg class="h-5 w-5 rtl:-scale-x-100" viewBox="0 0 20 20" fill="currentColor">
          <path
            fill-rule="evenodd"
            d="M12.79 5.23a.75.75 0 01-.02 1.06L8.832 10l3.938 3.71a.75.75 0 11-1.04 1.08l-4.5-4.25a.75.75 0 010-1.08l4.5-4.25a.75.75 0 011.06.02z"
            clip-rule="evenodd"
          />
        </svg>
      </CalendarPrev>
      <h2 class="text-sm font-semibold text-gray-900">
        {{ heading }}
        <span v-if="pending" class="ms-1 text-xs font-normal text-amber-600">(pending)</span>
      </h2>
      <CalendarNext
        aria-label="Next month"
        class="rounded p-1 text-gray-600 hover:bg-gray-100 focus:outline-2 focus:outline-indigo-500 disabled:opacity-30"
      >
        <svg class="h-5 w-5 rtl:-scale-x-100" viewBox="0 0 20 20" fill="currentColor">
          <path
            fill-rule="evenodd"
            d="M7.21 14.77a.75.75 0 01.02-1.06L11.168 10 7.23 6.29a.75.75 0 111.04-1.08l4.5 4.25a.75.75 0 010 1.08l-4.5 4.25a.75.75 0 01-1.06-.02z"
            clip-rule="evenodd"
          />
        </svg>
      </CalendarNext>
    </div>

    <slot name="controls" />

    <div class="flex items-start gap-6">
      <CalendarGrid
        v-for="month in months"
        :key="month.key"
        :month="month"
        class="border-separate border-spacing-y-0.5"
      >
        <caption v-if="months.length > 1" class="pb-1 text-xs font-medium text-gray-500">
          {{
            month.label
          }}
        </caption>
        <thead>
          <tr>
            <th
              v-for="(wd, i) in month.weekdays"
              :key="wd.long"
              scope="col"
              :abbr="wd.long"
              class="h-8 min-w-9 px-0.5 text-xs font-medium text-gray-500"
            >
              {{ narrowWeekdays ? narrowWeekday(month.weeks[0][i].date) : wd.short }}
            </th>
          </tr>
        </thead>
        <tbody>
          <template v-for="(week, i) in month.weeks" :key="i">
            <tr v-if="!hideOutsideMonth || week.some((day) => !day.outsideMonth)">
              <CalendarCell
                v-for="day in week"
                :key="day.date"
                :date="day.date"
                :class="cellClass(day)"
                v-slot="{ number, outsideMonth }"
              >
                <template v-if="!hideOutsideMonth || !outsideMonth">{{ number }}</template>
              </CalendarCell>
            </tr>
          </template>
        </tbody>
      </CalendarGrid>
    </div>
  </Calendar>
</template>
