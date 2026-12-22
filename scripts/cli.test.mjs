import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const sum = readFileSync('examples/sum.ts', 'utf8')
const phone = readFileSync('examples/phone.ts', 'utf8')

function run(cmd, target, input, status = 0, ...flags) {
  const result = spawnSync('./dist/nooa', [cmd, '--json', ...flags, target], { input, encoding: 'utf8' })
  assert.equal(result.status, status, result.stderr + result.stdout)
  const report = JSON.parse(result.stdout)
  assert.equal(report.ok, status === 0)
  return report
}

function fixture(t, source) {
  const dir = mkdtempSync(join(tmpdir(), 'nooa-fixture-'))
  t.after(() => rmSync(dir, {recursive: true, force: true}))
  const file = join(dir, 'example.ts')
  writeFileSync(file, source)
  return file
}

test('scan, diagram and execution share one contract', () => {
  const {functions} = run('scan', '-', sum + phone)
  assert.equal(functions.length, 2)
  assert.ok(!functions[0].cases[0].status)
  assert.equal(functions[1].importVisible, true)
  assert.equal(run('scan', '-', phone.slice(phone.indexOf('/**'))).functions[0].importVisible, false)
  assert.equal(functions[1].cases[0].args[0], '(213) 373-4253')
  assert.match(run('diagram', 'examples').diagram, /TLC sum · -3..3/)
  const report = run('test', 'examples/phone.ts')
  assert.ok(report.functions.flatMap(f => f.cases).every(c => c.status === 'passed'))
  assert.equal(report.functions.find(f => f.name === 'isUSPhone').cases[2].actual, false)
})

test('invalid signatures, values, domains and missing reasoning fail closed', () => {
  for (const source of [
    sum.replace('const sum', 'const subtract'),
    sum.replace('b: number', 'c: number'),
    sum.replace('case(1, 1)', 'case(1, "1")'),
    sum.replace('case(1, 1)', 'case(1)'),
    sum.replace('expect(2)', 'expect(1.5)'),
    sum.replace('TLC: sum', 'TLC: sum [-300..300]'),
    sum.replace('TLC: sum', 'TLC: typo'),
    sum.replace('TLC: sum', 'TLC: '),
    sum.replace('TLC: sum', 'TLC: sum\n * TLA+/TLC: none'),
    sum.replace('Origin: ai', 'Origin: unknown'),
    sum.replace(/ \* Reason:.+/, ''),
    phone.replace(/ \* Source:.+/, ''),
    sum.split(' */')[0]
  ]) assert.ok(run('scan', '-', source, 1).issues[0].message)
})

test('multiple cases per line, CRLF and ordinary comments', () => {
  const source = '/** ordinary */\n' + sum.replace('Tests:', 'Tests: case(0, 0).expect(0), case(1, 2).expect(3)').replaceAll('\n', '\r\n')
  const [f] = run('scan', '-', source).functions
  assert.equal(f.cases.length, 5)
  assert.equal(f.line, 2)
})

test('an exception, logs and an incorrect result preserve structured output', t => {
  const file = fixture(t, "console.log('module log')\n" + sum.replace('=> a + b', '=> { if (!a) throw Error("zero"); return a - b }'))
  const [f] = run('test', file, undefined, 1).functions
  assert.equal(f.cases[0].actual, 0)
  assert.equal(f.cases[0].status, 'failed')
  assert.match(f.cases[2].error, /zero/)
})

test('diff respects both sides and source line numbers', () => {
  const input = ['diff --git a/sum.ts b/sum.ts', '--- a/sum.ts', '+++ b/sum.ts', '@@ -7,13 +10,13 @@',
    ...sum.trimEnd().split('\n').flatMap(line => line.includes('Origin: ai')
      ? ['-' + line, '+' + line.replace('ai', 'human')] : [' ' + line])].join('\n')
  const report = run('diff', '-', input)
  assert.deepEqual(report.functions.map(f => [f.change, f.line, f.origin]), [['before', 7, 'ai'], ['after', 10, 'human']])
})

test('TLC catches an implementation bug outside the written cases', {skip: !process.env.TEST_TLC}, t => {
  const file = fixture(t, sum.replace('=> a + b', '=> a === 2 ? 0 : a + b'))
  const [f] = run('verify', file, undefined, 1).functions
  assert.ok(f.cases.every(c => c.status === 'passed'))
  assert.equal(f.model.samples, 49)
  assert.ok(f.model.durationMs > 0)
  assert.equal(f.model.status, 'failed')
  assert.match(f.model.log, /Invariant Conforms is violated/)
})

test('compact rules are optional, independent and backward compatible', () => {
  const [f] = run('scan', '-', sum).functions
  assert.deepEqual(f.model, { rule: 'sum', min: -3, max: 3 })
  assert.equal(f.graph, undefined)
  assert.equal(run('scan', '-', sum.replace('TLC: sum', '')).functions[0].model, undefined)
  const legacy = sum.replace('TLC: sum', 'TLA+/TLC: custom/Sum.tla [-2..2]')
  assert.deepEqual(run('scan', '-', legacy).functions[0].model, {path:'custom/Sum.tla', min:-2, max:2})
  const report = run('diagram', '-', phone)
  assert.deepEqual(report.functions[0].graph.routes, [0, 0, 1, 1, 1])
  assert.deepEqual(report.functions[0].graph.outputs, ['true','false'])
})

test('explicit custom modules still work', {skip: !process.env.TEST_TLC}, t => {
  const file = fixture(t, sum.replace('TLC: sum', 'TLA+/TLC: Custom.tla [-2..2]'))
  writeFileSync(join(file, '..', 'Custom.tla'), '---- MODULE Custom ----\nEXTENDS Integers\nExpected(a, b) == a + b\n====\n')
  assert.equal(run('verify', file).functions[0].model.samples, 25)
})

test('verify from the editor file directory locates tools at the Git root', {skip: !process.env.TEST_TLC}, () => {
  const env = {...process.env}
  delete env.TLA2TOOLS_JAR
  // Do not inherit the local Java path that Make adds to PATH.
  env.PATH = env.PATH.split(':').filter(dir => !dir.endsWith('/.tools/jre/Contents/Home/bin')).join(':')
  const file = join(process.cwd(), 'examples', 'sum.ts')
  const result = spawnSync('../dist/nooa', ['verify', '--json', file], {cwd: 'examples', env, encoding: 'utf8'})
  assert.equal(result.status, 0, result.stdout + result.stderr)
  const [f] = JSON.parse(result.stdout).functions
  assert.equal(f.model.status, 'passed')
  assert.equal(f.model.samples, 49)
})

test('a missing explicit JAR is a setup error even when the TypeScript cases pass', () => {
  const env = {...process.env, TLA2TOOLS_JAR: 'missing-jar-for-test.jar'}
  const result = spawnSync('../dist/nooa', ['verify', '--json', 'sum.ts'], {cwd:'examples', env, encoding:'utf8'})
  assert.equal(result.status, 1)
  const report = JSON.parse(result.stdout)
  assert.match(report.issues[0].message, /TLA2TOOLS_JAR/)
  assert.equal(report.functions[0].model.status, 'error')
  assert.ok(report.functions[0].cases.every(c => c.status === 'passed'))
})

test('the full report includes React, unit and API scenarios', () => {
  // CI has already run the entire suite with verify in this same job.
  const artifact = process.env.NOOA_CI_REPORT
  const report = artifact ? JSON.parse(readFileSync(artifact, 'utf8')) : run('test', 'examples', undefined, 0, '--all')
  const {functions} = report
  assert.equal(report.ok, true)
  if (artifact) {
    assert.equal(report.command, 'verify')
    assert.equal(report.revision, process.env.GITHUB_SHA)
    assert.equal(functions.find(f => f.name === 'loginStep').model.status, 'passed')
  }
  assert.ok(report.durationMs > 0)
  assert.ok(functions.every(f => f.durationMs >= 0 && f.durationMs <= report.durationMs))
  assert.ok(functions.flatMap(f => f.cases).every(c => c.status === 'passed'))
  const login = functions.find(f => f.component)
  assert.equal(login.name, 'Login')
  assert.equal(login.cases.length, 26)
  if (artifact) {
    assert.ok(report.coverage.lines.covered > 0)
    assert.ok(report.coverage.files.some(f => f.file === 'examples/login/Login.tsx' && f.lines.covered > 0))
  } else assert.ok(login.coverage.covered > 100 && login.coverage.covered <= login.coverage.total)
  assert.ok(login.cases.some(c => c.actual.includes('HTTP 429')))
  assert.ok(login.cases.some(c => c.actual.includes('axe · 0')))
  assert.ok(login.workers >= 1 && login.workers <= 16)
  assert.ok(login.setupMs > 0 && login.setupMs < login.durationMs)
  assert.ok(login.cases.every(c => c.durationMs > 0 && c.durationMs <= login.durationMs))
  if (!artifact) assert.equal(login.cases[0].steps, undefined)
  const view = functions.find(f => f.name === 'loginView')
  const flow = functions.find(f => f.name === 'loginFlow')
  assert.deepEqual(view.cases.map(c => c.actual), ['active','denied','blocked','error'])
  assert.deepEqual(flow.cases.map(c => c.actual), [401,200,401,401,429,200,401,401])
})

test('TLC catches a login transition missing from the handwritten cases', {skip: !process.env.TEST_TLC}, t => {
  const src = readFileSync('examples/login/policy.ts', 'utf8')
  const file = fixture(t, src.replace("if (event === 'timeout')", "if (state === 'last' && event === 'valid') return 'blocked'\n  if (event === 'timeout')"))
  const [f] = run('verify', file, undefined, 1).functions
  assert.ok(f.cases.every(c => c.status === 'passed'))
  assert.equal(f.model.samples, 20)
  assert.ok(f.model.durationMs > 0)
  assert.equal(f.model.status, 'failed')
  assert.match(f.model.log, /"last", "valid", "blocked"/)
})

const component = `/**
 * @nooa
 * Component: Greeting
 * Description: Simple React test.
 * Tests:
 *   render().expectVisible("Hello (world)")
 * Origin: ai
 * Alternatives: A separate spec.
 * Reason: Keep a small example inline.
 */
export function Greeting() {
  function unused() {
    console.log('never called')
  }
  return <button onClick={unused}>Hello (world)</button>
}`

test('static component review validates the DSL and does not execute fixtures', () => {
  const [f] = run('diagram','-',component.replace(' * Tests:', ' * Fixture: ./missing.ts\n * Tests:')).functions
  assert.equal(f.cases[0].line, 7)
  assert.equal(f.cases[0].steps[1].args[0], 'Hello (world)')
  assert.equal(f.durationMs, undefined)
  assert.equal(f.cases[0].durationMs, undefined)
  assert.equal(f.cases[0].status, undefined)
  assert.equal(f.coverage, undefined)
  assert.deepEqual(f.graph.outputs, ['expectVisible("Hello (world)")'])
  for (const bad of ['render()', 'click("Hi").repeat(3)', 'render().expectVisible(5)', 'eval("oops").expectAccessible()',
    'submit("user").expectAccessible()', 'hold("/api/login").expectAccessible()', 'release().expectAccessible()',
    'render().expectVisible(process.env.X)', 'render().expectVisible("x");alert(1)', 'advance(-1).expectAccessible()']) {
    run('scan', '-', component.replace('render().expectVisible("Hello (world)")',bad), 1)
  }
  for (const bad of ['Fixture: ../fixture.ts', 'Policy: /other.ts', 'TLC: login','Function: greeting(): int']) {
    run('scan','-',component.replace(' * Tests:', ' * ' + bad + '\n * Tests:'),1)
  }
  run('scan','-',component.replace('function Greeting()', 'function Other()'),1)
})

test('real browser catches a broken assertion and maps an unused handler to the TSX', t => {
  const dir = mkdtempSync(join(process.cwd(), 'dist', 'react-'))
  t.after(() => rmSync(dir, {recursive:true, force:true}))
  const file = join(dir, 'Greeting.tsx')
  writeFileSync(file, component.replace(' * Origin:', ' *   render().expectDisabled("Hello (world)")\n * Origin:'))
  const report = run('test', file, undefined, 1, '--e2e')
  const [f] = report.functions
  assert.deepEqual(f.cases.map(c => c.status), ['passed','failed'])
  assert.ok(f.cases[1].durationMs > 0)
  assert.equal(f.cases[1].failedStep, 2)
  assert.equal(report.issues[0].line, 7)
  assert.ok(f.coverage.missed.includes(14), JSON.stringify(f.coverage))
  assert.equal(f.coverage.total - f.coverage.covered, f.coverage.missed.length)
})

test('1,000 distinct arithmetic examples run in a single timed CLI batch', t => {
  const cases = Array.from({length:1000}, (_, i) => ' *   case(' + i + ', 1).expect(' + (i+1) + ')')
  const file = fixture(t, sum.replace(/ \*   case[\s\S]*?(?= \* Origin:)/, cases.join('\n') + '\n'))
  const start = performance.now()
  const report = run('test', file)
  t.diagnostic('1,000 sums with CLI startup and JSON parsing: ' + (performance.now() - start).toFixed(1) + ' ms')
  assert.ok(report.durationMs > 0)
  const [f] = report.functions
  assert.equal(f.cases.length, 1000)
  assert.ok(f.cases.every((c,i) => c.actual === i+1 && c.status === 'passed' && c.durationMs >= 0))
})

test('browser concurrency accepts a serial run and rejects invalid limits', t => {
  const dir = mkdtempSync(join(process.cwd(), 'dist', 'workers-'))
  t.after(() => rmSync(dir, {recursive:true, force:true}))
  const file = join(dir, 'Greeting.tsx')
  writeFileSync(file, component.replace(' * Origin:', ' *   render().expectEnabled("Hello (world)")\n * Origin:'))
  for (const limit of ['0','1','2','17','bad']) {
    const res = spawnSync('./dist/nooa', ['test','--e2e','--json',file], {
      encoding:'utf8', env:{...process.env, NOOA_WORKERS:limit}
    })
    const report = JSON.parse(res.stdout)
    if (limit === '1' || limit === '2') {
      assert.equal(res.status, 0, res.stdout)
      assert.equal(report.functions[0].workers, Number(limit))
      assert.deepEqual(report.functions[0].cases.map(c => c.actual), ['Hello (world)','Hello (world) ativo'])
    } else {
      assert.equal(res.status, 1)
      assert.match(report.issues[0].message, /NOOA_WORKERS/)
    }
  }
})

test('unit is the default and never opens a browser or loads other suites', t => {
  const dir = mkdtempSync(join(process.cwd(), 'dist', 'suites-'))
  t.after(() => rmSync(dir, {recursive:true, force:true}))
  writeFileSync(join(dir,'sum.ts'), sum)
  writeFileSync(join(dir,'browser.tsx'), component)
  writeFileSync(join(dir,'api.ts'), 'throw Error("integration loaded")\n' +
    sum.replace(' * Tests:', ' * Suite: integration\n * Tests:'))
  const report = run('test',dir)
  assert.equal(report.suite,'unit')
  assert.deepEqual(report.functions.map(f => f.suite), ['unit'])
  assert.deepEqual(report.availableSuites.sort(), ['e2e','integration','unit'])
  assert.equal(report.coverage,undefined)
  const api = run('test',dir,undefined,1,'--integration')
  assert.deepEqual(api.functions.map(f => f.suite), ['integration'])
  assert.match(api.issues[0].message,/integration loaded/)
  assert.match(run('test',dir,undefined,1,'--unit','--e2e').issues[0].message,/only one/)
  assert.match(run('test',join(dir,'sum.ts'),undefined,1,'--e2e').issues[0].message,/no @nooa cases/)
  run('scan','-',sum.replace(' * Tests:', ' * Suite: e2e\n * Tests:'),1)
  run('scan','-',component.replace(' * Tests:', ' * Suite: unit\n * Tests:'),1)
})

test('coverage counts untouched files, reports missed lines and excludes TLC samples', t => {
  const dir = mkdtempSync(join(process.cwd(), 'dist', 'metrics-'))
  t.after(() => rmSync(dir, {recursive:true, force:true}))
  const file = join(dir,'sum.ts')
  writeFileSync(file,sum.replace('=> a + b', '=> {\n  if (a === 2) return b + 2\n  return a + b\n}'))
  writeFileSync(join(dir,'never.ts'),'throw Error("do not import")\n')
  writeFileSync(join(dir,'types.d.ts'),'declare const foo: string')
  const {coverage} = run('test',dir,undefined,0,'--coverage')
  assert.equal(coverage.files.length,2)
  const untouched = coverage.files.find(f => f.file.endsWith('never.ts'))
  assert.deepEqual(untouched.missed,[1])
  assert.equal(untouched.lines.percent,0)
  assert.equal(untouched.functions.percent,null)
  assert.ok(coverage.branches.percent < 100)
  assert.equal(coverage.lines.total,coverage.files.reduce((n,f) => n+f.lines.total,0))
  if (process.env.TEST_TLC) {
    const verified = run('verify',dir,undefined,0,'--coverage')
    assert.equal(verified.functions[0].model.samples,49)
    assert.deepEqual(verified.coverage,coverage)
  }
})

test('browser coverage includes TSX handlers, reports failures and resets between suites', t => {
  const dir = mkdtempSync(join(process.cwd(), 'dist', 'cov-browser-'))
  t.after(() => rmSync(dir, {recursive:true, force:true}))
  const file = join(dir,'Greeting.tsx')
  writeFileSync(file,component)
  const first = run('test',file,undefined,0,'--e2e','--coverage')
  assert.equal(first.functions[0].suite, 'e2e')
  assert.ok(first.coverage.files[0].missed.includes(13))
  assert.ok(first.coverage.functions.percent < 100)
  writeFileSync(file,component.replace('render().expectVisible("Hello (world)")',
    'click("Hello (world)").reload().expectDisabled("Hello (world)")'))
  const second = run('test',file,undefined,1,'--coverage','--e2e')
  assert.equal(second.functions[0].cases[0].status,'failed')
  assert.equal(second.coverage.functions.percent,100)
  assert.ok(!second.coverage.files[0].missed.includes(13))
})
