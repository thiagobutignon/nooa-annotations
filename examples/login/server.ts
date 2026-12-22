import { serve } from '@hono/node-server'
import { serveStatic } from '@hono/node-server/serve-static'
import { createAuth } from './api.ts'

const hostname = '127.0.0.1'
const port = Number(process.env.NOOA_LOGIN_PORT || 4173)
const origin = 'http://' + hostname + ':' + port
const app = createAuth(origin)
app.use('*', serveStatic({ root: './dist/login' }))
serve({
  hostname, port,
  fetch: async request => {
    if (request.headers.get('host') !== hostname + ':' + port) return new Response(null, {status: 403})
    const response = await app.fetch(request)
    response.headers.set('Content-Security-Policy', "default-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'")
    response.headers.set('X-Content-Type-Options', 'nosniff')
    return response
  }
}, () => console.log('NOOA · ' + origin))
