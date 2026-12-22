// Exercise the browser against the actual loopback server with fresh, disposable data.
import {chromium} from 'playwright-core'
import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'

const browser = await chromium.launch({executablePath: process.env.CHROME_BIN})
try {
  const page = await browser.newPage({viewport:{width:1320,height:860}})
  const errors = []
  page.on('pageerror', e => errors.push(e.name))
  page.setDefaultTimeout(6000)
  const button = name => page.getByRole('button', {name, exact:true})
  const heading = name => page.getByRole('heading',{name}).waitFor()
  const email = randomUUID() + '@example.test'
  const password = randomUUID()
  await page.goto('http://127.0.0.1:' + (process.env.NOOA_LOGIN_PORT || 4173))
  await heading('Boas-vindas!')
  await page.evaluate(() => document.fonts.ready)
  if (process.env.LOGIN_SHOT) await page.screenshot({path: process.env.LOGIN_SHOT, fullPage:true})
  await button('Entrar com conta de teste').click()
  await heading('Você entrou!')
  await page.reload()
  await heading('Você entrou!')
  assert.ok((await page.context().cookies()).some(c => c.name === 'nooa_session' && c.httpOnly && c.sameSite === 'Strict'))
  await button('Sair da conta').click()
  await heading('Boas-vindas!')
  await page.reload()
  await heading('Boas-vindas!')
  await page.setViewportSize({width:375,height:812})
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),true)
  await button('Criar conta').click()
  await page.locator('#email').fill(email)
  await page.locator('#password').fill(password)
  await button('Criar conta e entrar').click()
  await heading('Você entrou!')
  await button('Sair da conta').click()
  await page.locator('#email').fill(email)
  await page.locator('#password').fill(password)
  await button('Entrar').click()
  await heading('Você entrou!')
  await button('Sair da conta').click()
  await page.locator('#email').fill(email)
  await page.locator('#password').fill(randomUUID())
  for (const status of [401,401,429]) {
    const wait = page.waitForResponse(r => r.url().endsWith('/api/login'))
    await button('Entrar').click()
    assert.equal((await wait).status(), status)
  }
  await page.getByText(/Muitas tentativas/).waitFor()
  assert.ok(await button('Entrar').isDisabled())
  assert.deepEqual(errors,[])
  console.log('React: demo, reload, logout, mobile registration, login and lockout passed')
} finally {
  await browser.close()
}
