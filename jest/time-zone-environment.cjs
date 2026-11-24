const JSDOMEnvironment = require('jest-environment-jsdom')

/**
 * JSDOM environment that runs its test files under `testEnvironmentOptions.timeZone`.
 *
 * The zone has to be set here, in the worker's real process. `globalSetup` runs once in the parent
 * for every project (so the last project's zone wins), and `setupFiles` only see the sandbox's copy
 * of `process.env`. Node drops its cached zone whenever `process.env.TZ` is assigned, so one worker
 * can run files from projects with different zones.
 */
module.exports = class TimeZoneEnvironment extends JSDOMEnvironment {
  constructor(config, context) {
    let { timeZone } = config.testEnvironmentOptions
    if (!timeZone) throw new Error('TimeZoneEnvironment needs `testEnvironmentOptions.timeZone`')
    process.env.TZ = timeZone
    super(config, context)
  }
}
