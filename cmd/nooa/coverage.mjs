// Embedded in the CLI only for --coverage. Instrument the original TypeScript
// once, so Node and browser counters refer to identical source locations.
import {registerHooks} from 'node:module'
import {fileURLToPath} from 'node:url'
import {resolve as absolute} from 'node:path'

export function summarizeCoverage(map, name = file => file) {
  function metrics(summary) {
    return Object.fromEntries(['lines','functions','branches','statements'].map(key => {
      const {covered, total, pct} = summary[key]
      return [key, {covered, total, percent: total ? pct : null}]
    }))
  }
  return {
    ...metrics(map.getCoverageSummary()),
    files: map.files().sort().map(file => {
      const data = map.fileCoverageFor(file)
      return {file:name(file), ...metrics(data.toSummary()), missed:data.getUncoveredLines().map(Number)}
    })
  }
}

function instrument(files) {
  const req = createRequire(pathToFileURL(files[0]))
  const {createInstrumenter} = req('istanbul-lib-instrument')
  const {createCoverageMap} = req('istanbul-lib-coverage')
  const {transformSync} = req('esbuild')
  const map = createCoverageMap({})
  const entries = new Map()
  for (const file of files) {
    const path = absolute(file)
    const loader = path.endsWith('.tsx') ? 'tsx' : 'ts'
    const tool = createInstrumenter({
      coverageVariable:'__nooaCoverage', esModules:true,
      parserPlugins: loader === 'tsx' ? ['typescript', 'jsx'] : ['typescript']
    })
    const contents = tool.instrumentSync(readFileSync(path, 'utf8'), path)
    entries.set(path, {file, contents, loader})
    // Include untouched source files with zero hits. Never import them to
    // measure coverage, particularly entry points that start a server.
    map.addFileCoverage(tool.lastFileCoverage())
  }
  registerHooks({
    load(url, context, next) {
      const entry = url.startsWith('file:') && entries.get(fileURLToPath(url))
      if (!entry) return next(url, context)
      const {code} = transformSync(entry.contents, {loader:entry.loader, format:'esm', jsx:'automatic'})
      return {format:'module', source:code, shortCircuit:true}
    }
  })
  function merge(data) {
    if (!data) return
    for (const path of Object.keys(data)) {
      if (entries.has(path)) map.addFileCoverage(data[path])
    }
  }
  return {
    plugin: {
      name:'nooa-coverage',
      setup(build) {
        build.onLoad({filter:/\.tsx?$/}, ({path}) => {
          const entry = entries.get(path)
          if (entry) return {contents:entry.contents, loader:entry.loader}
        })
      }
    },
    async collect(page) {
      merge(await page.evaluate(() => globalThis.__nooaCoverage))
    },
    finish() {
      merge(globalThis.__nooaCoverage)
      if (process.env.NOOA_ISTANBUL_FILE) {
        writeFileSync(process.env.NOOA_ISTANBUL_FILE, JSON.stringify(map))
      }
      return summarizeCoverage(map, path => entries.get(path).file)
    }
  }
}
