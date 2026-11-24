import { defineComponent } from 'vue'
import { html } from '../../test-utils/html'
import { renderSSR } from '../../test-utils/ssr'
import { env } from '../../utils/env'
import { Calendar, CalendarCell, CalendarGrid } from './calendar'

let Example = defineComponent({
  components: { Calendar, CalendarGrid, CalendarCell },
  props: { locale: { type: String, default: undefined } },
  template: html`
    <Calendar default-value="2026-11-15" :locale="locale" v-slot="{ months }">
      <CalendarGrid v-for="month in months" :key="month.key" :month="month">
        <thead>
          <tr>
            <th v-for="wd in month.weekdays" :key="wd.long" :abbr="wd.long">{{ wd.short }}</th>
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
  `,
})

let warn: jest.SpyInstance
let error: jest.SpyInstance

beforeEach(() => {
  warn = jest.spyOn(console, 'warn')
  error = jest.spyOn(console, 'error')
})

afterEach(() => {
  document.documentElement.lang = ''
  document.body.innerHTML = ''
  env.reset()
  jest.restoreAllMocks()
})

describe('SSR', () => {
  it('hydrates an explicit locale without a mismatch', async () => {
    // A page language the server can't see must not change what the client renders.
    document.documentElement.lang = 'en-GB'

    let { contents: server, hydrate } = await renderSSR(Example, { locale: 'ar-EG' })
    env.set('client')
    let { contents: client } = await hydrate()

    expect(server).toContain('aria-label="نوفمبر ٢٠٢٦"')
    expect(client).toContain('aria-label="نوفمبر ٢٠٢٦"')
    expect(warn).not.toHaveBeenCalled()
    expect(error).not.toHaveBeenCalled()
  })

  // Why SSR apps must pass `locale`: the server can't see the page language, the client can.
  it('mismatches when the client resolves a different locale than the server', async () => {
    warn.mockImplementation(() => {})
    error.mockImplementation(() => {})
    document.documentElement.lang = 'en-GB'

    let { hydrate } = await renderSSR(Example)
    env.set('client')
    await hydrate()

    let logged = [...warn.mock.calls, ...error.mock.calls].map((args) => String(args[0]))
    expect(logged.some((message) => /hydration/i.test(message))).toBe(true)
  })

  it('renders en-US on the server without a locale', async () => {
    document.documentElement.lang = 'ar-EG'

    let { contents } = await renderSSR(Example)

    expect(contents).toContain('aria-label="November 2026"')
    // en-US weeks start on Sunday, and November 2026 starts on a Sunday.
    expect(contents).toMatch(/role="gridcell"[^>]*aria-label="Sunday, November 1, 2026"/)
    expect(contents).not.toContain('October')
    expect(warn).not.toHaveBeenCalled()
    expect(error).not.toHaveBeenCalled()
  })

  it('hydrates en-US on the client without a locale when the page has no language', async () => {
    jest.spyOn(navigator, 'language', 'get').mockReturnValue('')
    let { hydrate } = await renderSSR(Example)
    env.set('client')
    await hydrate()
    expect(warn).not.toHaveBeenCalled()
    expect(error).not.toHaveBeenCalled()
  })
})
