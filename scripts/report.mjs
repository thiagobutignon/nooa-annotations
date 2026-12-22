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
const rows = ['## NOOA', '', '| Contrato | Casos aprovados | Linhas V8 mapeadas | Pares TLC verificados |',
  '| --- | ---: | ---: | ---: |']
for (const f of report.functions) {
  const passed = f.cases.filter(c => c.status === 'passed').length
  const cov = f.coverage
  const tlc = f.model?.status === 'passed' ? f.model.samples : f.model?.status || '—'
  rows.push(`| ${f.name} | ${passed}/${f.cases.length} | ${cov ? cov.covered + '/' + cov.total : '—'} | ${tlc} |`)
}
if (report.issues.length) rows.push('', report.issues.length + ' problemas. Consulte o artefato nooa-report.')
const summary = rows.join('\n') + '\n'
console.log(summary)
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary)
process.exitCode = run.status ?? 1
