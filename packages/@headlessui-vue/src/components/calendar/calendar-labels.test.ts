import { nextTick } from 'vue'
import {
  assertCalendarCell,
  assertCalendarGrid,
  getCalendarCells,
} from '../../test-utils/accessibility-assertions'
import { html } from '../../test-utils/html'
import { createRenderTemplate } from '../../test-utils/vue-testing-library'
import { Calendar, CalendarCell, CalendarGrid } from './calendar'

// Runs under New York and Kiritimati (UTC+14): a label built from local time would be a day or a
// month off in one of them.

const render = createRenderTemplate({ Calendar, CalendarGrid, CalendarCell })

// en-US with weeks starting on Monday (the `fw` extension). Locales and week starts are tested in
// calendar-locale.test.ts.
beforeAll(() => void (document.documentElement.lang = 'en-US-u-fw-mon'))
afterAll(() => void (document.documentElement.lang = ''))

function renderAt(instant: string, value: string | null) {
  // Jest 26 takes 'modern' (needed for `setSystemTime`); the installed `@types/jest` is newer.
  ;(jest.useFakeTimers as unknown as (implementation: 'modern') => void)('modern')
  jest.setSystemTime(new Date(instant))
  try {
    render({
      template: html`
        <Calendar :model-value="value" v-slot="{ months }">
          <CalendarGrid v-for="month in months" :key="month.key" :month="month">
            <thead>
              <tr>
                <th v-for="wd in month.weekdays" :key="wd.long" :abbr="wd.long">{{ wd.short }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(week, i) in month.weeks" :key="i">
                <CalendarCell
                  v-for="day in week"
                  :key="day.date"
                  :date="day.date"
                  v-slot="{ number }"
                >
                  {{ number }}
                </CalendarCell>
              </tr>
            </tbody>
          </CalendarGrid>
        </Calendar>
      `,
      setup: () => ({ value }),
    })
  } finally {
    jest.useRealTimers()
  }
}

// 07:00 UTC is the same calendar day in New York and in Kiritimati.
const SAME_DAY_EVERYWHERE = '2026-11-15T07:00:00Z'

it.each([
  ['2026-11-15', 'November 2026'],
  ['2026-01-01', 'January 2026'],
  ['2026-12-31', 'December 2026'],
])('names the grid holding %s "%s"', async (value, name) => {
  renderAt(SAME_DAY_EVERYWHERE, value)
  await nextTick()
  assertCalendarGrid({ name })
})

it('labels the weekdays, starting on Monday', async () => {
  renderAt(SAME_DAY_EVERYWHERE, null)
  await nextTick()

  let headers = Array.from(document.querySelectorAll('th'))
  expect(headers.map((th) => th.textContent)).toEqual([
    'Mon',
    'Tue',
    'Wed',
    'Thu',
    'Fri',
    'Sat',
    'Sun',
  ])
  expect(headers.map((th) => th.getAttribute('abbr'))).toEqual([
    'Monday',
    'Tuesday',
    'Wednesday',
    'Thursday',
    'Friday',
    'Saturday',
    'Sunday',
  ])
})

it('labels every cell with its full date and its day number', async () => {
  renderAt(SAME_DAY_EVERYWHERE, '2026-01-15')
  await nextTick()

  let cells = getCalendarCells()
  assertCalendarCell({ label: 'Monday, December 29, 2025' }, cells[0])
  expect(cells[0]).toHaveTextContent('29')
  assertCalendarCell({ label: 'Thursday, January 1, 2026' }, cells[3])
  expect(cells[3]).toHaveTextContent('1')
  assertCalendarCell({ label: 'Saturday, January 31, 2026' }, cells[33])
  assertCalendarCell({ label: 'Sunday, February 8, 2026' }, cells[41])
})

it.each([
  [
    '2026-11-24T12:00:00Z',
    {
      'America/New_York': 'Tuesday, November 24, 2026',
      'Pacific/Kiritimati': 'Wednesday, November 25, 2026',
    },
  ],
])('at %s marks the local date as today', async (instant, expected) => {
  renderAt(instant, null)
  await nextTick()

  let current = getCalendarCells().filter((cell) => cell.getAttribute('aria-current') === 'date')
  expect(current.map((cell) => cell.getAttribute('aria-label'))).toEqual([
    expected[process.env.TZ as keyof typeof expected],
  ])
})
