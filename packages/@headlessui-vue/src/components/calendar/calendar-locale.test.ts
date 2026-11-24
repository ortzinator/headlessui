import { nextTick } from 'vue'
import { getCalendarCells } from '../../test-utils/accessibility-assertions'
import { createRenderTemplate } from '../../test-utils/vue-testing-library'
import { Calendar, CalendarCell, CalendarGrid } from './calendar'

// Other locales than en-US are checked structurally: which dates the grid shows, in which order,
// and which of them are the weekend. Exact strings are only checked in en-US.

const render = createRenderTemplate({ Calendar, CalendarGrid, CalendarCell })

// November 2026 starts on a Sunday. The first row shows where the week starts.
async function renderNovember(rootAttributes = '') {
  render({
    template: `
      <Calendar default-value="2026-11-15" ${rootAttributes} v-slot="{ months }">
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
                :data-date="day.date"
                v-slot="{ number }"
              >
                {{ number }}
              </CalendarCell>
            </tr>
          </tbody>
        </CalendarGrid>
      </Calendar>
    `,
  })
  await nextTick()
}

function weekendDates() {
  return getCalendarCells()
    .filter((cell) => cell.getAttribute('data-headlessui-state')!.split(' ').includes('weekend'))
    .map((cell) => cell.getAttribute('data-date'))
    .slice(0, 2)
}

function firstRow() {
  return getCalendarCells()
    .slice(0, 7)
    .map((cell) => cell.getAttribute('data-date'))
}

function week(first: string) {
  let start = Date.parse(first)
  return Array.from({ length: 7 }, (_, i) =>
    new Date(start + i * 86_400_000).toISOString().slice(0, 10)
  )
}

const SATURDAY = '2026-10-31'
const SUNDAY = '2026-11-01'
const MONDAY = '2026-10-26'
const WEDNESDAY = '2026-10-28'

describe('Locales', () => {
  it.each([
    // locale, first day shown, first two weekend days shown
    ['en-US', SUNDAY, ['2026-11-01', '2026-11-07']],
    ['en-GB', MONDAY, ['2026-10-31', '2026-11-01']],
    ['ar-EG', SATURDAY, ['2026-10-31', '2026-11-06']],
    ['he-IL', SUNDAY, ['2026-11-06', '2026-11-07']],
  ])('lays out %s weeks from %s with the weekend on %j', async (locale, first, weekend) => {
    await renderNovember(`locale="${locale}"`)

    expect(firstRow()).toEqual(week(first))
    expect(weekendDates()).toEqual(weekend)

    // The weekday headers run from the same day as the weeks.
    let long = new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' })
    let headers = Array.from(document.querySelectorAll('th')).map((th) => th.getAttribute('abbr'))
    expect(headers).toEqual(week(first).map((date) => long.format(Date.parse(date))))
  })

  it('shows day numbers in the locale digits', async () => {
    await renderNovember('locale="ar-EG"')
    expect(getCalendarCells()[0]).toHaveTextContent('٣١')
  })
})

describe('Locale fallback', () => {
  afterEach(() => {
    document.documentElement.lang = ''
    jest.restoreAllMocks()
  })

  it('prefers the locale prop over the page language', async () => {
    document.documentElement.lang = 'en-GB'
    await renderNovember('locale="ar-EG"')
    expect(firstRow()).toEqual(week(SATURDAY))
  })

  it('uses the page language without a locale prop', async () => {
    document.documentElement.lang = 'en-GB'
    jest.spyOn(navigator, 'language', 'get').mockReturnValue('ar-EG')
    await renderNovember()
    expect(firstRow()).toEqual(week(MONDAY))
  })

  it('uses the browser language without a page language', async () => {
    jest.spyOn(navigator, 'language', 'get').mockReturnValue('ar-EG')
    await renderNovember()
    expect(firstRow()).toEqual(week(SATURDAY))
  })

  it('uses en-US without a page or browser language', async () => {
    jest.spyOn(navigator, 'language', 'get').mockReturnValue('')
    await renderNovember()
    expect(firstRow()).toEqual(week(SUNDAY))
    expect(getCalendarCells()[0]).toHaveAttribute('aria-label', 'Sunday, November 1, 2026')
  })
})

describe('Week start', () => {
  afterEach(() => jest.restoreAllMocks())

  it.each([
    ['en-US', 3, WEDNESDAY],
    ['en-GB', 0, SUNDAY],
    ['ar-EG', 1, MONDAY],
  ])('lets weekStartsOn override %s with %i', async (locale, weekStartsOn, first) => {
    await renderNovember(`locale="${locale}" :week-starts-on="${weekStartsOn}"`)
    expect(firstRow()).toEqual(week(first))
  })

  it('keeps the locale weekend when weekStartsOn moves the week start', async () => {
    await renderNovember('locale="ar-EG" :week-starts-on="1"')
    expect(weekendDates()).toEqual(['2026-10-30', '2026-10-31'])
  })

  it('starts on Monday with a Saturday and Sunday weekend without Intl week data', async () => {
    let proto = Intl.Locale.prototype as unknown as { getWeekInfo(): unknown }
    jest.spyOn(proto, 'getWeekInfo').mockReturnValue(undefined)

    await renderNovember('locale="he-IL"')
    expect(firstRow()).toEqual(week(MONDAY))
    expect(weekendDates()).toEqual(['2026-10-31', '2026-11-01'])
  })

  it('reads the legacy weekInfo getter without getWeekInfo', async () => {
    let proto = Intl.Locale.prototype as unknown as Record<string, unknown>
    let getWeekInfo = Object.getOwnPropertyDescriptor(proto, 'getWeekInfo')!
    delete proto.getWeekInfo
    Object.defineProperty(proto, 'weekInfo', {
      configurable: true,
      get: () => ({ firstDay: 6, weekend: [5, 6] }),
    })
    try {
      await renderNovember('locale="en-US"')
      expect(firstRow()).toEqual(week(SATURDAY))
      expect(weekendDates()).toEqual(['2026-10-31', '2026-11-06'])
    } finally {
      delete proto.weekInfo
      Object.defineProperty(proto, 'getWeekInfo', getWeekInfo)
    }
  })
})
