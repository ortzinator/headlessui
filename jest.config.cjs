let fs = require('fs')
let path = require('path')

let packages = path.join(__dirname, 'packages')

// Jest doesn't nest `projects`, so a package config that has its own projects is flattened here.
module.exports = {
  projects: fs
    .readdirSync(packages)
    .map((name) => path.join(packages, name, 'jest.config.cjs'))
    .filter((file) => fs.existsSync(file))
    .flatMap((file) => {
      let config = require(file)
      return config.projects ?? [config]
    }),
}
