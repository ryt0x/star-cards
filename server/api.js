import { research } from './research.js'
import { readNames, fetchPage, NAMES_URL } from './catalog.js'

// Cache successful reads briefly. Never share an in-flight request across Worker requests.
let recentNames
let expires = 0
async function findStar(key, stars) {
  if (Object.hasOwn(stars, key)) return stars[key]
  if (Date.now() >= expires) {
    recentNames = readNames(await fetchPage(NAMES_URL))
    expires = Date.now() + 60000
  }
  return Object.hasOwn(recentNames, key) ? recentNames[key] : null
}

// Star Cards API, written with standard web APIs (fetch, Request, Response, crypto.subtle)
// so the same code runs in the Cloudflare Worker (production) and the Vite dev server (local).
//
//   POST /api/login     { password }         → { token }
//   POST /api/describe  { name, missing[] }  → { nativeName, etymology, astrophysics, estimates }
//                       (needs header  Authorization: Bearer <token>)
//
// Secrets come from `env`: GEMINI_API_KEY, STAR_CARDS_PASSWORD, optional GEMINI_MODEL, ALLOWED_ORIGINS.

const GEMINI = 'https://generativelanguage.googleapis.com/v1beta'
const DEFAULT_MODEL = 'gemini-3.8-flash'

export const starKey = (name) => name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim()

// Table cells the AI may fill in when the scraped data has no value (order = card table rows).
export const TABLE_KEYS = ['constellation', 'hipparcos', 'vmag', 'spectral', 'mass', 'radius', 'temperature', 'distance']
const ESTIMATE_HINTS = {
  constellation: 'constellation full name, e.g. "Orion"',
  hipparcos: 'Hipparcos catalogue number, formatted "HIP 27989"',
  vmag: 'apparent visual magnitude, e.g. "4.67"',
  spectral: 'spectral type, e.g. "B3V"',
  mass: 'mass in solar masses, formatted "2.1 M☉"',
  radius: 'radius in solar radii, formatted "4.8 R☉"',
  temperature: 'effective surface temperature, formatted "9,600 K"',
  distance: 'distance from the Sun, formatted "370 ly"',
}

function buildPrompt(star, missing = []) {
  const facts = [
    ['Name', star.name],
    ['Bayer / other designation', star.bayer],
    ['Catalog designation', star.designation],
    ['Hipparcos number', star.hip && `HIP ${star.hip}`],
    ['Constellation', star.constellation],
    ['Apparent magnitude (V)', star.vmag],
    ['Spectral type', star.spectral],
    ['Radius (solar radii)', star.radius],
    ['Luminosity (solar luminosities)', star.luminosity],
    ['Distance (light-years)', star.distance],
    ['Language of the name', star.language],
    ['Date the IAU adopted the name', star.adopted],
  ].filter(([, v]) => v !== '' && v != null)

  return `You write the text for an IAU Working Group on Star Names (WGSN) style star info card.
Also return "nativeName": the star's name written in its ORIGINAL script (Arabic, Chinese, Greek, Devanagari, etc.), shown after the name on the card.
Copy it character-for-character from the source text below (pick the form that corresponds to this star's name, e.g. 胃宿 for Weixiu). If the source text contains no original-script spelling of the name, return an empty string. Never transliterate or invent one yourself.

Write one short paragraph:
- "etymology": where the name comes from — culture, language, original meaning (translate it), and how it came to be applied to this star.

Style: factual, encyclopedic, compact, no hype, no emojis, no markdown, no headings, third person, present tense for physics.
Each paragraph MUST be 20–30 words and at most 180 characters (it has to fit in 2–3 lines on the card). Pick only the most important facts.
Write in English. Keep non-Latin words only if short, followed by a transliteration/translation.

Source material — use ONLY this for the etymology, rephrase it, do not copy long passages verbatim:
"""${star.origin || '(no etymology text available)'}"""

Star data (scraped from the IAU catalog):
${facts.map(([k, v]) => `- ${k}: ${v}`).join('\n')}

If no etymology source text is available, write "etymology" as an empty string.
${missing.length ? `
Also return "estimates": the catalog has NO value for these table cells, fill them from your own astronomical knowledge (published values, e.g. SIMBAD / literature):
${missing.map((k) => `- ${k}: ${ESTIMATE_HINTS[k]}`).join('\n')}
Keep each value short (it goes in a small table cell). If you do not know a value with reasonable confidence, return an empty string for it.` : 'Return "estimates" with every field as an empty string.'}`
}

const SCHEMA = {
  type: 'OBJECT',
  properties: {
    nativeName: { type: 'STRING' },
    etymology: { type: 'STRING' },
    estimates: {
      type: 'OBJECT',
      properties: Object.fromEntries(TABLE_KEYS.map((k) => [k, { type: 'STRING' }])),
      required: TABLE_KEYS,
    },
  },
  required: ['nativeName', 'etymology', 'estimates'],
}

async function generate(model, apiKey, prompt, signal) {
  const res = await fetch(`${GEMINI}/models/${model}:generateContent`, {
    method: 'POST', signal: AbortSignal.any([signal, AbortSignal.timeout(35000)]),
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: 'application/json', responseSchema: SCHEMA, temperature: 0.4 },
    }),
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) {
    const err = new Error(body.error?.message || `Gemini HTTP ${res.status}`)
    err.status = res.status
    throw err
  }
  const text = body.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || ''
  return JSON.parse(text)
}

// Keep the original-script name only if it really appears in the source text (no made-up spellings).
// Also drop any AI table values for cells that the scraped data already has.
function cleanResult(result, star, missing) {
  const native = (result.nativeName || '').trim()
  const estimates = {}
  for (const k of missing) {
    const v = String(result.estimates?.[k] ?? '').trim()
    if (v) estimates[k] = v
  }
  return {
    nativeName: native && star.origin.includes(native) ? native : '',
    etymology: result.etymology || '',
    estimates,
  }
}

// If the configured model doesn't exist (renamed/retired), pick the newest available Flash model.
async function fallbackModel(apiKey, signal) {
  const res = await fetch(`${GEMINI}/models?pageSize=200`, { signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]), headers: { 'x-goog-api-key': apiKey } })
  const { models = [] } = await res.json()
  return models
    .filter((m) => m.supportedGenerationMethods?.includes('generateContent'))
    .map((m) => m.name.replace(/^models\//, ''))
    .filter((n) => /^gemini-[\d.]+-flash$/.test(n))
    .sort((a, b) => parseFloat(b.slice(7)) - parseFloat(a.slice(7)))[0]
}

const TOKEN_DAYS = 30
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')

async function hmac(secret, text) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text)))
}

// Signing secret: TOKEN_SECRET if set, otherwise derived from the server-only secrets.
// Changing the password therefore logs everyone out.
const signingSecret = (env) => env.TOKEN_SECRET || `${env.GEMINI_API_KEY}|${env.STAR_CARDS_PASSWORD}`

// Token = "<expiry ms>.<HMAC(expiry)>": expires, and says nothing about the password.
async function issueToken(env) {
  const exp = String(Date.now() + TOKEN_DAYS * 86400000)
  return `${exp}.${await hmac(signingSecret(env), exp)}`
}
async function validToken(env, token) {
  const [exp, sig = ''] = token.split('.')
  if (!/^\d+$/.test(exp || '') || Number(exp) < Date.now()) return false
  return sameText(sig, await hmac(signingSecret(env), exp))
}

// Constant-time string compare (no timing hints about how much of a token matched).
function sameText(a, b) {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

let activeModel = null // remembered after a fallback

export async function handleApi(request, env, stars, getCatalog) {
  const origin = request.headers.get('Origin') || ''
  const allowed = (env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean)
  const cors = allowed.includes(origin)
    ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Headers': 'Content-Type, Authorization', 'Access-Control-Allow-Methods': 'POST, OPTIONS', Vary: 'Origin' }
    : {}
  const json = (status, data) =>
    new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', ...cors } })

  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
  if (request.method !== 'POST') return json(405, { error: 'POST only' })
  if (!env.STAR_CARDS_PASSWORD) return json(500, { error: 'STAR_CARDS_PASSWORD is not set on the server' })

  const path = new URL(request.url).pathname
  const body = await request.json().catch(() => ({}))
  if (path.endsWith('/api/login')) {
    // Compare HMACs (equal length) so the check takes the same time whatever was typed.
    const given = await hmac('pw', String(body.password ?? ''))
    if (!sameText(given, await hmac('pw', env.STAR_CARDS_PASSWORD))) return json(401, { error: 'Wrong password' })
    return json(200, { token: await issueToken(env) })
  }

  if (path.endsWith('/api/describe') || path.endsWith('/api/lookup')) {
    const auth = request.headers.get('Authorization') || ''
    if (!auth.startsWith('Bearer ') || !(await validToken(env, auth.slice(7)))) return json(401, { error: 'Not logged in' })
    const key = starKey(String(body.name ?? ''))
    if (!key || key.length > 100) return json(400, { error: 'Invalid star name' })
    let star
    try {
      star = await findStar(key, getCatalog ? await getCatalog() : stars)
    } catch {
      return json(503, { error: 'Could not refresh the Exopla catalog. Try again shortly.' })
    }
    if (!star) return json(404, { error: 'No match in Exopla. Check the spelling or choose a suggested name.' })
    if (path.endsWith('/api/lookup')) return json(200, star)
    if (!env.GEMINI_API_KEY) return json(500, { error: 'GEMINI_API_KEY is not set on the server' })
    const missing = (Array.isArray(body.missing) ? body.missing : []).filter((k) => TABLE_KEYS.includes(k))

    const prompt = buildPrompt(star, missing)
    let model = activeModel || env.GEMINI_MODEL || DEFAULT_MODEL
    const previous = typeof body.previous === 'string' ? body.previous.slice(0, 180) : ''
    const search = () => research(GEMINI + '/models/' + model + ':generateContent', env.GEMINI_API_KEY, star, previous, request.signal)
    if (body.researchOnly === true) return json(200, await search())
    async function describe() {
      const base = cleanResult(await generate(model, env.GEMINI_API_KEY, prompt, request.signal), star, missing)
      if (body.baseOnly === true) return json(200, base)
      return json(200, { ...base, ...await search() })
    }
    try {
      return await describe()
    } catch (err) {
      if (err.status === 404) {
        const next = await fallbackModel(env.GEMINI_API_KEY, request.signal).catch(() => null)
        if (next && next !== model) {
          activeModel = model = next
          try {
            return await describe()
          } catch (err2) {
            return json(502, { error: err2.message })
          }
        }
      }
      return json(502, { error: err.message })
    }
  }

  return json(404, { error: 'Not found' })
}
