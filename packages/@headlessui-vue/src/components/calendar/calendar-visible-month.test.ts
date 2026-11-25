import { nextTick, ref } from 'vue'
import {
  assertCalendarLiveRegion,
  assertCalendarTabStop,
  getCalendarCell,
  getCalendarGrids,
  recordCalendarAnnouncements,
} from '../../test-utils/accessibility-assertions'
import { Keys, click, focus, press } from '../../test-utils/interactions'
import { createRenderTemplate } from '../../test-utils/vue-testing-library'
import { Calendar, CalendarCell, CalendarGrid, CalendarNext, CalendarPrev } from './calendar'

const render = createRenderTemplate({
  Calendar,
  CalendarGrid,
  CalendarCell,
  CalendarPrev,
  CalendarNext,
})

// en-US with weeks starting on Monday, as in the other Calendar tests.
beforeAll(() => void (document.documentElement.lang = 'en-US-u-fw-mon'))
afterAll(() => void (document.documentElement.lang = ''))

// November 15, 2026.
const NOW = '2026-11-15T08:00:00Z'

// Today is read on mount, so the clock is only stopped while mounting: the interaction helpers wait
// on real animation frames.
function renderCalendar(rootAttributes = '', setup: () => object = () => ({})) {
  // Jest 26 takes 'modern' (needed for `setSystemTime`); the installed `@types/jest` is newer.
  ;(jest.useFakeTimers as unknown as (implementation: 'modern') => void)('modern')
  jest.setSystemTime(new Date(NOW))
  try {
    return render({
      template: `
        <Calendar ${rootAttributes} v-slot="{ months, visibleMonth }">
          <span id="visible-month">{{ visibleMonth }}</span>
          <CalendarPrev id="prev">Previous month</CalendarPrev>
          <CalendarNext id="next">Next month</CalendarNext>
          <CalendarGrid v-for="month in months" :key="month.key" :month="month">
            <tr v-for="(week, i) in month.weeks" :key="i">
              <CalendarCell v-for="day in week" :key="day.date" :date="day.date" />
            </tr>
          </CalendarGrid>
        </Calendar>
      `,
      setup,
    })
  } finally {
    jest.useRealTimers()
  }
}

const getPrev = () => document.getElementById('prev')!
const getNext = () => document.getElementById('next')!
const gridNames = () => getCalendarGrids().map((grid) => grid.getAttribute('aria-label'))

/** The cell for `date` in the grid of its own month, not a trailing copy in a neighbouring grid. */
function cell(date: string) {
  let month = monthLabel(date)
  let grid = getCalendarGrids().find((grid) => grid.getAttribute('aria-label') === month) ?? null
  return getCalendarCell(label(date), grid)!
}

function label(date: string) {
  return new Intl.DateTimeFormat('en-US', { dateStyle: 'full', timeZone: 'UTC' }).format(
    new Date(`${date}T00:00:00Z`)
  )
}

function monthLabel(date: string) {
  return new Intl.DateTimeFormat('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${date}T00:00:00Z`))
}

describe('visibleMonth and external v-model', () => {
  describe('uncontrolled', () => {
    it('defaultVisibleMonth sets the first visible month', async () => {
      renderCalendar('default-value="2026-11-10" default-visible-month="2027-03"')
      await nextTick()

      expect(gridNames()).toEqual(['March 2027'])
      expect(document.getElementById('visible-month')).toHaveTextContent('2027-03')
    })

    it('moves the initial tab stop into the window by whole months', async () => {
      renderCalendar('default-value="2026-11-10" default-visible-month="2027-03"')
      await nextTick()

      assertCalendarTabStop('Wednesday, March 10, 2027')
    })

    it('keeps an initial tab stop that the window already shows', async () => {
      renderCalendar('default-value="2026-11-10" default-visible-month="2026-10" :months="2"')
      await nextTick()

      expect(gridNames()).toEqual(['October 2026', 'November 2026'])
      assertCalendarTabStop('Tuesday, November 10, 2026')
    })

    it('does not clamp the window to the bounds', async () => {
      renderCalendar('default-visible-month="2027-03" max="2026-12-31"')
      await nextTick()

      expect(gridNames()).toEqual(['March 2027'])
      expect(getNext()).toHaveAttribute('disabled')
    })

    it('emits update:visibleMonth from Prev/Next', async () => {
      let changes: unknown[] = []
      renderCalendar(
        'default-visible-month="2027-03" @update:visibleMonth="changes.push($event)"',
        () => ({ changes })
      )
      await nextTick()

      await click(getPrev())

      expect(gridNames()).toEqual(['February 2027'])
      expect(changes).toEqual(['2027-02'])
    })

    it('shifts the window just far enough for an external v-model change', async () => {
      let value = ref<string | null>('2026-11-10')
      let changes: unknown[] = []
      renderCalendar(
        ':model-value="value" :months="2" @update:visibleMonth="changes.push($event)"',
        () => ({ value, changes })
      )
      await nextTick()

      value.value = '2027-02-14'
      await nextTick()

      expect(gridNames()).toEqual(['January 2027', 'February 2027'])
      assertCalendarTabStop('Sunday, February 14, 2027')
      expect(changes).toEqual(['2027-01'])
      assertCalendarLiveRegion('')
    })
  })

  describe('controlled visibleMonth set from outside', () => {
    function renderVisible(rootAttributes: string, initial: string) {
      let visibleMonth = ref(initial)
      let changes: unknown[] = []
      renderCalendar(
        `${rootAttributes} v-model:visibleMonth="visibleMonth" ` +
          '@update:visibleMonth="changes.push($event)"',
        () => ({ visibleMonth, changes })
      )
      return { visibleMonth, changes }
    }

    it('shows that month, moves the tab stop by as many months and announces the heading', async () => {
      let { visibleMonth, changes } = renderVisible('default-value="2026-11-10"', '2026-11')
      await nextTick()
      await click(cell('2026-11-10'))

      visibleMonth.value = '2027-11'
      await nextTick()

      expect(gridNames()).toEqual(['November 2027'])
      assertCalendarTabStop('Wednesday, November 10, 2027')
      // DOM focus stays on the old cell, which is gone with its grid.
      expect(document.activeElement).not.toBe(cell('2027-11-10'))
      assertCalendarLiveRegion('November 2027')
      expect(changes).toEqual([])
    })

    it('announces the heading even when it repeats the last announcement', async () => {
      let { visibleMonth } = renderVisible('default-value="2026-11-10"', '2026-11')
      await nextTick()
      let announcements = recordCalendarAnnouncements()

      await click(getPrev())
      await focus(cell('2026-10-10'))
      await press(Keys.PageDown)
      await nextTick()
      visibleMonth.value = '2026-10'
      await nextTick()
      await nextTick()

      expect(gridNames()).toEqual(['October 2026'])
      expect(announcements).toEqual(['October 2026', 'October 2026'])
    })

    it('moves the tab stop even when it would still be shown', async () => {
      let { visibleMonth } = renderVisible('default-value="2026-12-10" :months="2"', '2026-11')
      await nextTick()

      visibleMonth.value = '2026-12'
      await nextTick()

      expect(gridNames()).toEqual(['December 2026', 'January 2027'])
      assertCalendarTabStop('Sunday, January 10, 2027')
      assertCalendarLiveRegion('December 2026 – January 2027')
    })

    it('clamps the moved tab stop to the end of the month', async () => {
      let { visibleMonth } = renderVisible('default-value="2027-01-31"', '2027-01')
      await nextTick()

      visibleMonth.value = '2027-02'
      await nextTick()

      assertCalendarTabStop('Sunday, February 28, 2027')
    })

    it('clamps the moved tab stop to the bounds', async () => {
      let { visibleMonth } = renderVisible('default-value="2026-11-10" max="2026-12-05"', '2026-11')
      await nextTick()

      visibleMonth.value = '2026-12'
      await nextTick()

      assertCalendarTabStop('Saturday, December 5, 2026')
    })

    it('does not clamp the window to the bounds', async () => {
      let { visibleMonth } = renderVisible('default-value="2026-11-10" max="2026-12-05"', '2026-11')
      await nextTick()

      visibleMonth.value = '2027-03'
      await nextTick()

      expect(gridNames()).toEqual(['March 2027'])
      assertCalendarLiveRegion('March 2027')
    })

    it('Prev/Next emit the new month and follow it through v-model', async () => {
      let { visibleMonth, changes } = renderVisible('default-value="2026-11-10"', '2026-11')
      await nextTick()

      await click(getNext())

      expect(changes).toEqual(['2026-12'])
      expect(visibleMonth.value).toBe('2026-12')
      expect(gridNames()).toEqual(['December 2026'])
      assertCalendarLiveRegion('December 2026')
    })

    it('does not treat its own emit, echoed back, as an outside change', async () => {
      let { changes } = renderVisible('default-value="2026-11-10" :months="2"', '2026-11')
      await nextTick()
      await click(cell('2026-12-10'))

      await click(getNext())

      // The tab stop is still shown, so it stays put.
      assertCalendarTabStop('Thursday, December 10, 2026')
      expect(changes).toEqual(['2026-12'])
    })
    it('follows a year <select> bound to v-model:visibleMonth (the docs example)', async () => {
      let visibleMonth = ref('2026-11')
      render({
        template: `
          <Calendar default-value="2026-11-10" v-model:visibleMonth="visibleMonth" v-slot="{ months }">
            <select
              id="year"
              aria-label="Year"
              :value="visibleMonth.slice(0, 4)"
              @change="visibleMonth = $event.target.value + visibleMonth.slice(4)"
            >
              <option v-for="year in ['2025', '2026', '2027']" :key="year" :value="year">
                {{ year }}
              </option>
            </select>
            <CalendarGrid v-for="month in months" :key="month.key" :month="month">
              <tr v-for="(week, i) in month.weeks" :key="i">
                <CalendarCell v-for="day in week" :key="day.date" :date="day.date" />
              </tr>
            </CalendarGrid>
          </Calendar>
        `,
        setup: () => ({ visibleMonth }),
      })
      await nextTick()

      let year = document.getElementById('year') as HTMLSelectElement
      year.value = '2025'
      year.dispatchEvent(new Event('change'))
      await nextTick()

      expect(visibleMonth.value).toBe('2025-11')
      expect(gridNames()).toEqual(['November 2025'])
      assertCalendarTabStop('Monday, November 10, 2025')
      assertCalendarLiveRegion('November 2025')
    })
  })

  describe('external v-model change', () => {
    function renderValue(rootAttributes: string, initial: string | null, months?: string) {
      let value = ref<string | null>(initial)
      let visibleMonth = ref<string | undefined>(months)
      let changes: unknown[] = []
      renderCalendar(
        `${rootAttributes} v-model="value" ` +
          (months === undefined ? '' : ':visible-month="visibleMonth" ') +
          '@update:visibleMonth="visibleMonth = $event; changes.push($event)"',
        () => ({ value, visibleMonth, changes })
      )
      return { value, visibleMonth, changes }
    }

    it('moves the tab stop to a shown value without moving DOM focus or the window', async () => {
      let { value, changes } = renderValue(':months="2"', '2026-11-10', '2026-11')
      await nextTick()
      await click(getNext())
      await click(getPrev())
      changes.length = 0

      value.value = '2026-12-24'
      await nextTick()

      expect(gridNames()).toEqual(['November 2026', 'December 2026'])
      assertCalendarTabStop('Thursday, December 24, 2026')
      expect(document.activeElement).toBe(getPrev())
      expect(changes).toEqual([])
    })

    it('shifts the window forward just far enough, quietly', async () => {
      let { value, visibleMonth, changes } = renderValue(':months="2"', '2026-11-10', '2026-11')
      await nextTick()

      value.value = '2027-03-01'
      await nextTick()

      expect(gridNames()).toEqual(['February 2027', 'March 2027'])
      assertCalendarTabStop('Monday, March 1, 2027')
      expect(changes).toEqual(['2027-02'])
      expect(visibleMonth.value).toBe('2027-02')
      assertCalendarLiveRegion('')
    })

    it('shifts the window back just far enough', async () => {
      let { value, changes } = renderValue(':months="2"', '2026-11-10', '2026-11')
      await nextTick()

      value.value = '2026-08-05'
      await nextTick()

      expect(gridNames()).toEqual(['August 2026', 'September 2026'])
      assertCalendarTabStop('Wednesday, August 5, 2026')
      expect(changes).toEqual(['2026-08'])
    })

    it.each([
      ['null', null],
      ['an out-of-range value', '2027-06-01'],
      ['an invalid value', 'not a date'],
    ])('keeps the window and the tab stop for %s', async (_name, next) => {
      let warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
      try {
        let { value, changes } = renderValue('max="2027-01-31"', '2026-11-10', '2026-11')
        await nextTick()

        value.value = next
        await nextTick()

        expect(gridNames()).toEqual(['November 2026'])
        assertCalendarTabStop('Tuesday, November 10, 2026')
        expect(changes).toEqual([])
      } finally {
        warn.mockRestore()
      }
    })

    it('does not shift for a pick in the Calendar', async () => {
      let { changes } = renderValue(':months="2"', '2026-11-10', '2026-11')
      await nextTick()

      await click(cell('2026-12-24'))

      expect(gridNames()).toEqual(['November 2026', 'December 2026'])
      assertCalendarTabStop('Thursday, December 24, 2026', { active: true })
      expect(changes).toEqual([])
    })
  })

  describe('visibleMonth and v-model set in the same tick', () => {
    function renderBoth(rootAttributes: string) {
      let value = ref<string | null>('2026-11-10')
      let visibleMonth = ref('2026-11')
      let changes: unknown[] = []
      renderCalendar(
        `${rootAttributes} v-model="value" v-model:visibleMonth="visibleMonth" ` +
          '@update:visibleMonth="changes.push($event)"',
        () => ({ value, visibleMonth, changes })
      )
      return { value, visibleMonth, changes }
    }

    it('visibleMonth wins over a value it does not show', async () => {
      let { value, visibleMonth, changes } = renderBoth('')
      await nextTick()

      value.value = '2027-06-15'
      visibleMonth.value = '2027-02'
      await nextTick()

      expect(gridNames()).toEqual(['February 2027'])
      expect(visibleMonth.value).toBe('2027-02')
      assertCalendarTabStop('Wednesday, February 10, 2027')
      expect(changes).toEqual([])
      assertCalendarLiveRegion('February 2027')
    })

    it('the tab stop goes to a value that visibleMonth shows', async () => {
      let { value, visibleMonth, changes } = renderBoth(':months="2"')
      await nextTick()

      value.value = '2027-03-15'
      visibleMonth.value = '2027-02'
      await nextTick()

      expect(gridNames()).toEqual(['February 2027', 'March 2027'])
      assertCalendarTabStop('Monday, March 15, 2027')
      expect(changes).toEqual([])
    })
  })

  describe('warnings', () => {
    it.each([['2026-13'], ['2026-1'], ['2026-11-10'], ['nope']])(
      'warns about visibleMonth %j and uses the initial window',
      async (invalid) => {
        let warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
        try {
          renderCalendar(`default-value="2026-12-10" visible-month="${invalid}"`)
          await nextTick()

          expect(warn).toHaveBeenCalledTimes(1)
          expect(warn).toHaveBeenCalledWith(
            `<Calendar /> received an invalid visibleMonth: ${JSON.stringify(invalid)}. ` +
              'Expected a YYYY-MM month. It is ignored.'
          )
          expect(gridNames()).toEqual(['December 2026'])
          assertCalendarTabStop('Thursday, December 10, 2026')
        } finally {
          warn.mockRestore()
        }
      }
    )

    it('warns nothing about an invalid visibleMonth when __DEV__ is false', async () => {
      let warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
      let global = globalThis as unknown as { __DEV__: boolean }
      global.__DEV__ = false
      try {
        renderCalendar('default-value="2026-12-10" visible-month="2026-13"')
        await nextTick()
        expect(warn).not.toHaveBeenCalled()
        expect(gridNames()).toEqual(['December 2026'])
      } finally {
        global.__DEV__ = true
        warn.mockRestore()
      }
    })
  })
})
