import { nextTick, ref } from 'vue'
import {
  assertCalendarCell,
  assertCalendarGrid,
  assertCalendarSelection,
  getCalendarCell,
  getCalendarCells,
  getCalendarGrids,
} from '../../test-utils/accessibility-assertions'
import { html } from '../../test-utils/html'
import { click } from '../../test-utils/interactions'
import { createRenderTemplate } from '../../test-utils/vue-testing-library'
import { Calendar, CalendarCell, CalendarGrid } from './calendar'

const render = createRenderTemplate({ Calendar, CalendarGrid, CalendarCell })

// en-US with weeks starting on Monday (the `fw` extension), so the grids below keep a leading
// outside-month row. Locales and week starts are tested in calendar-locale.test.ts.
beforeAll(() => void (document.documentElement.lang = 'en-US-u-fw-mon'))
afterAll(() => void (document.documentElement.lang = ''))

// Today is read on mount, so the clock is only stopped while mounting: the interaction helpers wait
// on real animation frames.
function renderTemplate(...args: Parameters<typeof render>) {
  // Jest 26 takes 'modern' (needed for `setSystemTime`); the installed `@types/jest` is newer.
  ;(jest.useFakeTimers as unknown as (implementation: 'modern') => void)('modern')
  jest.setSystemTime(new Date('2026-11-15T12:00:00-05:00'))
  try {
    return render(...args)
  } finally {
    jest.useRealTimers()
  }
}

// The reference usage from the spec, with one month and no Prev/Next yet.
const REFERENCE = html`
  <Calendar v-model="value" v-slot="{ months }">
    <CalendarGrid v-for="month in months" :key="month.key" :month="month">
      <thead>
        <tr>
          <th v-for="wd in month.weekdays" :key="wd.long" scope="col" :abbr="wd.long">
            {{ wd.short }}
          </th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="(week, i) in month.weeks" :key="i">
          <CalendarCell v-for="day in week" :key="day.date" :date="day.date" v-slot="{ number }">
            {{ number }}
          </CalendarCell>
        </tr>
      </tbody>
    </CalendarGrid>
  </Calendar>
`

function renderReference(initial: unknown = null) {
  let value = ref(initial)
  let changes: unknown[] = []
  renderTemplate({
    template: REFERENCE,
    setup: () => ({ value }),
    watch: { value: (next: unknown) => changes.push(next) },
  })
  return { value, changes }
}

describe('Rendering', () => {
  it('renders the reference usage as one accessible month grid', async () => {
    renderReference()
    await nextTick()

    let grids = getCalendarGrids()
    expect(grids).toHaveLength(1)
    assertCalendarGrid({ name: 'November 2026' })
    expect(grids[0].tagName).toBe('TABLE')

    let cells = getCalendarCells()
    expect(cells).toHaveLength(42)
    expect(cells.map((cell) => cell.textContent!.trim())).toEqual(
      // prettier-ignore
      [
        '26', '27', '28', '29', '30', '31', '1',
        '2', '3', '4', '5', '6', '7', '8',
        '9', '10', '11', '12', '13', '14', '15',
        '16', '17', '18', '19', '20', '21', '22',
        '23', '24', '25', '26', '27', '28', '29',
        '30', '1', '2', '3', '4', '5', '6',
      ]
    )
    for (let cell of cells) expect(cell.tagName).toBe('TD')

    assertCalendarCell(
      { selected: false, today: true },
      getCalendarCell('Sunday, November 15, 2026')
    )
    assertCalendarCell(
      { selected: false, today: false },
      getCalendarCell('Monday, November 16, 2026')
    )
  })
})

describe('Initial month', () => {
  it('shows the month holding the value', async () => {
    renderReference('2027-02-10')
    await nextTick()
    assertCalendarGrid({ name: 'February 2027' })
  })

  it("shows today's month without a value", async () => {
    renderReference(null)
    await nextTick()
    assertCalendarGrid({ name: 'November 2026' })
  })
})

describe('Grid and cell names', () => {
  it("lets a consumer's aria-label or aria-labelledby name the grid", async () => {
    renderTemplate({
      template: html`
        <Calendar v-slot="{ months }">
          <span id="heading">Pick a day</span>
          <CalendarGrid :month="months[0]" aria-label="Custom" />
          <CalendarGrid :month="months[0]" aria-labelledby="heading" />
        </Calendar>
      `,
    })
    await nextTick()

    let [labelled, labelledby] = getCalendarGrids()
    assertCalendarGrid({ name: 'Custom' }, labelled)
    expect(labelledby).not.toHaveAttribute('aria-label')
    assertCalendarGrid({ name: 'Pick a day' }, labelledby)
  })

  it("lets a consumer's aria-label name the cell", async () => {
    renderTemplate({
      template: html`
        <Calendar v-slot="{ months }">
          <CalendarGrid :month="months[0]">
            <tr>
              <CalendarCell date="2026-11-03" aria-label="Election day" />
            </tr>
          </CalendarGrid>
        </Calendar>
      `,
    })
    await nextTick()

    expect(getCalendarCells()[0]).toHaveAttribute('aria-label', 'Election day')
  })
})

// The root with bare grid markup, for tests that bind the root's props and events themselves.
function rootWithCells(rootAttributes: string) {
  return `
    <Calendar ${rootAttributes} v-slot="{ months }">
      <CalendarGrid :month="months[0]">
        <tr v-for="week in months[0].weeks">
          <CalendarCell v-for="day in week" :date="day.date" />
        </tr>
      </CalendarGrid>
    </Calendar>
  `
}

describe('Single selection', () => {
  it('selects a clicked date when uncontrolled', async () => {
    let changes: unknown[] = []
    renderTemplate({
      template: rootWithCells(
        'default-value="2026-11-02" @update:modelValue="changes.push($event)"'
      ),
      setup: () => ({ changes }),
    })
    await nextTick()
    assertCalendarSelection(['Monday, November 2, 2026'])

    await click(getCalendarCell('Tuesday, November 10, 2026'))
    await nextTick()

    expect(changes).toEqual(['2026-11-10'])
    assertCalendarSelection(['Tuesday, November 10, 2026'])
  })

  it('emits a clicked date when controlled and shows the value it is given', async () => {
    let { value, changes } = renderReference('2026-11-02')
    await nextTick()
    assertCalendarCell({ selected: true }, getCalendarCell('Monday, November 2, 2026'))

    await click(getCalendarCell('Tuesday, November 10, 2026'))
    await nextTick()

    expect(changes).toEqual(['2026-11-10'])
    expect(value.value).toBe('2026-11-10')
    assertCalendarSelection(['Tuesday, November 10, 2026'])
  })

  it('keeps showing the value when a controlled parent ignores the emit', async () => {
    let changes: unknown[] = []
    renderTemplate({
      template: rootWithCells('model-value="2026-11-02" @update:modelValue="changes.push($event)"'),
      setup: () => ({ changes }),
    })
    await nextTick()

    await click(getCalendarCell('Tuesday, November 10, 2026'))
    await nextTick()

    expect(changes).toEqual(['2026-11-10'])
    assertCalendarSelection(['Monday, November 2, 2026'])
  })

  it('emits nothing when the selected date is picked again', async () => {
    let { changes } = renderReference('2026-11-02')
    await nextTick()

    await click(getCalendarCell('Monday, November 2, 2026'))
    await nextTick()

    expect(changes).toEqual([])
    assertCalendarSelection(['Monday, November 2, 2026'])
  })

  it('ignores a click on an outside-month date', async () => {
    let { changes } = renderReference(null)
    await nextTick()

    await click(getCalendarCell('Monday, October 26, 2026'))
    await click(getCalendarCell('Tuesday, December 1, 2026'))
    await nextTick()

    expect(changes).toEqual([])
    assertCalendarSelection([])
  })

  it('never marks an outside-month date aria-selected', async () => {
    renderTemplate({
      template: html`
        <Calendar model-value="2026-12-01" v-slot="{ months }">
          <CalendarGrid :month="{ ...months[0], key: '2026-11', label: 'November 2026' }">
            <tr>
              <CalendarCell date="2026-12-01" v-slot="{ selected, outsideMonth }">
                {{ selected }} {{ outsideMonth }}
              </CalendarCell>
            </tr>
          </CalendarGrid>
        </Calendar>
      `,
    })
    await nextTick()

    let [cell] = getCalendarCells()
    expect(cell).toHaveTextContent('true true')
    expect(cell).not.toHaveAttribute('aria-selected')
  })
})

describe('Slot props and state', () => {
  it('exposes the root slot props', async () => {
    let seen: any = null
    renderTemplate({
      template: html`<Calendar default-value="2026-11-02" v-slot="slot">{{ see(slot) }}</Calendar>`,
      setup: () => ({ see: (slot: any) => void (seen = slot) }),
    })
    await nextTick()

    expect(seen.focusedDate).toBe('2026-11-02')
    expect(seen.months).toHaveLength(1)
    let [month] = seen.months
    expect(month.key).toBe('2026-11')
    expect(month.weeks).toHaveLength(6)
    expect(month.weeks[0][0]).toEqual({
      date: '2026-10-26',
      label: 'Monday, October 26, 2026',
      number: '26',
      weekend: false,
      selected: false,
      today: false,
      focused: false,
      disabled: false,
      outOfRange: false,
      outsideMonth: true,
      rangeStart: false,
      rangeEnd: false,
      inRange: false,
    })
    expect(month.weeks[1][0]).toMatchObject({ date: '2026-11-02', selected: true, focused: true })
  })

  it('exposes the cell state as tokens', async () => {
    renderReference('2026-11-02')
    await nextTick()

    let state = (label: string) => getCalendarCell(label)!.getAttribute('data-headlessui-state')
    expect(state('Monday, November 2, 2026')).toBe('selected focused')
    expect(state('Sunday, November 15, 2026')).toBe('weekend today')
    expect(state('Saturday, October 31, 2026')).toBe('weekend outside-month')
    expect(state('Monday, October 26, 2026')).toBe('outside-month')
    expect(state('Tuesday, November 3, 2026')).toBe('')
  })
})

describe('Invalid values', () => {
  // A `{ start, end }` range is a mode mismatch, tested with range selection.
  it.each([['2026-13-01'], ['2026-2-3'], [42], [{ day: '2026-11-01' }]])(
    'warns about the modelValue %j and treats it as empty',
    async (invalid) => {
      let warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
      try {
        let { changes } = renderReference(invalid)
        await nextTick()

        expect(warn).toHaveBeenCalledTimes(1)
        expect(warn).toHaveBeenCalledWith(
          `<Calendar /> received an invalid value: ${JSON.stringify(invalid)}. ` +
            'Expected a YYYY-MM-DD date or null. It is treated as empty.'
        )
        assertCalendarGrid({ name: 'November 2026' })
        assertCalendarSelection([])

        await click(getCalendarCell('Tuesday, November 10, 2026'))
        expect(changes).toEqual(['2026-11-10'])
      } finally {
        warn.mockRestore()
      }
    }
  )

  it('warns nothing when __DEV__ is false', async () => {
    let warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
    let global = globalThis as unknown as { __DEV__: boolean }
    global.__DEV__ = false
    try {
      renderReference('2026-13-01')
      await nextTick()

      expect(warn).not.toHaveBeenCalled()
      assertCalendarSelection([])
    } finally {
      global.__DEV__ = true
      warn.mockRestore()
    }
  })
})
