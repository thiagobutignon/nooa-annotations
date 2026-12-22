// Publish only the structured CLI report, never browser traces or credentials.
import {writeFileSync, appendFileSync} from 'node:fs'
import {spawnSync} from 'node:child_process'

const path = 'dist/nooa-report.json'
const run = spawnSync('./dist/nooa', ['verify','--json','--graph','examples'], {
  encoding:'utf8', stdio:['ignore','pipe','inherit'], maxBuffer: 8*1024*1024
})
if (run.error) throw run.error
const report = JSON.parse(run.stdout)
report.revision = process.env.GITHUB_SHA
report.repository = process.env.GITHUB_REPOSITORY
writeFileSync(path, JSON.stringify(report))
const time = ms => !Number.isFinite(ms) ? '—' : ms >= 1000 ? (ms/1000).toFixed(2) + ' s' : ms.toFixed(2) + ' ms'
const rows = ['## NOOA · ' + time(report.durationMs), '',
  '| Contrato | Casos aprovados | Execução | Linhas V8 mapeadas | Pares TLC verificados | Tempo TLC |',
  '| --- | ---: | ---: | ---: | ---: | ---: |']
const slowest = []
for (const f of report.functions) {
  const passed = f.cases.filter(c => c.status === 'passed').length
  const cov = f.coverage
  const tlc = f.model?.status === 'passed' ? f.model.samples : f.model?.status || '—'
  rows.push(`| ${f.name} | ${passed}/${f.cases.length} | ${time(f.durationMs)} | ${cov ? cov.covered + '/' + cov.total : '—'} | ${tlc} | ${time(f.model?.durationMs)} |`)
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
process.exitCode = run.status ?? 1
