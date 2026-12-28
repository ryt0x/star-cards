// Runs the Star Cards API inside the Vite dev server (local use).
// Secrets are read from .env.local and never sent to the browser.
import { execFile } from "node:child_process"
import { fileURLToPath } from "node:url"
import { readFile, stat } from 'node:fs/promises'
import { handleApi } from './api.js'

const STARS = new URL('../src/data/stars.json', import.meta.url)

export function apiPlugin(env) {
  return {
    name: 'star-cards-api',
    configureServer(server) {
      // Schedule from the last successful write, including across dev server restarts.
      const day = 86400000
      const script = fileURLToPath(new URL('../scripts/scrape.mjs', import.meta.url))
      let timer
      let closed = false
      function schedule(delay) {
        if (closed) return
        timer = setTimeout(() => {
          execFile(process.execPath, [script], { timeout: 60000 }, (error, stdout) => {
            if (error) console.warn('Catalog refresh failed. Retrying in one hour.', error.message)
            else console.log(stdout.trim())
            schedule(error ? 3600000 : day)
          })
        }, delay)
        timer.unref()
      }
      stat(STARS).then(({ mtimeMs }) => schedule(Math.max(0, mtimeMs + day - Date.now())), () => schedule(0))
      server.httpServer?.once('close', () => {
        closed = true
        clearTimeout(timer)
      })

      server.middlewares.use(async (req, res, next) => {
        if (!req.url.startsWith('/api/')) return next()
        let raw = ''
        for await (const chunk of req) raw += chunk
        const controller = new AbortController()
        res.once("close", () => { if (!res.writableEnded) controller.abort() })
        const request = new Request(`http://localhost${req.url}`, {
          method: req.method,
          signal: controller.signal,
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
