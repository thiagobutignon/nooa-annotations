import {randomUUID} from 'node:crypto'
import {getRequestListener} from '@hono/node-server'
import type {Page} from 'playwright-core'
import {createAuth} from './api.ts'

export const style = './style.css'

// The browser and API share a disposable account and time offset per scenario.
export function setup(origin: string) {
  let offset = 0
  const api = createAuth(origin, () => Date.now() + offset)
  const account = {email: randomUUID() + '@example.test', password: randomUUID()}
  let registered = false
  return {
    handle: getRequestListener(api.fetch),
    advance(ms: number) { offset += ms },
    async ready(page: Page) {
      await page.getByRole('button', {name:'Aguarde…'}).waitFor({state:'hidden'})
      await page.getByRole('heading').waitFor()
    },
    async submit(page: Page, profile: string) {
      if (!['validUser','invalidUser','newUser','shortPassword','missingPassword','badEmail'].includes(profile)) {
        throw Error('Perfil desconhecido')
      }
      if (!registered && (profile === 'validUser' || profile === 'invalidUser')) {
        const res = await page.request.post(origin + '/api/register', {headers:{origin}, data:account})
        if (res.status() !== 201) throw Error('Falha ao preparar conta')
        registered = true
      }
      const password = profile === 'invalidUser' ? randomUUID() :
        profile === 'shortPassword' ? account.password.slice(0,5) :
        profile === 'missingPassword' ? '' : account.password
      await page.getByLabel('E-mail', {exact:true}).fill(profile === 'badEmail' ? 'invalido' : account.email)
      await page.getByLabel('Senha', {exact:true}).fill(password)
      await page.locator('form').getByRole('button', {name:/^(Entrar|Criar conta e entrar)$/}).click()
    }
  }
}
