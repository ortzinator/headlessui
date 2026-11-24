let create = require('../../jest/create-jest-config.cjs')

let testEnvironment = require.resolve('../../jest/time-zone-environment.cjs')

// Files whose results can depend on the local time zone. They run a second time under UTC+14, where
// a date built from local time lands on the next day. Add the label and DST tests here.
let dateSensitive = [
  '<rootDir>/src/components/calendar/date.test.ts',
  '<rootDir>/src/components/calendar/calendar-labels.test.ts',
  '<rootDir>/src/components/calendar/calendar-keyboard.test.ts',
]

module.exports = {
  projects: [
    create(__dirname, {
      displayName: ' Vue ',
      testEnvironment,
      testEnvironmentOptions: { timeZone: 'America/New_York' },
    }),
    create(__dirname, {
      displayName: ' Vue (UTC+14) ',
      testEnvironment,
      testEnvironmentOptions: { timeZone: 'Pacific/Kiritimati' },
      testMatch: dateSensitive,
    }),
  ],
}
