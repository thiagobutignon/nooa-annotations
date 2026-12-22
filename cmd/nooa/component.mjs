// Appended to the embedded Node runner only for batches containing components.
import {createServer} from 'node:http'
import {basename, dirname, join, resolve} from 'node:path'
import {once} from 'node:events'
import {availableParallelism} from 'node:os'

async function bundle(item, req, dir, style) {
  const component = JSON.stringify('./' + basename(item.file))
  const {outputFiles} = await req('esbuild').build({
    absWorkingDir: dir, write: false, bundle: true, sourcemap: meter ? false : 'external',
    plugins: meter ? [meter.plugin] : [],
    outfile: 'nooa.js', loader: {'.woff2': 'dataurl'}, jsx: 'automatic',
    define: {'process.env.NODE_ENV': '"development"'},
    stdin: {resolveDir: dir, loader: 'tsx', contents: `
      import React from 'react'
      import {render} from '@testing-library/react/pure'
      import {${item.name} as Component} from ${component}
      ${style ? 'import ' + JSON.stringify(style) : ''}
      render(React.createElement(Component))
      document.documentElement.dataset.mounted = 'true'
    `}
  })
  return Object.fromEntries(outputFiles.map(file => [basename(file.path), file.text]))
}

// A source line counts once if any mapped position ran in any scenario.
// V8 ranges nest. A zero-count inner block overrides a hit in its parent.
function lineCoverage(req, file, assets) {
  const {eachMapping, TraceMap} = req('@jridgewell/trace-mapping')
  const starts = [0]
  for (const m of assets['nooa.js'].matchAll(/\n/g)) starts.push(m.index + 1)
  const positions = []
  const lines = new Set(), hits = new Set()
  eachMapping(new TraceMap(assets['nooa.js.map']), m => {
    if (!m.source || resolve(dirname(file), m.source) !== file) return
    lines.add(m.originalLine)
    positions.push([starts[m.generatedLine - 1] + m.generatedColumn, m.originalLine])
  })
  if (!positions.length) throw Error('Missing source map for ' + basename(file))
  return {
    add(entries, url) {
      for (const entry of entries) {
        if (entry.url !== url) continue
        const ranges = entry.functions.flatMap(f => f.ranges)
          .sort((a,b) => a.startOffset - b.startOffset || b.endOffset - a.endOffset)
        const stack = []
        let i = 0
        for (const [offset, line] of positions) {
          while (i < ranges.length && ranges[i].startOffset <= offset) {
            if (ranges[i].endOffset > offset) stack.push(ranges[i])
            i++
          }
          while (stack.length && stack.at(-1).endOffset <= offset) stack.pop()
          if (stack.at(-1)?.count > 0) hits.add(line)
        }
      }
    },
    report() {
      return {covered: hits.size, total: lines.size, missed: [...lines].filter(n => !hits.has(n)).sort((a,b) => a-b)}
    }
  }
}

async function serveComponent(assets, fixture) {
  const html = '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>NOOA</title>' +
    (assets['nooa.css'] ? '<link rel="stylesheet" href="/nooa.css">' : '') +
    '</head><body><script src="/nooa.js"></script></body></html>'
  const files = new Map([['/', ['text/html', html]], ['/nooa.js', ['text/javascript', assets['nooa.js']]], ['/nooa.css', ['text/css', assets['nooa.css']]]])
  const server = createServer((request, response) => {
    if (request.headers.host !== new URL(origin).host) return response.writeHead(403).end()
    const file = files.get(request.url)
    if (file) return response.writeHead(200, {'Content-Type': file[0] + '; charset=utf-8'}).end(file[1])
    if (app.handle) return app.handle(request, response)
    response.writeHead(404).end()
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const origin = 'http://127.0.0.1:' + server.address().port
  const close = () => { server.close(); server.closeAllConnections() }
  let app
  try {
    app = fixture ? await fixture(origin) : {}
    return {app, origin, close}
  } catch (err) {
    close()
    throw err
  }
}

async function interact(page, steps, origin, app, req, collect) {
  const calls = new Map(), statuses = new Map(), mocks = new Map()
  const button = name => page.getByRole('button', {name, exact: true})
  const input = id => page.locator('input[id=' + JSON.stringify(id) + ']')
  let held, pageError = false, failure = 'Falha ao montar o componente'
  page.on('pageerror', () => { pageError = true })
  page.on('response', res => statuses.set(new URL(res.url()).pathname, res.status()))
  await page.route('**/*', async route => {
    const url = new URL(route.request().url())
    if (url.origin !== origin) return route.abort()
    const path = url.pathname
    calls.set(path, (calls.get(path) || 0) + 1)
    if (held?.path === path) await held.promise
    if (mocks.get(path) === 'offline') return route.abort()
    if (mocks.has(path)) return route.fulfill({status: mocks.get(path), json: {}})
    return route.continue()
  })
  const timed = steps.some(s => s.op === 'advance')
  if (timed) await page.clock.install()
  let mounted = false, failedStep
  const observed = []
  try {
    for (const [index, {op, args}] of steps.entries()) {
      const [a,b] = args
      const label = op + '(' + args.map(x => JSON.stringify(x)).join(', ') + ')'
      failedStep = index + 1
      failure = 'Passo ' + (index+1) + ' · ' + label
      // Mocks preceding the first action also apply to mount-time requests.
      if (op === 'mock' || op === 'offline') { mocks.set(a, b ?? 'offline'); continue }
      if (op === 'hold') { held = {path: a, ...Promise.withResolvers()}; continue }
      if (!mounted || op === 'reload') {
        if (mounted) {
          await collect()
          if (!meter) await page.coverage.startJSCoverage()
          await page.reload()
        }
        else await page.goto(origin)
        await page.locator('html[data-mounted=true]').waitFor({state:'attached'})
        await app.ready?.(page)
        mounted = true
      }
      switch (op) {
        case 'render': case 'reload': case 'repeat': break
        case 'mobile': await page.setViewportSize({width:375, height:812}); break
        case 'click': await button(a).click(); break
        case 'release': held.resolve(); held = undefined; break
        case 'submit': {
          const next = steps[index + 1]
          const count = next?.op === 'repeat' ? next.args[0] : 1
          for (let i = 0; i < count; i++) await app.submit(page, a)
          break
        }
        case 'advance':
          app.advance?.(a)
          await page.clock.fastForward(a)
          break
        case 'expectVisible':
          await page.getByText(a, {exact:true}).waitFor()
          observed.push(a)
          break
        case 'expectEnabled': case 'expectDisabled': {
          const locator = button(a)
          await locator.waitFor()
          const disabled = await locator.isDisabled()
          if (disabled !== (op === 'expectDisabled')) throw Error()
          observed.push(a + (disabled ? ' desativado' : ' ativo'))
          break
        }
        case 'expectValidation':
          if (!await input(a).evaluate(e => !e.validity.valid && document.activeElement === e)) throw Error()
          observed.push(a + ' inválido')
          break
        case 'expectType': {
          const type = await input(a).getAttribute('type')
          if (type !== b) throw Error()
          observed.push(type)
          break
        }
        case 'expectNoOverflow':
          if (!await page.evaluate(async () => {await document.fonts.ready; return document.documentElement.scrollWidth <= innerWidth})) throw Error()
          observed.push('Sem rolagem horizontal')
          break
        case 'expectCookie':
          if (!(await page.context().cookies()).some(c => c.name === a && c.httpOnly && c.sameSite === 'Strict')) throw Error()
          observed.push(a + ' HttpOnly · Strict')
          break
        case 'expectCalls': case 'expectStatus': {
          const value = op === 'expectCalls' ? calls.get(a) ?? 0 : statuses.get(a)
          if (value !== b) { failure += ' · obtido ' + (value ?? 'sem resposta'); throw Error() }
          observed.push(op === 'expectCalls' ? value + ' chamadas' : 'HTTP ' + value)
          break
        }
        case 'expectSnapshot':
          if (await button(a).ariaSnapshot() !== b) throw Error()
          observed.push('Snapshot ARIA confere')
          break
        case 'expectAccessible': {
          await page.addScriptTag({path: req.resolve('axe-core/axe.min.js')})
          const violations = await page.evaluate(async () => (await window.axe.run()).violations.map(v => v.id))
          if (violations.length) { failure += ' · ' + violations.join(', '); throw Error() }
          observed.push('axe · 0 violações')
          break
        }
        default: throw Error()
      }
    }
    if (pageError) {failure = 'Exceção no componente'; throw Error()}
    return {status:'passed', actual:observed.join(' · ')}
  } catch {
    // Avoid dumping Playwright traces, input values, cookies or request bodies.
    return {status:'failed', failedStep, error:failure, actual: observed.join(' · ')}
  } finally {
    held?.resolve()
  }
}

async function runComponent(item, result, start) {
  const workers = Number(process.env.NOOA_WORKERS ?? Math.min(4, availableParallelism()))
  if (!Number.isInteger(workers) || workers < 1 || workers > 16) throw Error('NOOA_WORKERS must be an integer from 1 to 16')
  const file = resolve(item.file), dir = dirname(file)
  const req = createRequire(pathToFileURL(file))
  const {chromium} = req('playwright-core')
  const fixture = item.fixture ? await load(join(dir, item.fixture)) : null
  if (fixture && typeof fixture.setup !== 'function') throw Error('Fixture must export setup(origin)')
  const assets = await bundle(item, req, dir, fixture?.style)
  const coverage = meter ? null : lineCoverage(req, file, assets)
  const browser = await chromium.launch({executablePath:process.env.CHROME_BIN}).catch(() => {
    throw Error('Chromium indisponível. Execute npx playwright-core install chromium --only-shell ou configure CHROME_BIN.')
  })
  result.setupMs = elapsed(start)
  result.workers = Math.min(workers, item.cases.length)
  // Only the browser process and immutable bundle are shared. New contexts
  // and servers isolate cookies, mocks, clocks and accounts. Keep source order.
  async function scenario({steps}) {
    const caseStart = performance.now()
    const page = await browser.newPage({serviceWorkers:'block'})
    page.setDefaultTimeout(4000)
    let server, outcome
    try {
      server = await serveComponent(assets, fixture?.setup)
      const collect = async () => meter ? meter.collect(page) : coverage.add(await page.coverage.stopJSCoverage(), server.origin + '/nooa.js')
      if (!meter) await page.coverage.startJSCoverage()
      outcome = await interact(page, steps, server.origin, server.app, req, collect)
      await collect()
    } catch {
      outcome = {status:'failed', error:'Falha na preparação do cenário ou na coleta de cobertura'}
    } finally {
      server?.close()
      await page.close()
    }
    return {...outcome, durationMs: elapsed(caseStart)}
  }

  const queue = item.cases.entries()
  const cases = []
  async function worker() {
    for (const [index, entry] of queue) cases[index] = await scenario(entry)
  }
  try {
    await Promise.all(Array.from({length: result.workers}, worker))
    result.cases = cases
    if (coverage) result.coverage = coverage.report()
  } finally {
    await browser.close()
  }
}
