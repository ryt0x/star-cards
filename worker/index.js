// Cloudflare Worker: the online Star Cards API (keeps the Gemini key + password secret).
// Secrets are set with `npx wrangler secret put GEMINI_API_KEY` / `STAR_CARDS_PASSWORD`.
import { handleApi } from '../server/api.js'
import stars from '../src/data/stars.json'

let published
let nextCheck = 0

async function catalog() {
  if (Date.now() >= nextCheck) {
    try {
      const response = await fetch('https://ryt0x.github.io/star-cards/catalog.json', {
        signal: AbortSignal.timeout(4000),
      })
      const data = await response.json()
      if (!response.ok || !data.sirius || Object.keys(data).length < 650) throw new Error('Invalid snapshot')
      published = data
      nextCheck = Date.now() + 3600000
    } catch {
      nextCheck = Date.now() + 60000
    }
  }
  return published || stars
}

export default {
  fetch: (request, env) => handleApi(request, env, stars, catalog),
}
