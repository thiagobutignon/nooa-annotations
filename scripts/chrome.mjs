// Isolated Chromium profile, synthetic PR, no request to a real repository.
import { chromium } from 'playwright-core'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'

const ext = resolve(process.env.NOOA_CHROME_DIR ?? 'extensions/chrome')
const editorDir = resolve(process.env.NOOA_VSCODE_DIR ?? 'extensions/vscode')
const cli = resolve(editorDir, 'bin', process.platform === 'win32' ? 'nooa.exe' : 'nooa')
const context = await chromium.launchPersistentContext('', {
  executablePath: process.env.CHROME_BIN,
  channel: 'chromium', headless: true,
  args: ['--disable-extensions-except=' + ext, '--load-extension=' + ext]
})
try {
  const sw = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker', {timeout: 10000})
  const id = new URL(sw.url()).hostname
  const panel = await context.newPage()
  panel.on('pageerror', e => console.error(e.message))
  const pr = 'https://github.com/example/demo/pull/16'
  const file = readFileSync('examples/phone.ts', 'utf8').trimEnd().split('\n')
  const diff = ['diff --git a/phone.ts b/phone.ts', '--- /dev/null', '+++ b/phone.ts',
    '@@ -0,0 +1,' + file.length + ' @@', ...file.map(line => '+' + line)].join('\n')
  await context.route(pr + '.diff', route => route.fulfill({body: diff, contentType: 'text/plain'}))
  await context.route(pr + '/files', route => route.fulfill({body: '<title>Fixture</title>', contentType: 'text/html'}))
  await panel.setViewportSize({width: 380, height: 1050})
  await panel.goto('chrome-extension://' + id + '/panel.html')
  const github = await context.newPage()
  await github.goto(pr + '/files')
  await github.bringToFront()
  await panel.evaluate(() => document.querySelector('#refresh').click())
  try {
    await panel.waitForSelector('article h2', {timeout: 6000})
  } catch (err) {
    console.error(await panel.locator('body').innerText())
    throw err
  }
  assert.equal(await panel.locator('h2').innerText(), 'isUSPhone')
  assert.equal(await panel.locator('tbody tr').count(), 5)
  assert.equal(await panel.locator('.actions button').count(), 0)
  assert.match(await panel.locator('article').innerText(), /libphonenumber-js/)
  assert.equal(await panel.evaluate(() => document.body.scrollWidth <= innerWidth), true)
  if (process.env.SCREENSHOT) await panel.screenshot({path: process.env.SCREENSHOT, fullPage:true})
  assert.equal(await panel.locator('.graph svg .input').count(), 5)
  assert.equal(await panel.locator('.graph svg .result').count(), 2)
  await panel.locator('.graph .input').nth(2).evaluate(el => el.dispatchEvent(new MouseEvent('click')))
  assert.equal(await panel.locator('.graph .result.active text').textContent(), 'false')
  assert.match(await panel.locator('.graph output').innerText(), /416/)
  await panel.evaluate(diff => {
    document.querySelector('textarea').value = diff
    document.querySelector('#paste').click()
  },diff.replace('Regex local', '<img src=x>'))
  await panel.getByText(/<img src=x>/).waitFor({timeout: 3000})
  assert.equal(await panel.locator('img').count(), 0)
  const tsx = readFileSync('examples/login/Login.tsx', 'utf8').trimEnd().split('\n')
  const reactDiff = ['diff --git a/Login.tsx b/Login.tsx', '--- /dev/null', '+++ b/Login.tsx',
    '@@ -0,0 +1,' + tsx.length + ' @@', ...tsx.map(line => '+' + line)].join('\n')
  await panel.evaluate(value => {
    document.querySelector('textarea').value = value
    document.querySelector('#paste').click()
  }, reactDiff)
  await panel.getByRole('heading', {name:'loginView'}).waitFor({timeout:3000})
  assert.equal(await panel.locator('.graph .input').count(), 4)
  assert.equal(await panel.locator('.choices button').count(), 26)
  await panel.locator('.choices button').nth(15).evaluate(el => el.click())
  assert.match(await panel.locator('.timeline').innerText(), /E-mail ou senha incorretos/)
  assert.equal(await panel.locator('.coverage').count(), 0)
  assert.equal(await panel.evaluate(() => document.body.scrollWidth <= innerWidth), true)
  const dataTSX = JSON.parse(execFileSync(cli, ['scan','--json','--graph','examples/login/Login.tsx']))
  dataTSX.functions[0].file = 'C:\\Meu projeto\\Login.tsx'
  const component = dataTSX.functions.find(f => f.component)
  assert.equal(await panel.locator('.elapsed').count(), 0)
  dataTSX.durationMs = 4321
  component.durationMs = 4000
  component.workers = 4
  component.setupMs = 700
  component.cases[0].durationMs = 1234
  component.cases[2].durationMs = 765
  component.cases[2].status = 'failed'
  component.cases[2].failedStep = 2
  component.cases[2].error = 'Simulação de erro'
  component.coverage = {covered: 5, total: 6, missed: [42]}
  const buffer = Buffer.from(JSON.stringify({...dataTSX, command:'test', trusted:true}))
  await panel.locator('#report').setInputFiles({name:'report.json', mimeType:'application/json', buffer})
  await panel.locator('.timeline .failed').waitFor({timeout:3000})
  assert.match(await panel.locator('article .path').first().innerText(), /^Login\.tsx · L/)
  assert.match(await panel.locator('.coverage').innerText(), /5\/6.+[\s\S]*L42/)
  assert.match(await panel.locator('#status').innerText(), /Relatório importado/)
  assert.match(await panel.locator('.summary').innerText(), /Total 4,32 s/)
  assert.match(await panel.locator('.scenarios output').innerText(), /765 ms/)
  await panel.locator('.slowest button').first().evaluate(el => el.click())
  assert.match(await panel.locator('.scenarios output').innerText(), /1,23 s/)
  assert.equal(await panel.evaluate(() => document.body.scrollWidth <= innerWidth), true)
  assert.equal(await panel.locator('.actions button').count(), 0)
  const measured = execFileSync(cli, ['test','--coverage','--json','--graph','examples/sum.ts'])
  await panel.locator('#report').setInputFiles({name:'measured.json', mimeType:'application/json', buffer:measured})
  await panel.locator('.metric-grid').waitFor({timeout:3000})
  assert.equal(await panel.locator('.metric-grid strong').count(), 4)
  assert.equal(await panel.locator('.metric-grid strong').first().innerText(), '100%')
  assert.match(await panel.locator('.metrics details').innerText(), /sum.ts/)
  assert.match(await panel.locator('.suite-results').innerText(), /Unitários · 3\/3/)
  assert.equal(await panel.evaluate(() => document.body.scrollWidth <= innerWidth), true)
  // Exercise the VS Code webview's static bootstrap with a real CLI payload.
  const data = execFileSync(cli, ['scan','--json','--graph','examples/sum.ts'])
  const editor = await context.newPage()
  await editor.setViewportSize({width: 510, height: 900})
  const payload = Buffer.from(JSON.stringify({...JSON.parse(data), trusted: true})).toString('base64')
  await editor.setContent('<main data-report="' + payload + '"></main>')
  await editor.evaluate(() => {
    window.actions = []
    window.acquireVsCodeApi = () => ({postMessage: action => window.actions.push(action)})
  })
  await editor.addStyleTag({path:resolve(editorDir, 'ui/ui.css')})
  await editor.addScriptTag({path:resolve(editorDir, 'ui/ui.js')})
  assert.equal(await editor.locator('.model text').textContent(), 'TLC · 49')
  await editor.locator('.actions .unit').click()
  await editor.evaluate(() => window.postMessage({type:'progress', ms:1250}, '*'))
  await editor.getByText('Executando · 1,25 s').waitFor({timeout: 2000})
  assert.ok(await editor.locator('.actions .verify').isDisabled())
  await editor.evaluate(() => window.postMessage({type:'progress'}, '*'))
  await editor.locator('.measure input').check()
  await editor.locator('.actions .verify').click()
  assert.deepEqual(await editor.evaluate(() => window.actions), [{action:'unit',coverage:false},{action:'verify',coverage:true}])
  await editor.locator('.input').nth(1).press('Enter')
  assert.equal(await editor.locator('output').innerText(), 'sum(-3,3) → 0')
  assert.equal(await editor.locator('.result.active text').textContent(), '0')
  if (process.env.SUM_SCREENSHOT) await editor.screenshot({path: process.env.SUM_SCREENSHOT, fullPage:true})
  console.log('Chrome extension: WASM, PR fetch, manual diff and safe rendering passed')
} finally {
  await context.close()
}
