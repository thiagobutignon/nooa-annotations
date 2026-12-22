// One process per batch. Protocol messages go to a separate descriptor so
// application logs cannot corrupt the CLI's JSON output.
import {readFileSync, writeFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {isDeepStrictEqual} from 'node:util'

const functions = JSON.parse(readFileSync(0, 'utf8'))
const results = []
for (const {file, name, cases, model} of functions) {
  const result = {cases: [], samples: []}
  results.push(result)
  try {
    const fn = (await import(pathToFileURL(file).href))[name]
    if (typeof fn !== 'function') throw Error('Missing export ' + name)
    for (const {args, expected} of cases) {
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
    }
    if (model) {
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
  }
}
writeFileSync(3, JSON.stringify(results))
