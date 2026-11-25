import { nextTick, ref } from 'vue'
import {
  assertCalendarLiveRegion,
  assertCalendarTabStop,
  getCalendarCell,
  getCalendarGrids,
} from '../../test-utils/accessibility-assertions'
import { Keys, click, focus, press, shift } from '../../test-utils/interactions'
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
        <Calendar ${rootAttributes} v-slot="{ months, heading, visibleMonth }">
          <span id="heading">{{ heading }}</span>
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

function renderWithChanges(rootAttributes = '') {
  let changes: unknown[] = []
  renderCalendar(`${rootAttributes} @update:visibleMonth="changes.push($event)"`, () => ({
    changes,
  }))
  return changes
}

const getPrev = () => document.getElementById('prev')!
const getNext = () => document.getElementById('next')!
const getHeading = () => document.getElementById('heading')!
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

describe('multiple months', () => {
  it('shows that many consecutive months, starting at the month of the initial focus', async () => {
    renderCalendar('default-value="2026-11-10" :months="3"')
    await nextTick()

    expect(gridNames()).toEqual(['November 2026', 'December 2026', 'January 2027'])
    expect(document.getElementById('visible-month')).toHaveTextContent('2026-11')
  })

  it('heading spans the first and last month', async () => {
    renderCalendar('default-value="2026-11-10" :months="2"')
    await nextTick()

    expect(getHeading()).toHaveTextContent('November – December 2026')
  })

  it('heading spans years', async () => {
    renderCalendar('default-value="2026-12-10" :months="2"')
    await nextTick()

    expect(getHeading()).toHaveTextContent('December 2026 – January 2027')
  })

  it('a trailing day is inert in one grid and real in the next', async () => {
    renderCalendar('default-value="2026-11-10" :months="2"')
    await nextTick()

    let [november, december] = getCalendarGrids()
    let trailing = getCalendarCell('Tuesday, December 1, 2026', november)!
    let real = getCalendarCell('Tuesday, December 1, 2026', december)!

    expect(trailing).not.toHaveAttribute('tabindex')
    expect(trailing.getAttribute('data-headlessui-state')).toContain('outside-month')
    expect(real).toHaveAttribute('tabindex', '-1')
    expect(real.getAttribute('data-headlessui-state')).not.toContain('outside-month')

    await click(trailing)
    assertCalendarTabStop('Tuesday, November 10, 2026')

    await click(real)
    assertCalendarTabStop('Tuesday, December 1, 2026', { active: true })
    expect(document.activeElement).toBe(real)
  })

  describe('crossing grids', () => {
    it.each([
      ['ArrowRight', '2026-11-30', Keys.ArrowRight, '2026-12-01'],
      ['ArrowDown', '2026-11-26', Keys.ArrowDown, '2026-12-03'],
      ['PageDown', '2026-11-10', Keys.PageDown, '2026-12-10'],
      ['ArrowLeft', '2026-12-01', Keys.ArrowLeft, '2026-11-30'],
      ['PageUp', '2026-12-31', Keys.PageUp, '2026-11-30'],
    ] as const)(
      '%s moves straight to the cell in the other grid, without shifting',
      async (_name, start, key, expected) => {
        let changes = renderWithChanges('default-value="2026-11-10" :months="2"')
        await nextTick()
        await click(cell(start))

        await press(key)
        await nextTick()

        expect(gridNames()).toEqual(['November 2026', 'December 2026'])
        assertCalendarTabStop(label(expected), { active: true })
        expect(document.activeElement).toBe(cell(expected))
        expect(changes).toEqual([])
      }
    )
  })

  describe('minimal shifts', () => {
    it.each([
      // Forward: the target's month becomes the last shown month.
      ['ArrowRight', '2026-12-31', Keys.ArrowRight, '2027-01-01', '2026-12'],
      ['PageDown', '2026-12-10', Keys.PageDown, '2027-01-10', '2026-12'],
      ['Shift+PageDown', '2026-11-10', shift(Keys.PageDown), '2027-11-10', '2027-10'],
      // Back: the target's month becomes the first shown month.
      ['ArrowLeft', '2026-11-01', Keys.ArrowLeft, '2026-10-31', '2026-10'],
      ['ArrowUp', '2026-11-03', Keys.ArrowUp, '2026-10-27', '2026-10'],
      ['Shift+PageUp', '2026-12-10', shift(Keys.PageUp), '2025-12-10', '2025-12'],
    ] as const)(
      '%s out of the shown months shifts them just far enough',
      async (_name, start, key, expected, first) => {
        let changes = renderWithChanges('default-value="2026-11-10" :months="2"')
        await nextTick()
        await click(cell(start))

        await press(key)
        await nextTick()

        expect(gridNames()).toEqual([monthLabel(`${first}-01`), monthLabel(`${next(first)}-01`)])
        assertCalendarTabStop(label(expected), { active: true })
        expect(document.activeElement).toBe(cell(expected))
        expect(changes).toEqual([first])
        assertCalendarLiveRegion('')
      }
    )
  })
})

describe('multiple months: Prev/Next', () => {
  it('moves every grid by one month and announces the heading', async () => {
    let changes = renderWithChanges('default-value="2026-11-10" :months="2"')
    await nextTick()

    await click(getNext())

    expect(gridNames()).toEqual(['December 2026', 'January 2027'])
    expect(changes).toEqual(['2026-12'])
    // `formatRange` puts thin spaces around the dash.
    assertCalendarLiveRegion('December 2026\u2009–\u2009January 2027')
  })

  it('keeps the tab stop while it is still in a shown month', async () => {
    renderCalendar('default-value="2026-11-10" :months="2"')
    await nextTick()
    await click(cell('2026-12-10'))

    await click(getNext())
    assertCalendarTabStop('Thursday, December 10, 2026')

    await click(getPrev())
    assertCalendarTabStop('Thursday, December 10, 2026')
  })

  it('moves the tab stop by the same number of months once it leaves the shown months', async () => {
    renderCalendar('default-value="2026-11-10" :months="2"')
    await nextTick()

    await click(getNext())
    assertCalendarTabStop('Thursday, December 10, 2026')

    // November – December still shows December 10; October – November doesn't.
    await click(getPrev())
    assertCalendarTabStop('Thursday, December 10, 2026')
    await click(getPrev())
    assertCalendarTabStop('Tuesday, November 10, 2026')
  })

  it('disables Next by the last shown month', async () => {
    renderCalendar('default-value="2026-11-10" :months="2" max="2027-01-15"')
    await nextTick()

    expect(getNext()).not.toHaveAttribute('disabled')
    await click(getNext())
    expect(gridNames()).toEqual(['December 2026', 'January 2027'])
    expect(getNext()).toHaveAttribute('disabled')
  })
})

describe('multiple months: runtime months change', () => {
  function renderWithCount(rootAttributes: string, initial: number) {
    let count = ref(initial)
    let changes: unknown[] = []
    renderCalendar(
      `${rootAttributes} :months="count" @update:visibleMonth="changes.push($event)"`,
      () => ({ count, changes })
    )
    return { count, changes }
  }

  it('adds grids at the end, keeping the first month and the tab stop', async () => {
    let { count, changes } = renderWithCount('default-value="2026-11-10"', 1)
    await nextTick()

    count.value = 3
    await nextTick()

    expect(gridNames()).toEqual(['November 2026', 'December 2026', 'January 2027'])
    assertCalendarTabStop('Tuesday, November 10, 2026')
    expect(changes).toEqual([])
  })

  it('removes grids at the end, keeping a tab stop that is still shown', async () => {
    let { count, changes } = renderWithCount('default-value="2026-11-10"', 3)
    await nextTick()
    await click(cell('2026-12-10'))

    count.value = 2
    await nextTick()

    expect(gridNames()).toEqual(['November 2026', 'December 2026'])
    assertCalendarTabStop('Thursday, December 10, 2026')
    expect(changes).toEqual([])
  })

  it('moves a tab stop in a removed month to the same day in the new last month, quietly', async () => {
    let { count, changes } = renderWithCount('default-value="2026-11-10"', 3)
    await nextTick()
    await click(cell('2027-01-21'))
    await focus(getNext())

    count.value = 2
    await nextTick()

    expect(gridNames()).toEqual(['November 2026', 'December 2026'])
    assertCalendarTabStop('Monday, December 21, 2026')
    expect(document.activeElement).toBe(getNext())
    expect(changes).toEqual([])
    assertCalendarLiveRegion('')
  })

  it('clamps the moved tab stop to the end of the month', async () => {
    let { count } = renderWithCount('default-value="2027-01-10"', 3)
    await nextTick()
    await click(cell('2027-03-31'))

    count.value = 2
    await nextTick()

    assertCalendarTabStop('Sunday, February 28, 2027')
  })

  it('clamps the moved tab stop to the bounds', async () => {
    let { count } = renderWithCount('default-value="2027-02-25" min="2027-02-20"', 2)
    await nextTick()
    await click(cell('2027-03-10'))

    count.value = 1
    await nextTick()

    assertCalendarTabStop('Saturday, February 20, 2027')
  })
})

describe('multiple months: warnings', () => {
  it.each([
    ['0', 0],
    ['-2', -2],
    ['1.5', 1.5],
    ["'2'", '2'],
  ] as const)('warns about months=%s and shows one month', async (expression, invalid) => {
    let warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      renderCalendar(`default-value="2026-11-10" :months="${expression}"`)
      await nextTick()

      expect(warn).toHaveBeenCalledTimes(1)
      expect(warn).toHaveBeenCalledWith(
        `<Calendar /> received an invalid months: ${JSON.stringify(invalid)}. ` +
          'Expected a positive integer. It is treated as 1.'
      )
      expect(gridNames()).toEqual(['November 2026'])
      expect(getHeading()).toHaveTextContent('November 2026')
    } finally {
      warn.mockRestore()
    }
  })

  it('warns nothing about an invalid months when __DEV__ is false', async () => {
    let warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
    let global = globalThis as unknown as { __DEV__: boolean }
    global.__DEV__ = false
    try {
      renderCalendar('default-value="2026-11-10" :months="0"')
      await nextTick()
      expect(warn).not.toHaveBeenCalled()
      expect(gridNames()).toEqual(['November 2026'])
    } finally {
      global.__DEV__ = true
      warn.mockRestore()
    }
  })
})

function next(month: string) {
  let [year, m] = month.split('-').map(Number)
  return m === 12 ? `${year + 1}-01` : `${year}-${String(m + 1).padStart(2, '0')}`
}
