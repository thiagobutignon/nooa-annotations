// Isolated Chromium profile, synthetic PR, no request to a real repository.
import { chromium } from 'playwright-core'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'

const ext = resolve('extensions/chrome')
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
  assert.match(await panel.locator('article').innerText(), /libphonenumber-js/)
  assert.equal(await panel.evaluate(() => document.body.scrollWidth <= innerWidth), true)
  if (process.env.SCREENSHOT) await panel.screenshot({path: process.env.SCREENSHOT, fullPage:true})
  await panel.evaluate(diff => {
    document.querySelector('textarea').value = diff
    document.querySelector('#paste').click()
  },diff.replace('Regex local', '<img src=x>'))
  await panel.getByText(/<img src=x>/).waitFor({timeout: 3000})
  assert.equal(await panel.locator('img').count(), 0)
  console.log('Chrome extension: WASM, PR fetch, manual diff and safe rendering passed')
} finally {
  await context.close()
}
