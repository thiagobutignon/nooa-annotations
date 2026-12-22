import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync, mkdtempSync, rmSync, cpSync } from 'node:fs'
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
  cpSync('examples/models', join(dir, 'models'), {recursive: true})
  return file
}

test('scan, diagram and execution share one contract', () => {
  const {functions} = run('scan', '-', sum + phone)
  assert.equal(functions.length, 2)
  assert.ok(!functions[0].cases[0].status)
  assert.equal(functions[1].importVisible, true)
  assert.equal(run('scan', '-', phone.slice(phone.indexOf('/**'))).functions[0].importVisible, false)
  assert.equal(functions[1].cases[0].args[0], '(213) 373-4253')
  assert.match(run('diagram', 'examples').diagram, /TLC models\/Sum.tla/)
  const report = run('test', 'examples')
  assert.ok(report.functions.flatMap(f => f.cases).every(c => c.status === 'passed'))
  assert.equal(report.functions[0].cases[2].actual, false)
})

test('invalid signatures, values, domains and missing reasoning fail closed', () => {
  for (const source of [
    sum.replace('const sum', 'const subtract'),
    sum.replace('b: number', 'c: number'),
    sum.replace('case(1, 1)', 'case(1, "1")'),
    sum.replace('case(1, 1)', 'case(1)'),
    sum.replace('expect(2)', 'expect(1.5)'),
    sum.replace('[-3..3]', '[-300..300]'),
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
