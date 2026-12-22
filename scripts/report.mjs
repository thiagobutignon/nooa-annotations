// Publish only the structured CLI report, never browser traces or credentials.
import {writeFileSync, appendFileSync, readFileSync} from 'node:fs'
import {spawnSync} from 'node:child_process'

import {relative} from 'node:path'
import istanbul from 'istanbul-lib-coverage'
import {summarizeCoverage} from '../cmd/nooa/coverage.mjs'

const suites = ['unit', 'integration', 'e2e']
const mode = process.argv[2] ?? 'all'
const raw = suite => 'dist/istanbul-' + suite + '.json'
const part = suite => 'dist/nooa-' + suite + '.json'
const read = file => JSON.parse(readFileSync(file, 'utf8'))

function execute(suite) {
  const command = suite === 'unit' || suite === 'all' ? 'verify' : 'test'
  const run = spawnSync('./dist/nooa', [command, '--' + suite, '--coverage','--json','--graph','examples'], {
    encoding:'utf8', stdio:['ignore','pipe','inherit'], maxBuffer: 8*1024*1024,
    env:{...process.env, NOOA_ISTANBUL_FILE:raw(suite)}
  })
  if (run.error) throw run.error
  const report = JSON.parse(run.stdout)
  report.revision = process.env.GITHUB_SHA
  report.repository = process.env.GITHUB_REPOSITORY
  report.ok = report.ok && run.status === 0
  return report
}

function combine() {
  const map = istanbul.createCoverageMap({})
  const reports = suites.map(suite => {
    const r = read(part(suite))
    if (r.suite !== suite || r.revision !== process.env.GITHUB_SHA) throw Error('Unexpected report for ' + suite)
    map.merge(read(raw(suite)))
    return r
  })
  return {
    command:'verify', suite:'all', availableSuites:suites, revision:process.env.GITHUB_SHA,
    repository:process.env.GITHUB_REPOSITORY, ok:reports.every(r => r.ok),
    durationMs:reports.reduce((sum,r) => sum + r.durationMs, 0),
    functions:reports.flatMap(r => r.functions), issues:reports.flatMap(r => r.issues),
    coverage:summarizeCoverage(map, file => relative(process.cwd(),file))
  }
}

if (![...suites, 'all', 'merge'].includes(mode)) throw Error('Unknown test suite')
const report = mode === 'merge' ? combine() : execute(mode)
const combined = mode === 'all' || mode === 'merge'
writeFileSync(combined ? 'dist/nooa-report.json' : part(mode), JSON.stringify(report))
const metric = value => value?.total ? value.percent + '% (' + value.covered + '/' + value.total + ')' : '—'
const time = ms => !Number.isFinite(ms) ? '—' : ms >= 1000 ? (ms/1000).toFixed(2) + ' s' : ms.toFixed(2) + ' ms'
const rows = ['## NOOA · ' + report.suite + ' · ' + time(report.durationMs), '']
if (report.coverage) {
  const c = report.coverage
  rows.push('Linhas ' + metric(c.lines) + ' · Funções ' + metric(c.functions) +
    ' · Ramos ' + metric(c.branches) + ' · Instruções ' + metric(c.statements), '')
}
rows.push(
  '| Contrato | Casos aprovados | Execução | Suíte | Pares TLC verificados | Tempo TLC |',
  '| --- | ---: | ---: | ---: | ---: | ---: |')
const slowest = []
for (const f of report.functions) {
  const passed = f.cases.filter(c => c.status === 'passed').length
  const tlc = f.model?.status === 'passed' ? f.model.samples : f.model?.status || '—'
  rows.push(`| ${f.name} | ${passed}/${f.cases.length} | ${time(f.durationMs)} | ${f.suite} | ${tlc} | ${time(f.model?.durationMs)} |`)
  f.cases.forEach((c,i) => {
    if (Number.isFinite(c.durationMs)) slowest.push({name:f.name, n:i+1, line:c.line ?? f.line, ms:c.durationMs})
  })
}
if (slowest.length) {
  rows.push('', '### Casos mais demorados', '')
  for (const c of slowest.sort((a,b) => b.ms - a.ms).slice(0,5)) {
    rows.push(`- ${c.name} #${c.n} · L${c.line} · ${time(c.ms)}`)
  }
}
if (report.issues.length) rows.push('', report.issues.length + ' problemas. Consulte o artefato nooa-report.')
const summary = rows.join('\n') + '\n'
console.log(summary)
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary)
process.exitCode = report.ok ? 0 : 1
