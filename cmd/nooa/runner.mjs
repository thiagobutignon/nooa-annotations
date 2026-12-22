// One process per batch, in a private temporary directory created by Go.
import {createRequire} from 'node:module'
import {readFileSync, writeFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {isDeepStrictEqual} from 'node:util'

async function load(file) {
  const url = pathToFileURL(file)
  if (meter || !file.endsWith('.tsx')) return import(url.href)
  // Resolve the optional TSX loader from the app, even in a standalone editor.
  const entry = createRequire(url).resolve('tsx/esm/api')
  const {tsImport} = await import(pathToFileURL(entry).href)
  return tsImport(url.href, url.href)
}

// Monotonic host clock, unaffected by a scenario advancing browser time.
const elapsed = start => Math.round((performance.now() - start) * 1000) / 1000
const {functions, files} = JSON.parse(readFileSync(0, 'utf8'))
const resultFile = new URL('./results.json', import.meta.url)
let meter
if (files?.length) {
  try {
    meter = instrument(files)
  } catch (error) {
    writeFileSync(resultFile, JSON.stringify({error:error.message}))
    process.exit(0)
  }
}
const checks = []
const results = []
for (const item of functions) {
  const {file, name, cases, model} = item
  const result = {cases: [], samples: []}
  results.push(result)
  const start = performance.now()
  try {
    if (item.component) {
      await runComponent(item, result, start)
      continue
    }
    const fn = (await load(file))[name]
    if (typeof fn !== 'function') throw Error('Missing export ' + name)
    for (const {args, expected} of cases) {
      const caseStart = performance.now()
      try {
        const actual = await fn(...args)
        if (!['number','string','boolean'].includes(typeof actual) ||
            (typeof actual === 'number' && !Number.isFinite(actual))) {
          throw Error('Expected a finite number, boolean or string, received ' + String(actual))
        }
        result.cases.push({actual, status: isDeepStrictEqual(actual,expected) ? 'passed' : 'failed'})
      } catch (err) {
        result.cases.push({error: String(err), status: 'failed'})
      }
      result.cases.at(-1).durationMs = elapsed(caseStart)
    }
    if (model) checks.push({fn, model, result})
  } catch (err) {
    result.error = String(err)
  } finally {
    result.durationMs = elapsed(start)
  }
}
// Model exploration must not count towards coverage of the written cases.
const coverage = meter?.finish()
for (const {fn, model, result} of checks) {
  const start = performance.now()
  try {
    if (model.states) {
      for (const [i, state] of model.states.entries()) {
        for (const [j, event] of model.events.entries()) {
          const next = model.states.indexOf(await fn(state, event))
          if (next < 0) throw Error('Unknown state returned for ' + state + ' / ' + event)
          result.samples.push([i, j, next])
        }
      }
    } else {
      for (let a = model.min; a <= model.max; a++) {
        for (let b = model.min; b <= model.max; b++) {
          const value = await fn(a,b)
          if (!Number.isInteger(value) || Math.abs(value) > 2147483647)
            throw Error('TLC requires a signed 32-bit result at (' + a + ', ' + b + ')')
          result.samples.push([a,b,value])
        }
      }
    }
  } catch (err) {
    result.error = String(err)
  } finally {
    result.durationMs += elapsed(start)
  }
}
writeFileSync(resultFile, JSON.stringify({results, coverage}))
