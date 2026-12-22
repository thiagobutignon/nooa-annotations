import { randomBytes } from 'node:crypto'
import { createAuth } from './api.ts'

/**
 * @nooa
 * Function: loginFlow(scenario: string): int
 * Suite: integration
 * Description: Exercita as rotas HTTP com credenciais efêmeras e devolve apenas o status da resposta final.
 * Tests:
 *   case("anonymous").expect(401)
 *   case("session").expect(200)
 *   case("wrong").expect(401)
 *   case("unknown").expect(401)
 *   case("locked").expect(429)
 *   case("recovered").expect(200)
 *   case("logout").expect(401)
 *   case("expired").expect(401)
 * Origin: ai
 * Alternatives: Mock do fetch ou chamadas HTTP em memória com Hono.
 * Reason: Cada caso passa pelas mesmas rotas que o React. Usar um relógio controlado permite testar expiração sem esperas.
 * Source: https://hono.dev/docs/guides/testing
 */
export async function loginFlow(scenario: string): Promise<number> {
  let clock = Date.now()
  const origin = 'http://localhost'
  const app = createAuth(origin, () => clock)
  const user = {email: 'demo@example.test', password: randomBytes(24).toString('hex')}
  const post = (path: string, body = user, cookie = '') => app.request(origin + '/api/' + path, {
    method: 'POST', body: JSON.stringify(body), headers: {origin, cookie, 'Content-Type': 'application/json'}
  })
  const session = (cookie: string) => app.request(origin + '/api/session', { headers: {cookie} })
  if (scenario === 'anonymous') return (await session('')).status
  if (scenario === 'unknown') return (await post('login')).status
  if ((await post('register')).status !== 201) throw Error('Cadastro falhou')
  const wrong = () => post('login', {...user, password: randomBytes(16).toString('hex')})
  if (scenario === 'wrong') return (await wrong()).status
  if (scenario === 'locked' || scenario === 'recovered') {
    for (const status of [401,401,429]) {
      if ((await wrong()).status !== status) throw Error('Transição de bloqueio incorreta')
    }
    if (scenario === 'locked') return (await post('login')).status
    clock += 30_000
  }
  const login = await post('login')
  const cookie = login.headers.get('set-cookie')?.split(';')[0]
  if (login.status !== 200 || !cookie) throw Error('Sessão ausente')
  if (scenario === 'logout') await post('logout', user, cookie)
  if (scenario === 'expired') clock += 900_000
  return (await session(cookie)).status
}
