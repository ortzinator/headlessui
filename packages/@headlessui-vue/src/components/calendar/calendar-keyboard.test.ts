import { nextTick, ref } from 'vue'
import {
  assertCalendarGrid,
  assertCalendarSelection,
  assertCalendarTabStop,
  getCalendarCell,
  getCalendarCells,
  getCalendarGrids,
} from '../../test-utils/accessibility-assertions'
import { Keys, click, focus, press, shift } from '../../test-utils/interactions'
import { createRenderTemplate } from '../../test-utils/vue-testing-library'
import { Calendar, CalendarCell, CalendarGrid } from './calendar'

// Runs under New York and Kiritimati (UTC+14), for the DST tests: date math done in local time would
// gain or lose a day across a transition.

const render = createRenderTemplate({ Calendar, CalendarGrid, CalendarCell })

// en-US with weeks starting on Monday (the `fw` extension), which the Home/End rows assume. Locales
// and week starts are tested in calendar-locale.test.ts.
beforeAll(() => void (document.documentElement.lang = 'en-US-u-fw-mon'))
afterAll(() => void (document.documentElement.lang = ''))

// November 15, 2026 in both New York and Kiritimati.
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
        <Calendar ${rootAttributes} v-slot="{ months }">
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

describe('Roving tab stop', () => {
  it('gives the focused cell tabindex 0, other month cells -1 and outside-month cells none', async () => {
    renderCalendar('default-value="2026-11-10"')
    await nextTick()

    assertCalendarTabStop('Tuesday, November 10, 2026')
    let cells = getCalendarCells()
    expect(getCalendarCell('Wednesday, November 11, 2026')).toHaveAttribute('tabindex', '-1')
    expect(getCalendarCell('Monday, October 26, 2026')).not.toHaveAttribute('tabindex')
    expect(getCalendarCell('Sunday, December 6, 2026')).not.toHaveAttribute('tabindex')
    expect(cells.filter((cell) => cell.hasAttribute('tabindex'))).toHaveLength(30)
  })

  it('starts on today without a value', async () => {
    renderCalendar()
    await nextTick()
    assertCalendarTabStop('Sunday, November 15, 2026')
  })
})

// The label of an ISO date, to name cells in the tables below.
const label = (date: string) =>
  new Intl.DateTimeFormat('en-US', { dateStyle: 'full', timeZone: 'UTC' }).format(
    new Date(`${date}T00:00:00Z`)
  )
const monthName = (date: string) =>
  new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${date}T00:00:00Z`)
  )

type Dir = 'ltr' | 'rtl'
interface Move {
  start: string
  key: keyof typeof KEYS
  dir: Dir
  expectedFocus: string
  /** Root attributes, such as `min`/`max`. */
  bounds?: string
}

const KEYS = {
  ArrowLeft: Keys.ArrowLeft,
  ArrowRight: Keys.ArrowRight,
  ArrowUp: Keys.ArrowUp,
  ArrowDown: Keys.ArrowDown,
  Home: Keys.Home,
  End: Keys.End,
  PageUp: Keys.PageUp,
  PageDown: Keys.PageDown,
  'Shift+PageUp': shift(Keys.PageUp),
  'Shift+PageDown': shift(Keys.PageDown),
  Enter: Keys.Enter,
  Space: Keys.Space,
  Escape: Keys.Escape,
}

// Keys that don't depend on the direction, run in both.
const BOTH: Omit<Move, 'dir'>[] = [
  // ↑ / ↓: one week
  { start: '2026-11-10', key: 'ArrowDown', expectedFocus: '2026-11-17' },
  { start: '2026-11-10', key: 'ArrowUp', expectedFocus: '2026-11-03' },
  { start: '2026-11-26', key: 'ArrowDown', expectedFocus: '2026-12-03' },
  { start: '2026-11-03', key: 'ArrowUp', expectedFocus: '2026-10-27' },
  { start: '2026-12-28', key: 'ArrowDown', expectedFocus: '2027-01-04' },
  { start: '2027-01-04', key: 'ArrowUp', expectedFocus: '2026-12-28' },

  // Home / End: the week (grid row), which starts on Monday for now
  { start: '2026-11-12', key: 'Home', expectedFocus: '2026-11-09' },
  { start: '2026-11-12', key: 'End', expectedFocus: '2026-11-15' },
  { start: '2026-11-09', key: 'Home', expectedFocus: '2026-11-09' },
  { start: '2026-11-15', key: 'End', expectedFocus: '2026-11-15' },
  { start: '2026-12-02', key: 'Home', expectedFocus: '2026-11-30' },
  { start: '2026-11-30', key: 'End', expectedFocus: '2026-12-06' },

  // PageUp / PageDown: one month, clamped to the end of the target month
  { start: '2026-11-10', key: 'PageDown', expectedFocus: '2026-12-10' },
  { start: '2026-11-10', key: 'PageUp', expectedFocus: '2026-10-10' },
  { start: '2026-12-15', key: 'PageDown', expectedFocus: '2027-01-15' },
  { start: '2027-01-15', key: 'PageUp', expectedFocus: '2026-12-15' },
  { start: '2027-01-31', key: 'PageDown', expectedFocus: '2027-02-28' },
  { start: '2028-01-31', key: 'PageDown', expectedFocus: '2028-02-29' },
  { start: '2027-03-31', key: 'PageUp', expectedFocus: '2027-02-28' },
  { start: '2028-03-31', key: 'PageUp', expectedFocus: '2028-02-29' },
  { start: '2026-10-31', key: 'PageDown', expectedFocus: '2026-11-30' },

  // Shift+PageUp / Shift+PageDown: one year, clamped the same way
  { start: '2026-11-10', key: 'Shift+PageDown', expectedFocus: '2027-11-10' },
  { start: '2026-11-10', key: 'Shift+PageUp', expectedFocus: '2025-11-10' },
  { start: '2028-02-29', key: 'Shift+PageDown', expectedFocus: '2029-02-28' },
  { start: '2028-02-29', key: 'Shift+PageUp', expectedFocus: '2027-02-28' },
  { start: '2027-02-28', key: 'Shift+PageDown', expectedFocus: '2028-02-28' },

  // Enter / Space select without moving, Escape does nothing
  { start: '2026-11-10', key: 'Enter', expectedFocus: '2026-11-10' },
  { start: '2026-11-10', key: 'Space', expectedFocus: '2026-11-10' },
  { start: '2026-11-10', key: 'Escape', expectedFocus: '2026-11-10' },

  // Bounds: a move that would pass `min`/`max` stops at the bound
  {
    start: '2026-11-10',
    key: 'ArrowDown',
    bounds: 'max="2026-11-14"',
    expectedFocus: '2026-11-14',
  },
  { start: '2026-11-10', key: 'ArrowUp', bounds: 'min="2026-11-05"', expectedFocus: '2026-11-05' },
  { start: '2026-11-12', key: 'Home', bounds: 'min="2026-11-11"', expectedFocus: '2026-11-11' },
  { start: '2026-11-12', key: 'End', bounds: 'max="2026-11-13"', expectedFocus: '2026-11-13' },
  { start: '2026-11-10', key: 'PageDown', bounds: 'max="2026-11-20"', expectedFocus: '2026-11-20' },
  { start: '2026-11-10', key: 'PageUp', bounds: 'min="2026-10-25"', expectedFocus: '2026-10-25' },
  {
    start: '2026-11-10',
    key: 'Shift+PageDown',
    bounds: 'max="2027-03-01"',
    expectedFocus: '2027-03-01',
  },
  {
    start: '2026-11-10',
    key: 'Shift+PageUp',
    bounds: 'min="2026-01-01"',
    expectedFocus: '2026-01-01',
  },
  {
    start: '2026-11-20',
    key: 'ArrowDown',
    bounds: 'max="2026-11-20"',
    expectedFocus: '2026-11-20',
  },
  { start: '2026-11-05', key: 'ArrowUp', bounds: 'min="2026-11-05"', expectedFocus: '2026-11-05' },
]

const MOVES: Move[] = [
  // ← / →: one day, swapped in RTL
  { start: '2026-11-10', key: 'ArrowRight', dir: 'ltr', expectedFocus: '2026-11-11' },
  { start: '2026-11-10', key: 'ArrowLeft', dir: 'ltr', expectedFocus: '2026-11-09' },
  { start: '2026-11-30', key: 'ArrowRight', dir: 'ltr', expectedFocus: '2026-12-01' },
  { start: '2026-11-01', key: 'ArrowLeft', dir: 'ltr', expectedFocus: '2026-10-31' },
  { start: '2026-12-31', key: 'ArrowRight', dir: 'ltr', expectedFocus: '2027-01-01' },
  { start: '2027-01-01', key: 'ArrowLeft', dir: 'ltr', expectedFocus: '2026-12-31' },
  { start: '2028-02-28', key: 'ArrowRight', dir: 'ltr', expectedFocus: '2028-02-29' },
  { start: '2027-02-28', key: 'ArrowRight', dir: 'ltr', expectedFocus: '2027-03-01' },
  { start: '2026-11-10', key: 'ArrowRight', dir: 'rtl', expectedFocus: '2026-11-09' },
  { start: '2026-11-10', key: 'ArrowLeft', dir: 'rtl', expectedFocus: '2026-11-11' },
  { start: '2026-11-01', key: 'ArrowRight', dir: 'rtl', expectedFocus: '2026-10-31' },
  { start: '2026-11-30', key: 'ArrowLeft', dir: 'rtl', expectedFocus: '2026-12-01' },
  { start: '2027-01-01', key: 'ArrowRight', dir: 'rtl', expectedFocus: '2026-12-31' },
  { start: '2026-12-31', key: 'ArrowLeft', dir: 'rtl', expectedFocus: '2027-01-01' },
  {
    start: '2026-11-10',
    key: 'ArrowRight',
    dir: 'ltr',
    bounds: 'max="2026-11-10"',
    expectedFocus: '2026-11-10',
  },
  {
    start: '2026-11-10',
    key: 'ArrowLeft',
    dir: 'ltr',
    bounds: 'min="2026-11-10"',
    expectedFocus: '2026-11-10',
  },
  {
    start: '2026-11-10',
    key: 'ArrowRight',
    dir: 'rtl',
    bounds: 'min="2026-11-10"',
    expectedFocus: '2026-11-10',
  },
  {
    start: '2026-11-10',
    key: 'ArrowLeft',
    dir: 'rtl',
    bounds: 'max="2026-11-10"',
    expectedFocus: '2026-11-10',
  },
  ...BOTH.flatMap((move) => (['ltr', 'rtl'] as Dir[]).map((dir) => ({ ...move, dir }))),
]

function rootStyle(dir: Dir) {
  return dir === 'rtl' ? 'style="direction: rtl"' : ''
}

describe('Keys', () => {
  // Jest 26 doesn't interpolate `$key` in titles, so the fields go first as `%s` arguments.
  it.each(
    MOVES.map(
      (move) =>
        [move.key, move.start, move.dir, move.bounds ?? '', move.expectedFocus, move] as const
    )
  )('%s from %s (%s) %s focuses %s', async (_key, _start, _dir, _bounds, _expectedFocus, move) => {
    renderCalendar(`default-value="${move.start}" ${move.bounds ?? ''} ${rootStyle(move.dir)}`)
    await nextTick()
    await focus(getCalendarCell(label(move.start)))

    await press(KEYS[move.key])
    await nextTick()

    assertCalendarTabStop(label(move.expectedFocus), { active: true })
    assertCalendarGrid({ name: monthName(move.expectedFocus) })
  })
})

describe('Selection by key', () => {
  it.each([['Enter'], ['Space']] as const)('%s selects the focused date', async (key) => {
    let changes: unknown[] = []
    renderCalendar('default-value="2026-11-10" @update:modelValue="changes.push($event)"', () => ({
      changes,
    }))
    await nextTick()
    await focus(getCalendarCell('Tuesday, November 10, 2026'))
    await press(Keys.ArrowRight)
    await press(KEYS[key])
    await nextTick()

    expect(changes).toEqual(['2026-11-11'])
    assertCalendarSelection(['Wednesday, November 11, 2026'])
    assertCalendarTabStop('Wednesday, November 11, 2026', { active: true })
  })

  it('emits nothing for Enter on the selected date, or for Escape', async () => {
    let changes: unknown[] = []
    renderCalendar('default-value="2026-11-10" @update:modelValue="changes.push($event)"', () => ({
      changes,
    }))
    await nextTick()
    await focus(getCalendarCell('Tuesday, November 10, 2026'))
    await press(Keys.Enter)
    await press(Keys.Escape)

    expect(changes).toEqual([])
  })
})

describe('Click', () => {
  it('moves the tab stop and DOM focus to the clicked cell, then selects it', async () => {
    let changes: unknown[] = []
    renderCalendar('default-value="2026-11-10" @update:modelValue="changes.push($event)"', () => ({
      changes,
    }))
    await nextTick()

    await click(getCalendarCell('Friday, November 20, 2026'))
    await nextTick()

    assertCalendarTabStop('Friday, November 20, 2026', { active: true })
    expect(changes).toEqual(['2026-11-20'])

    await press(Keys.ArrowDown)
    assertCalendarTabStop('Friday, November 27, 2026', { active: true })
  })

  it('leaves the tab stop alone on a click on an outside-month cell', async () => {
    renderCalendar('default-value="2026-11-10"')
    await nextTick()

    await click(getCalendarCell('Tuesday, December 1, 2026'))
    await nextTick()

    assertCalendarTabStop('Tuesday, November 10, 2026')
    assertCalendarGrid({ name: 'November 2026' })
  })
})

describe('Focus state', () => {
  it('exposes focusedDate on the root and focused on the cells', async () => {
    let focusedDate = ref<string | null>(null)
    ;(jest.useFakeTimers as unknown as (implementation: 'modern') => void)('modern')
    jest.setSystemTime(new Date(NOW))
    try {
      render({
        template: `
          <Calendar default-value="2026-11-10" v-slot="{ months, focusedDate }">
            {{ see(focusedDate) }}
            <CalendarGrid :month="months[0]">
              <tr v-for="week in months[0].weeks">
                <CalendarCell v-for="day in week" :date="day.date" v-slot="{ focused }">
                  {{ focused ? 'focused' : '' }}
                </CalendarCell>
              </tr>
            </CalendarGrid>
          </Calendar>
        `,
        setup: () => ({ see: (date: string) => void (focusedDate.value = date) }),
      })
    } finally {
      jest.useRealTimers()
    }
    await nextTick()

    let cell = (label: string) => getCalendarCell(label)!
    expect(focusedDate.value).toBe('2026-11-10')
    expect(cell('Tuesday, November 10, 2026')).toHaveTextContent('focused')
    expect(cell('Tuesday, November 10, 2026')).toHaveAttribute(
      'data-headlessui-state',
      'selected focused'
    )

    await focus(cell('Tuesday, November 10, 2026'))
    await press(Keys.ArrowRight)
    await nextTick()

    expect(focusedDate.value).toBe('2026-11-11')
    expect(cell('Wednesday, November 11, 2026')).toHaveTextContent('focused')
    expect(cell('Wednesday, November 11, 2026')).toHaveAttribute('data-headlessui-state', 'focused')
    expect(cell('Tuesday, November 10, 2026')).not.toHaveTextContent('focused')
    expect(cell('Tuesday, November 10, 2026')).toHaveAttribute('data-headlessui-state', 'selected')
  })
})

describe('Direction', () => {
  it("reads the root's direction on each keydown", async () => {
    renderCalendar('default-value="2026-11-10"')
    await nextTick()
    await focus(getCalendarCell('Tuesday, November 10, 2026'))

    await press(Keys.ArrowRight)
    assertCalendarTabStop('Wednesday, November 11, 2026', { active: true })

    let root = getCalendarGrids()[0].parentElement!
    root.style.direction = 'rtl'
    await press(Keys.ArrowRight)
    assertCalendarTabStop('Tuesday, November 10, 2026', { active: true })
  })
})

describe('Roles', () => {
  it('has no role="application"', async () => {
    renderCalendar()
    await nextTick()
    expect(document.querySelector('[role="application"]')).toBe(null)
  })
})

// The US switches to and from daylight saving time on these dates in 2026. Moving by local-time
// milliseconds would skip or repeat a day in New York.
describe('Daylight saving time', () => {
  it.each([
    ['2026-03-07', 'ArrowRight', '2026-03-08'],
    ['2026-03-08', 'ArrowRight', '2026-03-09'],
    ['2026-03-09', 'ArrowLeft', '2026-03-08'],
    ['2026-03-08', 'ArrowLeft', '2026-03-07'],
    ['2026-10-31', 'ArrowRight', '2026-11-01'],
    ['2026-11-01', 'ArrowRight', '2026-11-02'],
    ['2026-11-02', 'ArrowLeft', '2026-11-01'],
    ['2026-11-01', 'ArrowLeft', '2026-10-31'],
  ] as const)('%s %s moves exactly one day to %s', async (start, key, expected) => {
    renderCalendar(`default-value="${start}"`)
    await nextTick()
    await focus(getCalendarCell(label(start)))

    await press(KEYS[key])
    await nextTick()

    assertCalendarTabStop(label(expected), { active: true })
  })
})
