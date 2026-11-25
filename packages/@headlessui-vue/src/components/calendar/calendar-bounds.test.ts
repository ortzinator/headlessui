import { nextTick } from 'vue'
import {
  assertCalendarCell,
  assertCalendarGrid,
  assertCalendarSelection,
  assertCalendarTabStop,
  getCalendarCell,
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
        <Calendar ${rootAttributes} v-slot="{ months }">
          <CalendarPrev id="prev" v-slot="{ disabled }">{{ disabled ? 'disabled' : '' }}</CalendarPrev>
          <CalendarNext id="next" v-slot="{ disabled }">{{ disabled ? 'disabled' : '' }}</CalendarNext>
          <CalendarGrid v-for="month in months" :key="month.key" :month="month">
            <tr v-for="(week, i) in month.weeks" :key="i">
              <CalendarCell
                v-for="day in week"
                :key="day.date"
                :date="day.date"
                v-slot="{ disabled, outOfRange }"
              >{{ [disabled && 'disabled', outOfRange && 'out-of-range'].filter(Boolean).join(' ') }}</CalendarCell>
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
  renderCalendar(`${rootAttributes} @update:modelValue="changes.push($event)"`, () => ({
    changes,
  }))
  return changes
}

const getPrev = () => document.getElementById('prev')!
const getNext = () => document.getElementById('next')!
const cell = (date: string) => getCalendarCell(label(date))!
const state = (date: string) => cell(date).getAttribute('data-headlessui-state')

function label(date: string) {
  return new Intl.DateTimeFormat('en-US', { dateStyle: 'full', timeZone: 'UTC' }).format(
    new Date(`${date}T00:00:00Z`)
  )
}

describe('bounds', () => {
  it('marks dates before min and after max as out of range, with no tabindex', async () => {
    renderCalendar('default-value="2026-11-10" min="2026-11-05" max="2026-11-19"')
    await nextTick()

    for (let date of ['2026-11-04', '2026-11-20']) {
      assertCalendarCell({ label: label(date) }, cell(date))
      expect(cell(date)).toHaveAttribute('aria-disabled', 'true')
      expect(cell(date)).not.toHaveAttribute('tabindex')
      expect(cell(date)).toHaveTextContent('out-of-range')
      expect(state(date)).toBe('out-of-range')
    }

    // The bounds themselves are inclusive.
    for (let date of ['2026-11-05', '2026-11-19']) {
      expect(cell(date)).not.toHaveAttribute('aria-disabled')
      expect(cell(date)).toHaveAttribute('tabindex', '-1')
      expect(state(date)).toBe('')
    }
  })

  it('ignores a click on an out-of-range date', async () => {
    let changes = renderWithChanges('default-value="2026-11-10" min="2026-11-05"')
    await nextTick()

    await click(cell('2026-11-04'))
    await nextTick()

    expect(changes).toEqual([])
    assertCalendarSelection([label('2026-11-10')])
    assertCalendarTabStop(label('2026-11-10'))
  })

  it('stops a key move at the bound', async () => {
    renderCalendar('default-value="2026-11-18" min="2026-11-03" max="2026-11-20"')
    await nextTick()
    await focus(cell('2026-11-18'))

    await press(Keys.ArrowDown)
    assertCalendarTabStop(label('2026-11-20'), { active: true })
    await press(Keys.PageDown)
    assertCalendarTabStop(label('2026-11-20'), { active: true })

    await press(Keys.PageUp)
    assertCalendarTabStop(label('2026-11-03'), { active: true })
    await press(Keys.ArrowLeft)
    assertCalendarTabStop(label('2026-11-03'), { active: true })
  })

  it('disables Prev when the previous month ends before min, and Next when the next starts after max', async () => {
    renderCalendar('default-value="2026-11-10" min="2026-10-31" max="2026-12-01"')
    await nextTick()

    for (let button of [getPrev(), getNext()]) {
      expect(button).not.toHaveAttribute('disabled')
      expect(button).toHaveAttribute('data-headlessui-state', '')
      expect(button).toHaveTextContent('')
    }

    await click(getNext())
    assertCalendarGrid({ name: 'December 2026' })
    expect(getNext()).toHaveAttribute('disabled')
    expect(getNext()).toHaveAttribute('data-headlessui-state', 'disabled')
    expect(getNext()).toHaveTextContent('disabled')

    await click(getNext())
    assertCalendarGrid({ name: 'December 2026' })

    await click(getPrev())
    await click(getPrev())
    assertCalendarGrid({ name: 'October 2026' })
    expect(getPrev()).toHaveAttribute('disabled')
    expect(getPrev()).toHaveAttribute('data-headlessui-state', 'disabled')
    expect(getNext()).not.toHaveAttribute('disabled')

    await click(getPrev())
    assertCalendarGrid({ name: 'October 2026' })
  })

  it('clamps the tab stop moved by Prev/Next to the bounds', async () => {
    renderCalendar('default-value="2026-11-25" min="2026-10-28" max="2026-12-10"')
    await nextTick()

    await click(getNext())
    assertCalendarTabStop(label('2026-12-10'))
    await click(getPrev())
    await click(getPrev())
    // The tab stop left the view in November, so it moves with it: Dec 10 − 1 month = Oct 10, clamped.
    assertCalendarTabStop(label('2026-10-28'))
  })

  it.each([
    ['the value, when it is in range', 'default-value="2026-11-10" min="2026-11-01"', '2026-11-10'],
    [
      'today, when the value is out of range',
      'default-value="2026-10-10" min="2026-11-01"',
      '2026-11-15',
    ],
    ['today, without a value', 'min="2026-11-01" max="2026-11-30"', '2026-11-15'],
    ['min, when today is before it', 'default-value="2026-10-10" min="2027-02-03"', '2027-02-03'],
    ['max, when today is after it', 'max="2026-03-04"', '2026-03-04'],
  ])('starts the tab stop on %s', async (_name, attributes, expected) => {
    renderCalendar(attributes)
    await nextTick()
    assertCalendarTabStop(label(expected))
  })

  it("doesn't pull the window back to stay inside max", async () => {
    renderCalendar('max="2027-02-03" default-value="2027-02-03"')
    await nextTick()
    assertCalendarGrid({ name: 'February 2027' })
    expect(getNext()).toHaveAttribute('disabled')
  })

  it('keeps an out-of-range value untouched and selected', async () => {
    let changes = renderWithChanges('default-value="2026-11-25" max="2026-11-20"')
    await nextTick()

    expect(changes).toEqual([])
    assertCalendarSelection([label('2026-11-25')])
    assertCalendarTabStop(label('2026-11-15'))
  })

  it('warns when min is after max, and ignores both bounds', async () => {
    let warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      renderCalendar('default-value="2026-11-10" min="2026-11-20" max="2026-11-05"')
      await nextTick()

      expect(warn).toHaveBeenCalledTimes(1)
      expect(warn).toHaveBeenCalledWith(
        '<Calendar /> received a min (2026-11-20) after its max (2026-11-05). Both are ignored.'
      )
      expect(cell('2026-11-02')).not.toHaveAttribute('aria-disabled')
      expect(cell('2026-11-25')).not.toHaveAttribute('aria-disabled')
      expect(getPrev()).not.toHaveAttribute('disabled')
      expect(getNext()).not.toHaveAttribute('disabled')
      assertCalendarTabStop(label('2026-11-10'))
    } finally {
      warn.mockRestore()
    }
  })
})

describe('disabled dates', () => {
  // Weekends are disabled.
  function renderWeekendsDisabled(rootAttributes: string) {
    let changes: unknown[] = []
    renderCalendar(
      `${rootAttributes} :is-date-disabled="isWeekend" @update:modelValue="changes.push($event)"`,
      () => ({
        changes,
        isWeekend: (date: string) => [0, 6].includes(new Date(`${date}T00:00:00Z`).getUTCDay()),
      })
    )
    return changes
  }

  it('marks disabled dates with aria-disabled and the disabled token, keeping them focusable', async () => {
    renderWeekendsDisabled('default-value="2026-11-10"')
    await nextTick()

    expect(cell('2026-11-14')).toHaveAttribute('aria-disabled', 'true')
    expect(cell('2026-11-14')).toHaveAttribute('tabindex', '-1')
    expect(cell('2026-11-14')).toHaveTextContent('disabled')
    expect(state('2026-11-14')).toBe('weekend disabled')
    expect(cell('2026-11-13')).not.toHaveAttribute('aria-disabled')
    expect(state('2026-11-13')).toBe('')
  })

  it('lets arrow keys land on a disabled date, which Enter and Space then ignore', async () => {
    let changes = renderWeekendsDisabled('default-value="2026-11-13"')
    await nextTick()
    await focus(cell('2026-11-13'))

    await press(Keys.ArrowRight)
    assertCalendarTabStop(label('2026-11-14'), { active: true })
    await press(Keys.Enter)
    await press(Keys.Space)

    expect(changes).toEqual([])
    assertCalendarSelection([label('2026-11-13')])

    // Keys keep working from a disabled date.
    await press(Keys.ArrowRight)
    assertCalendarTabStop(label('2026-11-15'), { active: true })
    await press(Keys.ArrowRight)
    assertCalendarTabStop(label('2026-11-16'), { active: true })
  })

  it('moves focus to a clicked disabled date without selecting it', async () => {
    let changes = renderWeekendsDisabled('default-value="2026-11-13"')
    await nextTick()

    await click(cell('2026-11-15'))
    await nextTick()

    assertCalendarTabStop(label('2026-11-15'), { active: true })
    expect(changes).toEqual([])
    assertCalendarSelection([label('2026-11-13')])
  })

  it('keeps a disabled value untouched and starts the tab stop on it', async () => {
    let changes = renderWeekendsDisabled('default-value="2026-11-14"')
    await nextTick()

    expect(changes).toEqual([])
    assertCalendarSelection([label('2026-11-14')])
    assertCalendarTabStop(label('2026-11-14'))
  })

  it('may start the tab stop on a disabled bound', async () => {
    renderWeekendsDisabled('min="2026-11-21"')
    await nextTick()
    assertCalendarTabStop(label('2026-11-21'))
  })
})

describe('root disabled', () => {
  it('reports every cell disabled, with no tab stop, and ignores clicks', async () => {
    let changes = renderWithChanges('default-value="2026-11-10" disabled')
    await nextTick()

    for (let date of ['2026-11-10', '2026-11-11', '2026-11-30']) {
      expect(cell(date)).toHaveAttribute('aria-disabled', 'true')
      expect(cell(date)).not.toHaveAttribute('tabindex')
      expect(cell(date)).toHaveTextContent('disabled')
    }
    expect(state('2026-11-11')).toBe('disabled')

    await click(cell('2026-11-11'))
    await nextTick()

    expect(changes).toEqual([])
    expect(document.activeElement).toBe(document.body)
    assertCalendarSelection([label('2026-11-10')])
  })

  it('disables Prev/Next and gives the root the disabled token', async () => {
    renderCalendar('id="root" default-value="2026-11-10" disabled')
    await nextTick()

    expect(document.getElementById('root')).toHaveAttribute('data-headlessui-state', 'disabled')
    for (let button of [getPrev(), getNext()]) {
      expect(button).toHaveAttribute('disabled')
      expect(button).toHaveAttribute('data-headlessui-state', 'disabled')
    }
    await click(getNext())
    assertCalendarGrid({ name: 'November 2026' })
  })

  it('gives an enabled root an empty state', async () => {
    renderCalendar('id="root" default-value="2026-11-10"')
    await nextTick()
    expect(document.getElementById('root')).toHaveAttribute('data-headlessui-state', '')
  })
})

describe('Invalid bounds', () => {
  it.each([
    ['min', '2026-13-01'],
    ['min', '2026-11-5'],
    ['max', 'tomorrow'],
  ])('warns about the %s %j and ignores it', async (name, invalid) => {
    let warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      renderCalendar(`default-value="2026-11-10" ${name}="${invalid}"`)
      await nextTick()

      expect(warn).toHaveBeenCalledTimes(1)
      expect(warn).toHaveBeenCalledWith(
        `<Calendar /> received an invalid ${name}: ${JSON.stringify(invalid)}. ` +
          `Expected a YYYY-MM-DD date. The ${name} is ignored.`
      )
      expect(cell('2026-11-02')).not.toHaveAttribute('aria-disabled')
      expect(cell('2026-11-30')).not.toHaveAttribute('aria-disabled')
      expect(getPrev()).not.toHaveAttribute('disabled')
      expect(getNext()).not.toHaveAttribute('disabled')
    } finally {
      warn.mockRestore()
    }
  })

  it('keeps the valid bound when the other one is invalid', async () => {
    let warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      renderCalendar('default-value="2026-11-10" min="nope" max="2026-11-20"')
      await nextTick()

      expect(warn).toHaveBeenCalledTimes(1)
      expect(cell('2026-11-02')).not.toHaveAttribute('aria-disabled')
      expect(cell('2026-11-21')).toHaveAttribute('aria-disabled', 'true')
    } finally {
      warn.mockRestore()
    }
  })

  it.each([
    ['an invalid bound', 'min="nope" max="2026-11-30"'],
    ['min after max', 'min="2026-11-20" max="2026-11-05"'],
  ])('warns nothing about %s when __DEV__ is false', async (_name, attributes) => {
    let warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
    let global = globalThis as unknown as { __DEV__: boolean }
    global.__DEV__ = false
    try {
      renderCalendar(`default-value="2026-11-10" ${attributes}`)
      await nextTick()
      expect(warn).not.toHaveBeenCalled()
    } finally {
      global.__DEV__ = true
      warn.mockRestore()
    }
  })
})

describe('as="template" cells', () => {
  function renderTemplateCells(rootAttributes = '') {
    let changes: unknown[] = []
    ;(jest.useFakeTimers as unknown as (implementation: 'modern') => void)('modern')
    jest.setSystemTime(new Date(NOW))
    try {
      render({
        template: `
          <Calendar ${rootAttributes} @update:modelValue="changes.push($event)" v-slot="{ months }">
            <CalendarGrid v-for="month in months" :key="month.key" :month="month">
              <tr v-for="(week, i) in month.weeks" :key="i">
                <CalendarCell v-for="day in week" :key="day.date" :date="day.date" as="template">
                  <td>{{ day.number }}</td>
                </CalendarCell>
              </tr>
            </CalendarGrid>
          </Calendar>
        `,
        setup: () => ({
          changes,
          isWeekend: (date: string) => [0, 6].includes(new Date(`${date}T00:00:00Z`).getUTCDay()),
        }),
      })
    } finally {
      jest.useRealTimers()
    }
    return changes
  }

  it('marks disabled and out-of-range dates with aria-disabled', async () => {
    renderTemplateCells('default-value="2026-11-10" min="2026-11-05" :is-date-disabled="isWeekend"')
    await nextTick()

    expect(cell('2026-11-14')).toHaveAttribute('aria-disabled', 'true')
    expect(cell('2026-11-02')).toHaveAttribute('aria-disabled', 'true')
    expect(cell('2026-11-13')).not.toHaveAttribute('aria-disabled')
  })

  it('keeps a disabled date focusable by keys, which Enter then ignores', async () => {
    let changes = renderTemplateCells('default-value="2026-11-13" :is-date-disabled="isWeekend"')
    await nextTick()
    await focus(cell('2026-11-13'))

    await press(Keys.ArrowRight)
    assertCalendarTabStop(label('2026-11-14'), { active: true })
    await press(Keys.ArrowRight)
    assertCalendarTabStop(label('2026-11-15'), { active: true })
    await press(Keys.Enter)

    expect(changes).toEqual([])
  })
})
