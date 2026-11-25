import { nextTick } from 'vue'
import {
  assertCalendarGrid,
  assertCalendarLiveRegion,
  assertCalendarTabStop,
  getCalendarCell,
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

const NOW = '2026-11-15T08:00:00Z'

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

const getPrev = () => document.getElementById('prev')
const getNext = () => document.getElementById('next')

function renderWithChanges(rootAttributes = '') {
  let changes: unknown[] = []
  renderCalendar(`${rootAttributes} @update:visibleMonth="changes.push($event)"`, () => ({
    changes,
  }))
  return changes
}

describe('Prev/Next', () => {
  it('Next shows the following month, emits it and announces the heading', async () => {
    let changes = renderWithChanges('default-value="2026-11-10"')
    await nextTick()

    await click(getNext())

    assertCalendarGrid({ name: 'December 2026' })
    expect(changes).toEqual(['2026-12'])
    assertCalendarLiveRegion('December 2026')
  })

  it('Prev shows the preceding month, emits it and announces the heading', async () => {
    let changes = renderWithChanges('default-value="2026-11-10"')
    await nextTick()

    await click(getPrev())

    assertCalendarGrid({ name: 'October 2026' })
    expect(changes).toEqual(['2026-10'])
    assertCalendarLiveRegion('October 2026')
  })

  it('announces the newest heading after each activation', async () => {
    let changes = renderWithChanges('default-value="2026-11-10"')
    await nextTick()

    await click(getNext())
    await click(getNext())
    assertCalendarLiveRegion('January 2027')
    await click(getPrev())
    assertCalendarLiveRegion('December 2026')
    expect(changes).toEqual(['2026-12', '2027-01', '2026-12'])
  })

  it('moves the tab stop by the same number of months, keeping DOM focus on the button', async () => {
    renderCalendar('default-value="2026-11-10"')
    await nextTick()

    await click(getNext())
    assertCalendarTabStop('Thursday, December 10, 2026')
    expect(document.activeElement).toBe(getNext())

    await click(getPrev())
    await click(getPrev())
    assertCalendarTabStop('Saturday, October 10, 2026')
    expect(document.activeElement).toBe(getPrev())
  })

  it('clamps the moved tab stop to the end of the month', async () => {
    renderCalendar('default-value="2027-01-31"')
    await nextTick()

    await click(getNext())
    assertCalendarTabStop('Sunday, February 28, 2027')
    await click(getNext())
    assertCalendarTabStop('Sunday, March 28, 2027')
  })

  it('renders a type="button" button with no built-in name', async () => {
    renderCalendar('default-value="2026-11-10"')
    await nextTick()

    for (let button of [getPrev(), getNext()]) {
      expect(button?.tagName).toBe('BUTTON')
      expect(button).toHaveAttribute('type', 'button')
      expect(button).not.toHaveAttribute('aria-label')
    }
    expect(getPrev()).toHaveTextContent('Previous month')
    expect(getNext()).toHaveTextContent('Next month')
  })

  it('throws outside a Calendar', () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {})
    expect(() => render({ template: '<CalendarNext />' })).toThrow(
      '<CalendarNext /> is missing a parent <Calendar /> component.'
    )
  })
})

describe('Slot props', () => {
  it('exposes heading, equal to the month label, and visibleMonth', async () => {
    renderCalendar('default-value="2026-11-10"')
    await nextTick()

    expect(document.getElementById('heading')).toHaveTextContent('November 2026')
    expect(document.getElementById('visible-month')).toHaveTextContent('2026-11')

    await click(getNext())
    expect(document.getElementById('heading')).toHaveTextContent('December 2026')
    expect(document.getElementById('visible-month')).toHaveTextContent('2026-12')
  })
})

describe('Live region', () => {
  it('starts empty', async () => {
    renderCalendar('default-value="2026-11-10"')
    await nextTick()
    assertCalendarLiveRegion('')
  })

  it.each([
    ['ArrowLeft', '2026-11-01', Keys.ArrowLeft, '2026-10', 'Saturday, October 31, 2026'],
    ['ArrowDown', '2026-11-30', Keys.ArrowDown, '2026-12', 'Monday, December 7, 2026'],
    ['PageUp', '2026-11-10', Keys.PageUp, '2026-10', 'Saturday, October 10, 2026'],
    ['PageDown', '2026-11-10', Keys.PageDown, '2026-12', 'Thursday, December 10, 2026'],
  ] as const)(
    '%s out of the visible month shifts the view and emits, but announces nothing',
    async (_name, start, key, month, focused) => {
      let changes = renderWithChanges(`default-value="${start}"`)
      await nextTick()
      await focus(getCalendarCell(label(start)))

      await press(key)
      await nextTick()

      assertCalendarTabStop(focused, { active: true })
      expect(changes).toEqual([month])
      assertCalendarLiveRegion('')
    }
  )

  it('emits nothing for a keyboard move inside the visible month', async () => {
    let changes = renderWithChanges('default-value="2026-11-10"')
    await nextTick()
    await focus(getCalendarCell('Tuesday, November 10, 2026'))

    await press(Keys.ArrowRight)
    await press(Keys.ArrowDown)

    expect(changes).toEqual([])
    assertCalendarLiveRegion('')
  })

  it('announces a repeated heading again, and nothing for the keyboard shift between', async () => {
    renderCalendar('default-value="2026-11-10"')
    await nextTick()
    let announcements = recordCalendarAnnouncements()

    await click(getPrev())
    await focus(getCalendarCell('Saturday, October 10, 2026'))
    await press(Keys.PageDown)
    await click(getPrev())

    expect(announcements).toEqual(['October 2026', 'October 2026'])
    assertCalendarLiveRegion('October 2026')
  })

  it('keeps the last Prev/Next announcement unchanged after a keyboard shift', async () => {
    renderCalendar('default-value="2026-11-10"')
    await nextTick()
    await click(getNext())
    await focus(getCalendarCell('Thursday, December 10, 2026'))

    await press(Keys.PageDown)
    await nextTick()

    assertCalendarGrid({ name: 'January 2027' })
    assertCalendarLiveRegion('December 2026')
  })
})

function label(date: string) {
  return new Intl.DateTimeFormat('en-US', { dateStyle: 'full', timeZone: 'UTC' }).format(
    new Date(`${date}T00:00:00Z`)
  )
}
