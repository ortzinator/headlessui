import { nextTick, ref } from 'vue'
import {
  assertCalendarLiveRegion,
  assertCalendarSelection,
  assertCalendarTabStop,
  getCalendarCell,
  getCalendarGrids,
  recordCalendarAnnouncements,
} from '../../test-utils/accessibility-assertions'
import {
  Keys,
  blur,
  click,
  focus,
  mouseEnter,
  mouseLeave,
  press,
} from '../../test-utils/interactions'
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
  // Range mode, unless the test binds `:range` itself.
  let mode = rootAttributes.includes(':range=') ? '' : 'range'
  // Jest 26 takes 'modern' (needed for `setSystemTime`); the installed `@types/jest` is newer.
  ;(jest.useFakeTimers as unknown as (implementation: 'modern') => void)('modern')
  jest.setSystemTime(new Date(NOW))
  try {
    return render({
      template: `
        <div>
          <button id="outside">Outside</button>
          <span id="plain-outside">Plain</span>
          <Calendar ${mode} ${rootAttributes} v-slot="{ months, anchor }" id="calendar">
            <span id="anchor">{{ anchor }}</span>
            <CalendarPrev id="prev">Previous month</CalendarPrev>
            <CalendarNext id="next">Next month</CalendarNext>
            <CalendarGrid v-for="month in months" :key="month.key" :month="month">
              <tr v-for="(week, i) in month.weeks" :key="i">
                <CalendarCell v-for="day in week" :key="day.date" :date="day.date" />
              </tr>
            </CalendarGrid>
          </Calendar>
        </div>
      `,
      setup,
    })
  } finally {
    jest.useRealTimers()
  }
}

function label(date: string) {
  return new Intl.DateTimeFormat('en-US', { dateStyle: 'full', timeZone: 'UTC' }).format(
    new Date(`${date}T00:00:00Z`)
  )
}

/** The cell for `date` in the grid of its own month. */
function cell(date: string) {
  let month = new Intl.DateTimeFormat('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${date}T00:00:00Z`))
  let grid = getCalendarGrids().find((grid) => grid.getAttribute('aria-label') === month) ?? null
  return getCalendarCell(label(date), grid)!
}

/** The labels of every date from `start` to `end`, inclusive. */
function labels(start: string, end: string) {
  let result: string[] = []
  for (
    let day = new Date(`${start}T00:00:00Z`);
    day <= new Date(`${end}T00:00:00Z`);
    day.setUTCDate(day.getUTCDate() + 1)
  ) {
    result.push(label(day.toISOString().slice(0, 10)))
  }
  return result
}

const rootState = () => document.getElementById('calendar')!.getAttribute('data-headlessui-state')
const anchor = () => document.getElementById('anchor')!.textContent

describe('range', () => {
  describe('picking', () => {
    it('emits the range only when the second pick commits it', async () => {
      let changes: unknown[] = []
      renderCalendar('@update:modelValue="changes.push($event)"', () => ({ changes }))
      await nextTick()

      await click(cell('2026-11-03'))
      expect(changes).toEqual([])

      await click(cell('2026-11-07'))
      expect(changes).toEqual([{ start: '2026-11-03', end: '2026-11-07' }])
      assertCalendarSelection(labels('2026-11-03', '2026-11-07'))
    })

    it('swaps the dates when the second pick comes first', async () => {
      let changes: unknown[] = []
      renderCalendar('@update:modelValue="changes.push($event)"', () => ({ changes }))
      await nextTick()

      await click(cell('2026-11-07'))
      await click(cell('2026-11-03'))

      expect(changes).toEqual([{ start: '2026-11-03', end: '2026-11-07' }])
    })

    it('commits a one-day range when the anchor is picked again', async () => {
      let changes: unknown[] = []
      renderCalendar('@update:modelValue="changes.push($event)"', () => ({ changes }))
      await nextTick()

      await click(cell('2026-11-03'))
      await click(cell('2026-11-03'))

      expect(changes).toEqual([{ start: '2026-11-03', end: '2026-11-03' }])
      assertCalendarSelection([label('2026-11-03')])
    })

    it('exposes the anchor and the pending token while a range is pending', async () => {
      renderCalendar()
      await nextTick()

      expect(anchor()).toBe('')
      expect(rootState()).toBe('')

      await click(cell('2026-11-03'))
      expect(anchor()).toBe('2026-11-03')
      expect(rootState()).toBe('pending')

      await click(cell('2026-11-07'))
      expect(anchor()).toBe('')
      expect(rootState()).toBe('')
    })

    it('picks with Enter and Space', async () => {
      let changes: unknown[] = []
      renderCalendar('@update:modelValue="changes.push($event)"', () => ({ changes }))
      await nextTick()

      await click(cell('2026-11-03'))
      await press(Keys.ArrowRight)
      await press(Keys.Enter)
      await press(Keys.ArrowRight)
      await press(Keys.Space)
      await press(Keys.ArrowRight)
      await press(Keys.Enter)

      expect(changes).toEqual([
        { start: '2026-11-03', end: '2026-11-04' },
        { start: '2026-11-05', end: '2026-11-06' },
      ])
    })

    it('announces the committed range', async () => {
      renderCalendar()
      await nextTick()

      await click(cell('2026-11-07'))
      assertCalendarLiveRegion('')

      await click(cell('2026-11-03'))
      assertCalendarLiveRegion('Nov 3 – 7, 2026')
    })

    it('announces a commit of the same range again', async () => {
      renderCalendar()
      await nextTick()
      let announcements = recordCalendarAnnouncements()

      await click(cell('2026-11-03'))
      await click(cell('2026-11-07'))
      await click(cell('2026-11-03'))
      await click(cell('2026-11-07'))

      expect(announcements).toEqual(['Nov 3 – 7, 2026', 'Nov 3 – 7, 2026'])
    })

    it('keeps the committed value until a new range commits', async () => {
      let value = ref<unknown>({ start: '2026-11-03', end: '2026-11-07' })
      let changes: unknown[] = []
      renderCalendar('v-model="value" @update:modelValue="changes.push($event)"', () => ({
        value,
        changes,
      }))
      await nextTick()

      // Inside the committed range: a new Pending range, not a clear.
      await click(cell('2026-11-05'))
      expect(anchor()).toBe('2026-11-05')
      expect(value.value).toEqual({ start: '2026-11-03', end: '2026-11-07' })
      expect(changes).toEqual([])

      await click(cell('2026-11-20'))
      expect(changes).toEqual([{ start: '2026-11-05', end: '2026-11-20' }])
      assertCalendarSelection(labels('2026-11-05', '2026-11-20'))
    })

    it('rejects Disabled dates as either end, but spans them', async () => {
      let changes: unknown[] = []
      let isDateDisabled = (date: string) => date === '2026-11-05' || date === '2026-11-10'
      renderCalendar(
        ':is-date-disabled="isDateDisabled" @update:modelValue="changes.push($event)"',
        () => ({ changes, isDateDisabled })
      )
      await nextTick()

      await click(cell('2026-11-05'))
      expect(anchor()).toBe('')

      await click(cell('2026-11-03'))
      await click(cell('2026-11-10'))
      expect(changes).toEqual([])
      expect(anchor()).toBe('2026-11-03')

      await click(cell('2026-11-07'))
      expect(changes).toEqual([{ start: '2026-11-03', end: '2026-11-07' }])
    })
  })

  describe('preview', () => {
    it('runs from the anchor to the focused cell', async () => {
      let changes: unknown[] = []
      renderCalendar('@update:modelValue="changes.push($event)"', () => ({ changes }))
      await nextTick()

      await click(cell('2026-11-10'))
      await press(Keys.ArrowRight)
      await press(Keys.ArrowRight)
      assertCalendarSelection(labels('2026-11-10', '2026-11-12'))

      // Before the anchor, the preview runs the other way.
      await press(Keys.ArrowUp)
      assertCalendarSelection(labels('2026-11-05', '2026-11-10'))
      expect(changes).toEqual([])
    })

    it('runs to the hovered cell while the pointer is over a grid', async () => {
      renderCalendar()
      await nextTick()

      await click(cell('2026-11-10'))
      await press(Keys.ArrowRight)

      await mouseEnter(cell('2026-11-14'))
      assertCalendarSelection(labels('2026-11-10', '2026-11-14'))

      // Keys don't take the preview back while the pointer stays over the grid.
      await press(Keys.ArrowRight)
      assertCalendarSelection(labels('2026-11-10', '2026-11-14'))

      await mouseLeave(getCalendarGrids()[0])
      assertCalendarSelection(labels('2026-11-10', '2026-11-12'))
    })

    it('follows the pointer from one grid to the next', async () => {
      renderCalendar(':months="2"')
      await nextTick()

      await click(cell('2026-11-28'))
      await mouseLeave(getCalendarGrids()[0])
      await mouseEnter(cell('2026-12-02'))

      assertCalendarSelection(labels('2026-11-28', '2026-11-30'), getCalendarGrids()[0])
      assertCalendarSelection(labels('2026-12-01', '2026-12-02'), getCalendarGrids()[1])
    })

    it('describes the displayed range with flags and tokens', async () => {
      renderCalendar()
      await nextTick()

      await click(cell('2026-11-10'))
      await press(Keys.ArrowRight)

      let state = (date: string) => cell(date).getAttribute('data-headlessui-state')
      expect(state('2026-11-10')).toBe('selected range-start in-range')
      expect(state('2026-11-11')).toBe('selected focused range-end in-range')
      expect(state('2026-11-09')).toBe('')
    })

    it('gives Outside-month dates the range flags but never aria-selected', async () => {
      renderCalendar()
      await nextTick()

      // November 2026's grid ends on Sunday, December 6.
      await click(cell('2026-11-28'))
      await mouseEnter(getCalendarCell(label('2026-12-03'))!)

      let trailing = getCalendarCell(label('2026-12-03'))!
      expect(trailing.getAttribute('data-headlessui-state')).toBe(
        'selected outside-month range-end in-range'
      )
      expect(trailing).not.toHaveAttribute('aria-selected')
      assertCalendarSelection(labels('2026-11-28', '2026-11-30'))
    })
  })

  describe('cancelling', () => {
    // Starts a Pending range from Nov 10 over a committed Nov 3 – 7 range, previewing to Nov 12.
    async function renderPending(rootAttributes = '', setup: () => object = () => ({})) {
      let changes: unknown[] = []
      let value = ref<unknown>({ start: '2026-11-03', end: '2026-11-07' })
      renderCalendar(
        `v-model="value" @update:modelValue="changes.push($event)" ${rootAttributes}`,
        () => ({
          value,
          changes,
          ...setup(),
        })
      )
      await nextTick()

      await click(cell('2026-11-10'))
      await press(Keys.ArrowRight)
      await press(Keys.ArrowRight)
      assertCalendarSelection(labels('2026-11-10', '2026-11-12'))
      expect(rootState()).toBe('pending')

      return { changes, value }
    }

    function assertCancelled() {
      expect(anchor()).toBe('')
      expect(rootState()).toBe('')
      assertCalendarSelection(labels('2026-11-03', '2026-11-07'))
    }

    it('cancels on Escape', async () => {
      let { changes } = await renderPending()

      await press(Keys.Escape)

      assertCancelled()
      expect(changes).toEqual([])
      assertCalendarTabStop(label('2026-11-12'), { active: true })
    })

    it('does nothing on Escape without a Pending range', async () => {
      renderCalendar()
      await nextTick()
      await click(cell('2026-11-10'))
      await click(cell('2026-11-12'))

      let event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
      cell('2026-11-12').dispatchEvent(event)
      await nextTick()

      expect(event.defaultPrevented).toBe(false)
      assertCalendarSelection(labels('2026-11-10', '2026-11-12'))
    })

    it('cancels when focus leaves the Calendar, without committing', async () => {
      let { changes } = await renderPending()

      await focus(document.getElementById('outside'))

      assertCancelled()
      expect(changes).toEqual([])
    })

    it('cancels when the focused cell is blurred', async () => {
      let { changes } = await renderPending()

      await blur(document.activeElement)

      assertCancelled()
      expect(changes).toEqual([])
    })

    it('keeps the Pending range while focus moves inside the Calendar', async () => {
      await renderPending()

      await click(document.getElementById('next'))

      expect(rootState()).toBe('pending')
      expect(anchor()).toBe('2026-11-10')
    })

    it('cancels on a click outside the Calendar', async () => {
      let { changes } = await renderPending()

      await click(document.getElementById('plain-outside'))

      assertCancelled()
      expect(changes).toEqual([])
    })

    it('cancels on an external v-model change', async () => {
      let { value } = await renderPending()

      value.value = { start: '2026-11-20', end: '2026-11-22' }
      await nextTick()

      expect(anchor()).toBe('')
      expect(rootState()).toBe('')
      assertCalendarSelection(labels('2026-11-20', '2026-11-22'))
    })

    it('cancels on a runtime change of range', async () => {
      let isRange = ref(true)
      await renderPending(':range="isRange"', () => ({ isRange }))

      let warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
      try {
        isRange.value = false
        await nextTick()
        expect(anchor()).toBe('')
        expect(rootState()).toBe('')

        isRange.value = true
        await nextTick()
        assertCancelled()
      } finally {
        warn.mockRestore()
      }
    })
  })

  describe('invalid values', () => {
    it.each([
      [
        'a date',
        '2026-11-03',
        '<Calendar range /> received a date: "2026-11-03", but range is set. ' +
          'Expected a { start, end } range or null. It is treated as empty.',
      ],
      [
        'a range whose start is after its end',
        { start: '2026-11-07', end: '2026-11-03' },
        '<Calendar range /> received a range whose start (2026-11-07) is after its end ' +
          '(2026-11-03). It is treated as empty.',
      ],
      [
        'a range with an invalid end',
        { start: '2026-11-03', end: '2026-11-31' },
        '<Calendar range /> received an invalid value: {"start":"2026-11-03","end":"2026-11-31"}. ' +
          'Expected a { start, end } range of YYYY-MM-DD dates or null. It is treated as empty.',
      ],
    ])('warns about %s and treats it as empty', async (_, invalid, message) => {
      let warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
      try {
        let changes: unknown[] = []
        renderCalendar(':model-value="invalid" @update:modelValue="changes.push($event)"', () => ({
          invalid,
          changes,
        }))
        await nextTick()

        expect(warn).toHaveBeenCalledTimes(1)
        expect(warn).toHaveBeenCalledWith(message)
        assertCalendarSelection([])

        await click(cell('2026-11-10'))
        await click(cell('2026-11-12'))
        expect(changes).toEqual([{ start: '2026-11-10', end: '2026-11-12' }])
      } finally {
        warn.mockRestore()
      }
    })

    it('warns about a range without range set and treats it as empty', async () => {
      let warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
      try {
        renderCalendar(':range="false" :model-value="invalid"', () => ({
          invalid: { start: '2026-11-03', end: '2026-11-07' },
        }))
        await nextTick()

        expect(warn).toHaveBeenCalledTimes(1)
        expect(warn).toHaveBeenCalledWith(
          '<Calendar /> received a range: {"start":"2026-11-03","end":"2026-11-07"}, but range ' +
            'is not set. Expected a YYYY-MM-DD date or null. It is treated as empty.'
        )
        assertCalendarSelection([])
      } finally {
        warn.mockRestore()
      }
    })
  })

  describe('focus', () => {
    it('keeps the Pending range across a keyboard month change', async () => {
      renderCalendar()
      await nextTick()

      await click(cell('2026-11-10'))
      await press(Keys.PageDown)

      expect(rootState()).toBe('pending')
      assertCalendarTabStop(label('2026-12-10'), { active: true })
      assertCalendarSelection(labels('2026-12-01', '2026-12-10'))
    })

    it('starts the tab stop on the range start', async () => {
      renderCalendar(':default-value="initial"', () => ({
        initial: { start: '2026-12-03', end: '2026-12-09' },
      }))
      await nextTick()

      assertCalendarTabStop(label('2026-12-03'))
      assertCalendarSelection(labels('2026-12-03', '2026-12-09'))
    })

    it('moves the tab stop to the start of an external range', async () => {
      let value = ref<unknown>(null)
      renderCalendar('v-model="value"', () => ({ value }))
      await nextTick()

      value.value = { start: '2027-01-04', end: '2027-01-06' }
      await nextTick()

      assertCalendarTabStop(label('2027-01-04'))
    })

    it('treats a later outside change to a commit the parent ignored as an outside change', async () => {
      let value = ref<unknown>(null)
      renderCalendar(':model-value="value"', () => ({ value }))
      await nextTick()

      // The parent ignores this commit.
      await click(cell('2026-11-03'))
      await click(cell('2026-11-07'))
      await click(cell('2026-11-20'))
      expect(anchor()).toBe('2026-11-20')

      value.value = { start: '2026-11-03', end: '2026-11-07' }
      await nextTick()

      expect(anchor()).toBe('')
      assertCalendarTabStop(label('2026-11-03'))
      assertCalendarSelection(labels('2026-11-03', '2026-11-07'))
    })

    it('keeps the tab stop on the committing cell', async () => {
      let value = ref<unknown>(null)
      renderCalendar('v-model="value"', () => ({ value }))
      await nextTick()

      await click(cell('2026-11-03'))
      await click(cell('2026-11-07'))

      assertCalendarTabStop(label('2026-11-07'), { active: true })
    })
  })

  it('marks every grid aria-multiselectable', async () => {
    renderCalendar(':months="2"')
    await nextTick()

    for (let grid of getCalendarGrids()) {
      expect(grid).toHaveAttribute('aria-multiselectable', 'true')
    }
  })
})
