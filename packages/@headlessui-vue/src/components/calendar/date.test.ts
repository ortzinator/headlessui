import {
  addDays,
  addMonths,
  addMonthsToMonth,
  addYears,
  compareDates,
  compareMonths,
  dayOfWeek,
  endOfWeek,
  isDate,
  isMonth,
  monthOf,
  monthWeeks,
  parseDate,
  parseMonth,
  startOfWeek,
  toUTC,
  today,
  type IsoMonth,
  type Weekday,
} from './date'

it('runs under the time zone its Jest project pins', () => {
  expect(['America/New_York', 'Pacific/Kiritimati']).toContain(process.env.TZ)
  expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(process.env.TZ)
})

describe('parseDate', () => {
  it.each([
    ['2026-11-24', { year: 2026, month: 11, day: 24 }],
    ['2024-02-29', { year: 2024, month: 2, day: 29 }],
    ['2000-02-29', { year: 2000, month: 2, day: 29 }],
    ['0001-01-01', { year: 1, month: 1, day: 1 }],
    ['9999-12-31', { year: 9999, month: 12, day: 31 }],
  ])('parses %s', (value, expected) => {
    expect(parseDate(value)).toEqual(expected)
  })

  it.each([
    ['an impossible day', '2026-02-30'],
    ['Feb 29 in a non-leap year', '2026-02-29'],
    ['Feb 29 in a century non-leap year', '1900-02-29'],
    ['day 31 in a 30-day month', '2026-04-31'],
    ['day 0', '2026-01-00'],
    ['month 0', '2026-00-10'],
    ['month 13', '2026-13-01'],
    ['year 0', '0000-01-01'],
    ['an unpadded month and day', '2026-2-3'],
    ['an unpadded day', '2026-02-3'],
    ['a short year', '26-02-03'],
    ['a five-digit year', '12026-02-03'],
    ['a date-time', '2026-02-03T00:00'],
    ['surrounding whitespace', ' 2026-02-03'],
    ['a month', '2026-02'],
    ['an empty string', ''],
    ['null', null],
    ['undefined', undefined],
    ['a number', 20260203],
    ['a Date object', new Date(Date.UTC(2026, 1, 3))],
    ['an object', { year: 2026, month: 2, day: 3 }],
  ])('rejects %s', (_, value) => {
    expect(parseDate(value)).toBeNull()
  })
})

describe('isDate', () => {
  it('accepts a valid Date and rejects anything else', () => {
    expect(isDate('2024-02-29')).toBe(true)
    expect(isDate('2026-02-29')).toBe(false)
    expect(isDate('2026-2-3')).toBe(false)
    expect(isDate(null)).toBe(false)
  })
})

describe('parseMonth', () => {
  it.each([
    ['2026-11', { year: 2026, month: 11 }],
    ['2026-01', { year: 2026, month: 1 }],
    ['0001-12', { year: 1, month: 12 }],
  ])('parses %s', (value, expected) => {
    expect(parseMonth(value)).toEqual(expected)
  })

  it.each([
    ['month 0', '2026-00'],
    ['month 13', '2026-13'],
    ['year 0', '0000-05'],
    ['an unpadded month', '2026-2'],
    ['a short year', '26-02'],
    ['a Date', '2026-02-01'],
    ['an empty string', ''],
    ['null', null],
    ['a number', 202602],
  ])('rejects %s', (_, value) => {
    expect(parseMonth(value)).toBeNull()
    expect(isMonth(value)).toBe(false)
  })

  it('accepts a valid month in isMonth', () => {
    expect(isMonth('2026-02')).toBe(true)
  })
})

describe('compareDates', () => {
  it.each([
    ['2026-11-24', '2026-11-25', -1],
    ['2026-11-25', '2026-11-24', 1],
    ['2026-11-24', '2026-11-24', 0],
    ['2026-01-31', '2026-02-01', -1],
    ['2025-12-31', '2026-01-01', -1],
    ['0999-12-31', '1000-01-01', -1],
  ] as const)('compares %s with %s', (a, b, expected) => {
    expect(compareDates(a, b)).toBe(expected)
  })
})

describe('compareMonths', () => {
  it.each([
    ['2026-01', '2026-02', -1],
    ['2026-12', '2026-11', 1],
    ['2025-12', '2026-01', -1],
    ['2026-03', '2026-03', 0],
  ] as const)('compares %s with %s', (a, b, expected) => {
    expect(compareMonths(a, b)).toBe(expected)
  })
})

describe('addDays', () => {
  it.each([
    ['2026-11-24', 0, '2026-11-24'],
    ['2026-11-24', 1, '2026-11-25'],
    ['2026-11-30', 1, '2026-12-01'],
    ['2026-12-31', 1, '2027-01-01'],
    ['2027-01-01', -1, '2026-12-31'],
    ['2024-02-28', 1, '2024-02-29'],
    ['2024-02-29', 1, '2024-03-01'],
    ['2026-02-28', 1, '2026-03-01'],
    ['2024-03-01', -1, '2024-02-29'],
    ['2026-03-01', -1, '2026-02-28'],
    ['2026-01-01', 365, '2027-01-01'],
    ['2024-01-01', 366, '2025-01-01'],
    ['2026-03-08', 1, '2026-03-09'],
    ['2026-03-08', -1, '2026-03-07'],
    ['2026-11-01', 1, '2026-11-02'],
    ['2026-11-01', -1, '2026-10-31'],
    ['0001-01-02', -1, '0001-01-01'],
    ['0099-12-31', 1, '0100-01-01'],
  ] as const)('%s + %i days is %s', (date, amount, expected) => {
    expect(addDays(date, amount)).toBe(expected)
  })
})

describe('addMonths', () => {
  it.each([
    ['2026-11-24', 0, '2026-11-24'],
    ['2026-11-24', 1, '2026-12-24'],
    ['2026-12-15', 1, '2027-01-15'],
    ['2027-01-15', -1, '2026-12-15'],
    ['2026-01-31', 1, '2026-02-28'],
    ['2024-01-31', 1, '2024-02-29'],
    ['2026-03-31', -1, '2026-02-28'],
    ['2024-03-31', -1, '2024-02-29'],
    ['2026-03-31', 1, '2026-04-30'],
    ['2026-05-31', -1, '2026-04-30'],
    ['2026-02-28', 1, '2026-03-28'],
    ['2026-01-31', 13, '2027-02-28'],
    ['2026-01-15', -13, '2024-12-15'],
    ['2026-08-31', 24, '2028-08-31'],
  ] as const)('%s + %i months is %s', (date, amount, expected) => {
    expect(addMonths(date, amount)).toBe(expected)
  })
})

describe('addYears', () => {
  it.each([
    ['2026-11-24', 1, '2027-11-24'],
    ['2026-11-24', -1, '2025-11-24'],
    ['2024-02-29', 1, '2025-02-28'],
    ['2024-02-29', -1, '2023-02-28'],
    ['2024-02-29', 4, '2028-02-29'],
    ['2024-02-29', 76, '2100-02-28'],
    ['2026-12-31', 1, '2027-12-31'],
  ] as const)('%s + %i years is %s', (date, amount, expected) => {
    expect(addYears(date, amount)).toBe(expected)
  })
})

describe('addMonthsToMonth', () => {
  it.each([
    ['2026-11', 1, '2026-12'],
    ['2026-12', 1, '2027-01'],
    ['2026-01', -1, '2025-12'],
    ['2026-01', -25, '2023-12'],
    ['2026-05', 0, '2026-05'],
  ] as const)('%s + %i months is %s', (month, amount, expected) => {
    expect(addMonthsToMonth(month, amount)).toBe(expected)
  })
})

describe('dayOfWeek', () => {
  it.each([
    ['2026-11-22', 0],
    ['2026-11-24', 2],
    ['2026-11-28', 6],
    ['2026-01-01', 4],
    ['2024-02-29', 4],
    ['2000-01-01', 6],
  ] as const)('%s is weekday %i', (date, expected) => {
    expect(dayOfWeek(date)).toBe(expected)
  })
})

describe('startOfWeek and endOfWeek', () => {
  // Tuesday 2026-11-24, in the week Sunday 22 – Saturday 28.
  it.each([
    [0, '2026-11-22', '2026-11-28'],
    [1, '2026-11-23', '2026-11-29'],
    [2, '2026-11-24', '2026-11-30'],
    [3, '2026-11-18', '2026-11-24'],
    [4, '2026-11-19', '2026-11-25'],
    [5, '2026-11-20', '2026-11-26'],
    [6, '2026-11-21', '2026-11-27'],
  ] as const)(
    'with week start %i, the week of 2026-11-24 runs %s – %s',
    (weekStart, start, end) => {
      expect(startOfWeek('2026-11-24', weekStart)).toBe(start)
      expect(endOfWeek('2026-11-24', weekStart)).toBe(end)
    }
  )

  it.each([
    ['2026-01-01', 1, '2025-12-29', '2026-01-04'],
    ['2025-12-31', 0, '2025-12-28', '2026-01-03'],
    ['2024-03-01', 6, '2024-02-24', '2024-03-01'],
    ['2026-03-01', 1, '2026-02-23', '2026-03-01'],
  ] as const)('the week of %s (week start %i) runs %s – %s', (date, weekStart, start, end) => {
    expect(startOfWeek(date, weekStart)).toBe(start)
    expect(endOfWeek(date, weekStart)).toBe(end)
  })
})

describe('monthWeeks', () => {
  // One string per week: `MM-DD` per day, with `*` marking an Outside-month date.
  function sketch(month: IsoMonth, weekStart: Weekday) {
    return monthWeeks(month, weekStart).map((week) =>
      week.map((day) => (day.outsideMonth ? '*' : '') + day.date.slice(5)).join(' ')
    )
  }

  it('lays out a non-leap February that starts on the week-start day', () => {
    expect(sketch('2026-02', 0)).toEqual([
      '02-01 02-02 02-03 02-04 02-05 02-06 02-07',
      '02-08 02-09 02-10 02-11 02-12 02-13 02-14',
      '02-15 02-16 02-17 02-18 02-19 02-20 02-21',
      '02-22 02-23 02-24 02-25 02-26 02-27 02-28',
      '*03-01 *03-02 *03-03 *03-04 *03-05 *03-06 *03-07',
      '*03-08 *03-09 *03-10 *03-11 *03-12 *03-13 *03-14',
    ])
  })

  it('lays out a leap February', () => {
    expect(sketch('2024-02', 1)).toEqual([
      '*01-29 *01-30 *01-31 02-01 02-02 02-03 02-04',
      '02-05 02-06 02-07 02-08 02-09 02-10 02-11',
      '02-12 02-13 02-14 02-15 02-16 02-17 02-18',
      '02-19 02-20 02-21 02-22 02-23 02-24 02-25',
      '02-26 02-27 02-28 02-29 *03-01 *03-02 *03-03',
      '*03-04 *03-05 *03-06 *03-07 *03-08 *03-09 *03-10',
    ])
  })

  it('lays out a month that ends the year', () => {
    expect(sketch('2026-12', 6)).toEqual([
      '*11-28 *11-29 *11-30 12-01 12-02 12-03 12-04',
      '12-05 12-06 12-07 12-08 12-09 12-10 12-11',
      '12-12 12-13 12-14 12-15 12-16 12-17 12-18',
      '12-19 12-20 12-21 12-22 12-23 12-24 12-25',
      '12-26 12-27 12-28 12-29 12-30 12-31 *01-01',
      '*01-02 *01-03 *01-04 *01-05 *01-06 *01-07 *01-08',
    ])
    expect(monthWeeks('2026-12', 6)[5][6].date).toBe('2027-01-08')
  })

  it('lays out a month that starts the year', () => {
    expect(sketch('2026-01', 0)).toEqual([
      '*12-28 *12-29 *12-30 *12-31 01-01 01-02 01-03',
      '01-04 01-05 01-06 01-07 01-08 01-09 01-10',
      '01-11 01-12 01-13 01-14 01-15 01-16 01-17',
      '01-18 01-19 01-20 01-21 01-22 01-23 01-24',
      '01-25 01-26 01-27 01-28 01-29 01-30 01-31',
      '*02-01 *02-02 *02-03 *02-04 *02-05 *02-06 *02-07',
    ])
    expect(monthWeeks('2026-01', 0)[0][0].date).toBe('2025-12-28')
  })

  it.each([0, 1, 2, 3, 4, 5, 6] as const)(
    'with week start %i, November 2026 fills 6 weeks starting on that weekday',
    (weekStart) => {
      let weeks = monthWeeks('2026-11', weekStart)
      expect(weeks).toHaveLength(6)
      for (let week of weeks) expect(week).toHaveLength(7)
      for (let week of weeks) expect(dayOfWeek(week[0].date)).toBe(weekStart)

      let days = weeks.flat()
      expect(days.filter((day) => !day.outsideMonth).map((day) => day.date)).toEqual(
        Array.from({ length: 30 }, (_, i) => `2026-11-${String(i + 1).padStart(2, '0')}`)
      )
      for (let [i, day] of days.entries()) {
        if (i > 0) expect(addDays(days[i - 1].date, 1)).toBe(day.date)
        expect(day.outsideMonth).toBe(!day.date.startsWith('2026-11-'))
      }
    }
  )
})

describe('today', () => {
  afterEach(() => jest.useRealTimers())

  // Each instant falls on a different calendar day in UTC than in one of the two pinned zones.
  it.each([
    [
      '2026-11-24T03:00:00Z',
      { 'America/New_York': '2026-11-23', 'Pacific/Kiritimati': '2026-11-24' },
    ],
    [
      '2026-11-24T12:00:00Z',
      { 'America/New_York': '2026-11-24', 'Pacific/Kiritimati': '2026-11-25' },
    ],
    [
      '2027-01-01T04:59:00Z',
      { 'America/New_York': '2026-12-31', 'Pacific/Kiritimati': '2027-01-01' },
    ],
    [
      '2026-12-31T10:00:00Z',
      { 'America/New_York': '2026-12-31', 'Pacific/Kiritimati': '2027-01-01' },
    ],
  ])('at %s it is the local calendar date', (instant, expected) => {
    // Jest 26 takes 'modern' (needed for `setSystemTime`); the installed `@types/jest` is newer.
    ;(jest.useFakeTimers as unknown as (implementation: 'modern') => void)('modern')
    jest.setSystemTime(new Date(instant))
    expect(today()).toBe(expected[process.env.TZ as keyof typeof expected])
  })
})

describe('toUTC', () => {
  it('feeds Intl a value that formats as the same Date in UTC', () => {
    let format = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', dateStyle: 'full' })
    expect(format.format(toUTC('2026-01-01'))).toBe('Thursday, January 1, 2026')
    expect(format.format(toUTC('2024-02-29'))).toBe('Thursday, February 29, 2024')
  })

  it('feeds Intl a value that formats as the same month in UTC', () => {
    let format = new Intl.DateTimeFormat('en-US', {
      timeZone: 'UTC',
      month: 'long',
      year: 'numeric',
    })
    expect(format.format(toUTC('2026-01'))).toBe('January 2026')
    expect(format.format(toUTC('2026-12'))).toBe('December 2026')
  })

  it('keeps years below 100', () => {
    expect(new Date(toUTC('0050-03-01')).getUTCFullYear()).toBe(50)
  })
})

describe('monthOf', () => {
  it('returns the month a Date belongs to', () => {
    expect(monthOf('2026-02-28')).toBe('2026-02')
  })
})
