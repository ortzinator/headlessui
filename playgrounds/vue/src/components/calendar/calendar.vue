<script setup lang="ts">
import type { DateRange, IsoDate, IsoMonth } from '@headlessui/vue'
import { computed, ref } from 'vue'
import CalendarView from './_calendar-view.vue'

function iso(date: Date): IsoDate {
  let pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` as IsoDate
}

function offset(days: number): IsoDate {
  let date = new Date()
  date.setDate(date.getDate() + days)
  return iso(date)
}

function format(value: unknown) {
  return value === null || value === undefined ? 'null' : JSON.stringify(value)
}

// Single
let single = ref<IsoDate | null>(null)

// Range
let range = ref<DateRange | null>(null)

// Two months
let twoMonths = ref<DateRange | null>(null)

// RTL
let rtl = ref<IsoDate | null>(null)

// min/max: from 5 days ago to 40 days ahead
let min = offset(-5)
let max = offset(40)
let bounded = ref<IsoDate | null>(null)

// Disabled weekends
let noWeekends = ref<IsoDate | null>(null)
function isWeekend(date: IsoDate) {
  let day = new Date(`${date}T00:00:00Z`).getUTCDay()
  return day === 0 || day === 6
}

// Year select
let yearValue = ref<IsoDate | null>(null)
let visibleMonth = ref<IsoMonth>(offset(0).slice(0, 7) as IsoMonth)
let thisYear = new Date().getFullYear()
let years = Array.from({ length: 11 }, (_, i) => thisYear - 5 + i)
let year = computed({
  get: () => visibleMonth.value.slice(0, 4),
  set: (value: string) => {
    visibleMonth.value = `${value}${visibleMonth.value.slice(4)}` as IsoMonth
  },
})

// Outside-month dates hidden
let hidden = ref<IsoDate | null>(null)

// Form
let formSingle = ref<IsoDate | null>(offset(3))
let formRange = ref<DateRange | null>(null)
let submitted = ref<[string, string][] | null>(null)
function submit(event: Event) {
  let data = new FormData(event.currentTarget as HTMLFormElement)
  submitted.value = [...data.entries()].map(([key, value]) => [key, String(value)])
}
</script>

<template>
  <div class="min-h-full bg-gray-50 p-8">
    <div class="mx-auto grid max-w-6xl grid-cols-[repeat(auto-fill,minmax(320px,1fr))] gap-8">
      <section class="space-y-2">
        <h3 class="font-semibold text-gray-700">Single</h3>
        <CalendarView v-model="single" />
        <p class="font-mono text-xs text-gray-600">value: {{ format(single) }}</p>
        <button
          type="button"
          class="rounded border bg-white px-2 py-1 text-xs"
          @click="single = null"
        >
          Clear
        </button>
      </section>

      <section class="space-y-2">
        <h3 class="font-semibold text-gray-700">Range</h3>
        <CalendarView v-model="range" range />
        <p class="font-mono text-xs text-gray-600">value: {{ format(range) }}</p>
      </section>

      <section class="space-y-2">
        <h3 class="font-semibold text-gray-700">RTL (ar-EG)</h3>
        <div dir="rtl" lang="ar-EG">
          <CalendarView v-model="rtl" locale="ar-EG" narrow-weekdays />
        </div>
        <p class="font-mono text-xs text-gray-600">value: {{ format(rtl) }}</p>
      </section>

      <section class="col-span-full space-y-2">
        <h3 class="font-semibold text-gray-700">Two months (range)</h3>
        <CalendarView v-model="twoMonths" range :months="2" />
        <p class="font-mono text-xs text-gray-600">value: {{ format(twoMonths) }}</p>
      </section>

      <section class="space-y-2">
        <h3 class="font-semibold text-gray-700">min / max</h3>
        <CalendarView v-model="bounded" :min="min" :max="max" />
        <p class="font-mono text-xs text-gray-600">min: {{ min }}, max: {{ max }}</p>
        <p class="font-mono text-xs text-gray-600">value: {{ format(bounded) }}</p>
      </section>

      <section class="space-y-2">
        <h3 class="font-semibold text-gray-700">Disabled weekends</h3>
        <CalendarView v-model="noWeekends" :is-date-disabled="isWeekend" />
        <p class="font-mono text-xs text-gray-600">value: {{ format(noWeekends) }}</p>
      </section>

      <section class="space-y-2">
        <h3 class="font-semibold text-gray-700">Year select (v-model:visibleMonth)</h3>
        <CalendarView v-model="yearValue" v-model:visibleMonth="visibleMonth">
          <template #controls>
            <label class="mb-2 flex items-center gap-2 text-xs text-gray-600">
              Year
              <select v-model="year" class="rounded border-gray-300 py-0.5 text-xs">
                <option v-for="y in years" :key="y" :value="String(y)">{{ y }}</option>
              </select>
            </label>
          </template>
        </CalendarView>
        <p class="font-mono text-xs text-gray-600">visibleMonth: {{ visibleMonth }}</p>
        <p class="font-mono text-xs text-gray-600">value: {{ format(yearValue) }}</p>
      </section>

      <section class="space-y-2">
        <h3 class="font-semibold text-gray-700">Outside-month dates hidden</h3>
        <CalendarView v-model="hidden" hide-outside-month />
        <p class="font-mono text-xs text-gray-600">value: {{ format(hidden) }}</p>
      </section>

      <section class="col-span-full space-y-2">
        <h3 class="font-semibold text-gray-700">Form</h3>
        <form
          class="flex flex-wrap items-start gap-6 rounded-lg border bg-white p-4"
          @submit.prevent="submit"
        >
          <div class="space-y-1">
            <p class="text-xs text-gray-600">name="date"</p>
            <CalendarView v-model="formSingle" name="date" />
          </div>
          <div class="space-y-1">
            <p class="text-xs text-gray-600">name="trip" (range)</p>
            <CalendarView v-model="formRange" name="trip" range />
          </div>
          <div class="space-y-2">
            <button type="submit" class="rounded bg-indigo-600 px-3 py-1.5 text-sm text-white">
              Submit
            </button>
            <pre class="font-mono text-xs text-gray-700">{{
              submitted === null
                ? 'Not submitted yet'
                : submitted.length === 0
                  ? '(empty)'
                  : submitted.map(([key, value]) => `${key}=${value}`).join('\n')
            }}</pre>
          </div>
        </form>
      </section>
    </div>
  </div>
</template>
