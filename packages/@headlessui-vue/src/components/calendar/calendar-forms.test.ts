import { ref } from 'vue'
import { getCalendarCell } from '../../test-utils/accessibility-assertions'
import { click } from '../../test-utils/interactions'
import { createRenderTemplate } from '../../test-utils/vue-testing-library'
import { Calendar, CalendarCell, CalendarGrid } from './calendar'

const render = createRenderTemplate({ Calendar, CalendarGrid, CalendarCell })

// en-US with weeks starting on Monday, as in the other Calendar tests.
beforeAll(() => void (document.documentElement.lang = 'en-US-u-fw-mon'))
afterAll(() => void (document.documentElement.lang = ''))

const GRIDS = `
  <CalendarGrid v-for="month in months" :key="month.key" :month="month">
    <tr v-for="(week, i) in month.weeks" :key="i">
      <CalendarCell v-for="day in week" :key="day.date" :date="day.date" />
    </tr>
  </CalendarGrid>
`

// Today is read on mount, so the clock is only stopped while mounting: the interaction helpers wait
// on real animation frames. Returns the entries of every submission, as in the Listbox form tests.
function renderForm(template: string, value: unknown) {
  let submits = jest.fn()
  // Jest 26 takes 'modern' (needed for `setSystemTime`); the installed `@types/jest` is newer.
  ;(jest.useFakeTimers as unknown as (implementation: 'modern') => void)('modern')
  jest.setSystemTime(new Date('2026-11-15T12:00:00-05:00'))
  try {
    render({
      template,
      setup: () => ({
        value: ref(value),
        handleSubmit(event: SubmitEvent) {
          event.preventDefault()
          submits([...new FormData(event.currentTarget as HTMLFormElement).entries()])
        },
      }),
    })
  } finally {
    jest.useRealTimers()
  }
  return submits
}

function submitButton() {
  return document.getElementById('submit')!
}

describe('forms', () => {
  it('submits the date in single mode', async () => {
    let submits = renderForm(
      `
        <form @submit="handleSubmit">
          <Calendar v-model="value" name="day" v-slot="{ months }">${GRIDS}</Calendar>
          <button id="submit">Submit</button>
        </form>
      `,
      '2026-11-10'
    )

    await click(submitButton())
    expect(submits).toHaveBeenLastCalledWith([['day', '2026-11-10']])

    await click(getCalendarCell('Friday, November 20, 2026'))
    await click(submitButton())
    expect(submits).toHaveBeenLastCalledWith([['day', '2026-11-20']])
  })

  it('submits nothing without a value', async () => {
    let submits = renderForm(
      `
        <form @submit="handleSubmit">
          <Calendar v-model="value" name="day" v-slot="{ months }">${GRIDS}</Calendar>
          <button id="submit">Submit</button>
        </form>
      `,
      null
    )

    await click(submitButton())
    expect(submits).toHaveBeenLastCalledWith([])
  })

  it('submits the start and end in range mode', async () => {
    let submits = renderForm(
      `
        <form @submit="handleSubmit">
          <Calendar v-model="value" range name="stay" v-slot="{ months }">${GRIDS}</Calendar>
          <button id="submit">Submit</button>
        </form>
      `,
      { start: '2026-11-03', end: '2026-11-07' }
    )

    await click(submitButton())
    expect(submits).toHaveBeenLastCalledWith([
      ['stay[start]', '2026-11-03'],
      ['stay[end]', '2026-11-07'],
    ])

    await click(getCalendarCell('Tuesday, November 10, 2026'))
    await click(getCalendarCell('Friday, November 20, 2026'))
    await click(submitButton())
    expect(submits).toHaveBeenLastCalledWith([
      ['stay[start]', '2026-11-10'],
      ['stay[end]', '2026-11-20'],
    ])
  })

  it('submits the committed range while a range is pending', async () => {
    let submits = renderForm(
      `
        <form @submit="handleSubmit">
          <Calendar v-model="value" range name="stay" v-slot="{ months, pending }">
            <span id="pending">{{ pending }}</span>
            ${GRIDS}
          </Calendar>
        </form>
      `,
      { start: '2026-11-03', end: '2026-11-07' }
    )

    await click(getCalendarCell('Tuesday, November 10, 2026'))
    expect(document.getElementById('pending')!.textContent).toBe('true')

    // Submitting through the form directly, since clicking a button would end the pending range.
    document.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }))
    expect(submits).toHaveBeenLastCalledWith([
      ['stay[start]', '2026-11-03'],
      ['stay[end]', '2026-11-07'],
    ])
  })

  it('submits nothing while the first range is pending', async () => {
    let submits = renderForm(
      `
        <form @submit="handleSubmit">
          <Calendar v-model="value" range name="stay" v-slot="{ months }">${GRIDS}</Calendar>
        </form>
      `,
      null
    )

    await click(getCalendarCell('Tuesday, November 10, 2026'))
    document.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }))
    expect(submits).toHaveBeenLastCalledWith([])
  })

  it('submits out-of-range and disabled values as they are', async () => {
    let submits = renderForm(
      `
        <form @submit="handleSubmit">
          <Calendar
            v-model="value"
            name="day"
            min="2026-11-05"
            :is-date-disabled="() => true"
            v-slot="{ months }"
          >${GRIDS}</Calendar>
          <button id="submit">Submit</button>
        </form>
      `,
      '2026-11-01'
    )

    await click(submitButton())
    expect(submits).toHaveBeenLastCalledWith([['day', '2026-11-01']])
  })

  it('forwards `form` to the hidden inputs', async () => {
    let submits = renderForm(
      `
        <div>
          <Calendar v-model="value" form="my-form" name="day" v-slot="{ months }">${GRIDS}</Calendar>
          <form id="my-form" @submit="handleSubmit">
            <button id="submit">Submit</button>
          </form>
        </div>
      `,
      '2026-11-10'
    )

    await click(submitButton())
    expect(submits).toHaveBeenLastCalledWith([['day', '2026-11-10']])
  })
})
