import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const sum = readFileSync('examples/sum.ts', 'utf8')
const phone = readFileSync('examples/phone.ts', 'utf8')

function run(cmd, target, input, status = 0) {
  const result = spawnSync('./dist/nooa', [cmd, '--json', target], { input, encoding: 'utf8' })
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
  const report = run('test', 'examples')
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

test('React TSX runs in the same Node batch as the API scenarios', () => {
  const {functions} = run('test', 'examples/login')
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
  assert.equal(f.model.status, 'failed')
  assert.match(f.model.log, /"last", "valid", "blocked"/)
})
