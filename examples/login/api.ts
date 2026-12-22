import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { Hono } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import { bodyLimit } from 'hono/body-limit'
import { loginStep } from './policy.ts'

const cookie = 'nooa_session'
const lifetime = 15 * 60
const cooldown = 30_000
type Account = { salt: Buffer, digest: Buffer }
type Attempt = { state: string, until: number }
type Session = { email: string, expires: number }

function derive(password: string, salt: Buffer) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, 32, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 },
      (error, key) => error ? reject(error) : resolve(key))
  })
}

// The demo stores only ephemeral records. Each NOOA scenario gets an isolated instance.
export function createAuth(origin: string, now = Date.now) {
  const app = new Hono()
  const accounts = new Map<string, Account>()
  const attempts = new Map<string, Attempt>()
  const sessions = new Map<string, Session>()
  const dummy = { salt: randomBytes(16), digest: randomBytes(32) }
  const options = { httpOnly: true, sameSite: 'Strict' as const, path: '/api', secure: origin.startsWith('https:') }

  app.use('/api/*', bodyLimit({ maxSize: 4096 }))
  app.use('/api/*', async (c, next) => {
    c.header('Cache-Control', 'no-store')
    if (c.req.method !== 'GET' && (c.req.header('origin') !== origin ||
        c.req.header('content-type')?.split(';')[0] !== 'application/json')) {
      return c.json({ error: 'forbidden' }, 403)
    }
    for (const [key, session] of sessions) {
      if (session.expires <= now()) sessions.delete(key)
    }
    for (const [email, attempt] of attempts) {
      if (attempt.until <= now()) attempts.delete(email)
    }
    await next()
  })

  app.get('/api/session', c => {
    const session = sessions.get(getCookie(c, cookie) ?? '')
    if (!session) return c.json({ error: 'unauthorized' }, 401)
    return c.json(session)
  })

  app.post('/api/logout', c => {
    sessions.delete(getCookie(c, cookie) ?? '')
    deleteCookie(c, cookie, options)
    return c.body(null, 204)
  })

  app.post('/api/:action', async c => {
    const action = c.req.param('action')
    if (action !== 'register' && action !== 'login') return c.notFound()
    const data = await c.req.json<{email?: unknown, password?: unknown}>().catch(() => null)
    const email = typeof data?.email === 'string' ? data.email.trim().toLowerCase() : ''
    const password = data?.password
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
        typeof password !== 'string' || !password || password.length > 128) {
      return c.json({ error: 'invalid' }, 400)
    }
    if (action === 'register') {
      if (password.length < 15) return c.json({ error: 'short' }, 400)
      const salt = randomBytes(16)
      const digest = await derive(password, salt)
      if (accounts.has(email)) return c.json({ error: 'unavailable' }, 409)
      accounts.set(email, { salt, digest })
      return c.body(null, 201)
    }

    const account = accounts.get(email)
    const {salt, digest} = account ?? dummy
    const matched = timingSafeEqual(await derive(password, salt), digest) && !!account
    // Re-read after the asynchronous KDF so simultaneous failures cannot lose increments.
    const current = attempts.get(email)
    const state = !current ? 'ready' : current.until <= now() ? loginStep(current.state, 'timeout') : current.state
    const next = loginStep(state, matched ? 'valid' : 'invalid')
    if (next === 'blocked') {
      const until = current && state === 'blocked' ? current.until : now() + cooldown
      attempts.set(email, { state: next, until })
      c.header('Retry-After', String(Math.ceil((until - now()) / 1000)))
      return c.json({ error: 'blocked', until }, 429)
    }
    if (next !== 'active' || !matched) {
      attempts.set(email, { state: next, until: now() + 300_000 })
      return c.json({ error: 'denied' }, 401)
    }

    attempts.delete(email)
    sessions.delete(getCookie(c, cookie) ?? '')
    const token = randomBytes(32).toString('base64url')
    const session = { email, expires: now() + lifetime * 1000 }
    sessions.set(token, session)
    setCookie(c, cookie, token, { ...options, maxAge: lifetime })
    return c.json(session)
  })
  return app
}
