// Cloudflare Worker: the online Star Cards API (keeps the Gemini key + password secret).
// Secrets are set with `npx wrangler secret put GEMINI_API_KEY` / `STAR_CARDS_PASSWORD`.
import { handleApi } from '../server/api.js'
import stars from '../src/data/stars.json'

export default {
  fetch: (request, env) => handleApi(request, env, stars),
}
