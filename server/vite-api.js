// Runs the Star Cards API inside the Vite dev server (local use).
// Secrets are read from .env.local and never sent to the browser.
import { readFile } from 'node:fs/promises'
import { handleApi } from './api.js'

const STARS = new URL('../src/data/stars.json', import.meta.url)

export function apiPlugin(env) {
  return {
    name: 'star-cards-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.url.startsWith('/api/')) return next()
        let raw = ''
        for await (const chunk of req) raw += chunk
        const request = new Request(`http://localhost${req.url}`, {
          method: req.method,
          headers: req.headers,
          body: ['GET', 'HEAD'].includes(req.method) ? undefined : raw,
        })
        const stars = JSON.parse(await readFile(STARS, 'utf8'))
        const response = await handleApi(request, env, stars)
        res.statusCode = response.status
        response.headers.forEach((v, k) => res.setHeader(k, v))
        res.end(await response.text())
      })
    },
  }
}
