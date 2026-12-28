<script setup>
import { ref, watch, onMounted, nextTick } from 'vue'
import { TABLE_ROWS, loadArtwork, drawCard } from './card.js'
import stars from './data/stars.json'
import { systemFact, measurementFact } from './catalogFacts.js'

// API location: the Cloudflare Worker online (VITE_API_URL at build time), the Vite dev server locally.
const API_URL = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '')

// Login: the server checks the password and hands back a token, kept in this browser.
const token = ref(localStorage.getItem('starCardsToken') || '')
const password = ref('')
const loginError = ref('')
const loggingIn = ref(false)
const showPassword = ref(false)

async function login() {
  loginError.value = ''
  loggingIn.value = true
  try {
    const res = await fetch(`${API_URL}/api/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: password.value }),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`)
    token.value = data.token
    localStorage.setItem('starCardsToken', data.token)
    password.value = ''
  } catch (err) {
    loginError.value = err.message === 'Wrong password' ? 'Wrong password' : `Can't reach the server: ${err.message}`
  } finally {
    loggingIn.value = false
  }
}

function logout() {
  cancelPending()
  filledName = ''
  name.value = ''
  token.value = ''
  localStorage.removeItem('starCardsToken')
}

const canvas = ref(null)
const name = ref('')
const nativeName = ref('')
const etymology = ref('')
const astrophysics = ref('')
const tableValues = ref(TABLE_ROWS.map(() => ''))
const artwork = ref(null)
const artError = ref(false)
const status = ref('')
const loading = ref(false) // true while Gemini is writing the text
const missing = ref([])
const aiCells = ref(TABLE_ROWS.map(() => false)) // true = value came from the AI, drawn in red
// Keys the server uses for the table rows (same order as TABLE_ROWS)
const TABLE_KEYS = ['constellation', 'hipparcos', 'vmag', 'spectral', 'mass', 'radius', 'temperature', 'distance']

const starNames = Object.values(stars).map((s) => s.name).sort((a, b) => a.localeCompare(b))
const starKey = (n) => n.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim()

// 3 significant digits for small numbers, whole numbers (with separators) for large ones.
function fmt(n, unit) {
  if (n === '' || n == null) return ''
  const v = n >= 1000 ? Math.round(n).toLocaleString('en-US') : String(Number(Number(n).toPrecision(3)))
  return `${v} ${unit}`
}

function tableFor(star) {
  return [
    star.constellation,
    star.hip ? `HIP ${star.hip}` : '',
    star.vmag,
    star.spectral,
    fmt(star.mass, 'M☉'),
    fmt(star.radius, 'R☉'),
    star.temperature ? `${Math.round(star.temperature).toLocaleString('en-US')} K` : '',
    fmt(star.distance, 'ly'),
  ].map((v) => String(v ?? ''))
}

const researchInfo = ref(null)
const researchNotice = ref('')
const searching = ref(false)
let controller
let requestId = 0

function cancelPending() {
  clearTimeout(typingTimer)
  controller?.abort()
  requestId++
  loading.value = searching.value = false
}

// Cache the two halves independently so a failed search can retry on its own.
function cacheKey(star, part) {
  return ['starCards:v1', API_URL, star.name, part].join(':')
}

function cached(star, part) {
  try {
    const entry = JSON.parse(localStorage.getItem(cacheKey(star, part)))
    if (entry?.expires > Date.now() && entry.catalog === JSON.stringify(star)) return entry.data
  } catch { /* Treat corrupt or inaccessible storage as a miss. */ }
}

function remember(star, part, data) {
  try {
    localStorage.setItem(cacheKey(star, part), JSON.stringify({
      catalog: JSON.stringify(star), expires: Date.now() + 7 * 86400000, data,
    }))
  } catch { /* Storage may be full. Keep showing the live result. */ }
}

async function describe(body, id) {
  const res = await fetch(API_URL + '/api/describe', {
    method: 'POST', signal: controller.signal,
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token.value },
    body: JSON.stringify(body),
  })
  const data = await res.json()
  if (id !== requestId) return
  if (res.status === 401) return logout()
  if (!res.ok) throw new Error(data.error || 'HTTP ' + res.status)
  return data
}

async function loadResearch(star, id, previous = '') {
  searching.value = true
  researchNotice.value = ''
  // A successful HTTP response can still contain no supported discovery.
  const fallback = !previous.trim() && (systemFact(star) || measurementFact(star))
  if (fallback) {
    astrophysics.value = fallback.astrophysics
    researchInfo.value = fallback
  }
  try {
    const data = await describe({ name: star.name, researchOnly: true, previous }, id)
    if (!data || id !== requestId) return
    if (!data.astrophysics || !data.sources?.length) {
      if (fallback) {
        researchInfo.value = { ...fallback, suggestions: data.suggestions || '' }
        researchNotice.value = 'No sourced discovery found. Showing a catalog caption.'
        return
      }
      if (!astrophysics.value) researchInfo.value = data
      researchNotice.value = data.review || 'No new sourced fact found. Existing text preserved.'
      return
    }
    astrophysics.value = data.astrophysics
    researchInfo.value = data
    remember(star, 'research', data)
  } catch (error) {
    if (id !== requestId) return
    researchNotice.value = fallback ? 'Search failed. Showing a catalog caption.' : error.message
  } finally {
    if (id === requestId) searching.value = false
  }
}

function regenerate() {
  const key = starKey(name.value)
  const star = stars[key] || liveStars.get(key)
  if (star && !searching.value) loadResearch(star, requestId, astrophysics.value)
}

async function fillFromStar(star) {
  name.value = star.name
  tableValues.value = tableFor(star)
  const missingKeys = TABLE_KEYS.filter((_, i) => !tableValues.value[i])
  missing.value = TABLE_ROWS.filter((_, i) => !tableValues.value[i])
  const id = requestId
  status.value = ''
  researchInfo.value = cached(star, 'research') || {}
  if (researchInfo.value.astrophysics) astrophysics.value = researchInfo.value.astrophysics
  else loadResearch(star, id)

  const base = cached(star, 'base')
  if (base) return applyBase(base)
  loading.value = true
  try {
    const data = await describe({ name: star.name, missing: missingKeys, baseOnly: true }, id)
    if (!data || id !== requestId) return
    if (data.etymology) remember(star, 'base', data)
    applyBase(data)
    status.value = data.etymology ? '' : 'Etymology needs review.'
  } catch (err) {
    if (id === requestId) status.value = 'Gemini failed: ' + err.message
  } finally {
    if (id === requestId) loading.value = false
  }
}

function applyBase(data) {
  if (!nativeName.value) nativeName.value = data.nativeName
  if (!etymology.value) etymology.value = data.etymology
  const values = [...tableValues.value]
  const ai = [...aiCells.value]
  TABLE_KEYS.forEach((k, i) => {
    if (!values[i] && data.estimates?.[k]) {
      values[i] = data.estimates[k]
      ai[i] = true
    }
  })
  tableValues.value = values
  aiCells.value = ai
  missing.value = TABLE_ROWS.filter((_, i) => !values[i])
}

let typingTimer
let filledName = ''
const liveStars = new Map()
function lookup(value, immediate = false) {
  const key = starKey(value)
  const star = Object.hasOwn(stars, key) ? stars[key] : liveStars.get(key)
  if (star && star.name === filledName && (!immediate || loading.value || searching.value)) return
  cancelPending()
  controller = new AbortController()
  researchInfo.value = null
  researchNotice.value = ''
  searching.value = false
  const id = requestId
  filledName = ''
  loading.value = false
  status.value = ''
  nativeName.value = etymology.value = astrophysics.value = ''
  tableValues.value = TABLE_ROWS.map(() => '')
  aiCells.value = TABLE_ROWS.map(() => false)
  missing.value = []
  if (!key) return
  if (star && cached(star, 'base') && cached(star, 'research')) {
    filledName = star.name
    return fillFromStar(star)
  }
  typingTimer = setTimeout(async () => {
    let match = star
    if (!match) {
      status.value = `“${value.trim()}” isn’t in the local catalog. Checking Exopla…`
      try {
        const res = await fetch(API_URL + '/api/lookup', {
          method: 'POST', signal: controller.signal,
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token.value },
          body: JSON.stringify({ name: value }),
        })
        const data = await res.json()
        if (id !== requestId) return
        if (res.status === 401) return logout()
        if (res.status === 404) {
          status.value = `No star named “${value.trim()}” was found in the local catalog or on Exopla. Check the spelling or pick a suggested name.`
          return
        }
        if (!res.ok) throw new Error(data.error || 'Lookup failed')
        liveStars.set(key, data)
        match = data
      } catch (error) {
        if (id === requestId) status.value = `Couldn’t check Exopla for “${value.trim()}”. Press Enter to retry.`
        return
      }
    }
    filledName = match.name
    fillFromStar(match)
  }, immediate ? 0 : star ? 350 : 950)
}
watch(name, value => lookup(value))

function render() {
  if (!canvas.value || !artwork.value) return
  drawCard(canvas.value, {
    artwork: artwork.value,
    name: name.value,
    nativeName: nativeName.value,
    etymology: etymology.value,
    astrophysics: astrophysics.value,
    tableValues: tableValues.value,
    aiCells: aiCells.value,
  })
}

async function loadBackground() {
  artError.value = false
  try {
    artwork.value = await loadArtwork()
  } catch {
    artError.value = true
    return
  }
  render()
}

function download() {
  const link = document.createElement('a')
  const slug = (name.value.trim() || 'star-card').replace(/[^\w-]+/g, '-').toLowerCase()
  link.download = `${slug}.png`
  link.href = canvas.value.toDataURL('image/png')
  link.click()
}

watch([name, nativeName, etymology, astrophysics, tableValues, aiCells], render, { deep: true })
onMounted(loadBackground)
watch(token, () => nextTick(render)) // canvas appears after logging in
</script>

<template>
  <form v-if="!token" class="login" @submit.prevent="login">
    <h1>Star Cards</h1>
    <div class="password-field">
      <input v-model="password" :type="showPassword ? 'text' : 'password'" placeholder="Password" autofocus required />
      <button
        type="button"
        class="eye"
        :aria-label="showPassword ? 'Hide password' : 'Show password'"
        :title="showPassword ? 'Hide password' : 'Show password'"
        @click="showPassword = !showPassword"
      >
        <svg v-if="!showPassword" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/></svg>
        <svg v-else viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 19c-6.5 0-10-7-10-7a18.5 18.5 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c6.5 0 10 7 10 7a18.5 18.5 0 0 1-2.16 3.19M14.12 14.12a3 3 0 1 1-4.24-4.24"/><line x1="2" y1="2" x2="22" y2="22"/></svg>
      </button>
    </div>
    <p v-if="loginError" class="login-error">{{ loginError }}</p>
    <button class="primary" type="submit" :disabled="loggingIn">{{ loggingIn ? 'Checking…' : 'Enter' }}</button>
  </form>
  <main v-else>
    <div class="top">
      <h1>Star Cards</h1>
      <button class="link" @click="logout">Log out</button>
    </div>
    <div class="controls">
      <label>
        Name
        <input v-model="name" @keyup.enter="lookup(name, true)" type="text" list="star-names" placeholder="Type a star name, e.g. Betelgeuse" maxlength="60" autofocus />
        <datalist id="star-names">
          <option v-for="n in starNames" :key="n" :value="n" />
        </datalist>
      </label>
      <button class="primary" :disabled="loading || searching || !artwork" @click="download">Download PNG</button>
    </div>
    <p v-if="artError" role="alert">Card artwork failed to load. <button @click="loadBackground">Retry</button></p>
    <p v-else-if="!artwork" role="status">Loading card artwork…</p>
    <p v-if="status" role="status" class="status">{{ status }}</p>
    <p v-if="loading" role="status" class="status">Filling in etymology and missing statistics…</p>
    <section v-if="researchInfo" class="research">
      <button class="link" :disabled="searching" @click="regenerate">
        {{ searching ? 'Searching…' : 'Regenerate astrophysics' }}
      </button>
      <p v-if="researchNotice || researchInfo.review" role="status" class="status">
        {{ researchNotice || researchInfo.review }}
      </p>
      <div v-if="researchInfo.sources?.length">
        {{ astrophysics === researchInfo.astrophysics ? (researchInfo.historical ? 'Light travel time · historical event sources' : researchInfo.catalogFallback ? 'Catalog caption sources' : 'Astrophysics sources') : 'Sources for the original draft' }}
        <a v-for="(source, i) in researchInfo.sources" :key="source.url"
           :href="source.url" target="_blank" rel="noopener noreferrer">{{ i + 1 }}. {{ source.title }}</a>
      </div>
      <iframe v-if="researchInfo.suggestions" title="Google Search suggestions"
        sandbox="allow-popups allow-popups-to-escape-sandbox" :srcdoc="researchInfo.suggestions"></iframe>
    </section>
    <p v-if="aiCells.some(Boolean)" class="status">
      <span class="ai-text">Red</span> = filled in by the AI (not on the website):
      {{ TABLE_ROWS.filter((_, i) => aiCells[i]).join(', ') }}
    </p>
    <p v-if="!loading && missing.length" class="status">Still empty (not on the website, AI didn't know): {{ missing.join(', ') }}</p>
    <details>
      <summary>Edit filled-in text and table</summary>
    <label>
      Name in original script (shown after the name)
      <input v-model="nativeName" type="text" placeholder="e.g. 胃宿" />
    </label>
    <label>
      Etymology
      <textarea v-model="etymology" rows="3" placeholder="Where the name comes from"></textarea>
    </label>
    <label>
      Astrophysics
      <textarea :disabled="searching" v-model="astrophysics" rows="3" placeholder="Facts about the star"></textarea>
    </label>
    <div class="table-inputs">
      <label v-for="(row, i) in TABLE_ROWS" :key="row">
        {{ row }}
        <input v-model="tableValues[i]" type="text" :class="{ ai: aiCells[i] }" @input="aiCells[i] = false" />
      </label>
    </div>
    </details>
    <div class="card-wrap">
      <canvas ref="canvas" width="1000" height="1000"></canvas>
    </div>
    <p class="hint">Output is 1000 × 1000 px. WGSN / IAU</p>
  </main>
</template>

<style>
* { box-sizing: border-box; }
body {
  margin: 0;
  background: #0b0d14;
  color: #e8e8ee;
  font-family: "Segoe UI", system-ui, sans-serif;
}
main {
  max-width: 640px;
  margin: 0 auto;
  padding: 32px 16px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}
h1 { margin: 0; font-size: 24px; }
.controls { display: flex; gap: 8px; align-items: end; flex-wrap: wrap; }
label { display: flex; flex-direction: column; gap: 4px; font-size: 13px; flex: 1; min-width: 200px; }
.table-inputs { display: grid; grid-template-columns: 1fr 1fr; gap: 8px 12px; }
.table-inputs label { min-width: 0; }
textarea { resize: vertical; font-family: inherit; }
input, textarea {
  padding: 10px 12px;
  border-radius: 6px;
  border: 1px solid #333849;
  background: #151927;
  color: inherit;
  font-size: 16px;
}
button {
  padding: 10px 14px;
  border-radius: 6px;
  border: 1px solid #333849;
  background: #1c2132;
  color: inherit;
  font-size: 14px;
  cursor: pointer;
}
button.primary { background: #ff8c00; border-color: #ff8c00; color: #111; font-weight: 600; }
canvas { width: 100%; height: auto; border-radius: 8px; display: block; transition: filter 0.3s; }
.card-wrap { position: relative; }
button:disabled { opacity: 0.5; cursor: wait; }
details[open] > summary { margin-bottom: 16px; }
details > label, details > .table-inputs { margin-bottom: 16px; }
summary { cursor: pointer; font-size: 13px; color: #8a8fa3; }
input.ai, .ai-text { color: #FF4433; font-weight: 600; }
.login { min-height: 100vh; display: flex; flex-direction: column; justify-content: center; gap: 12px; width: 280px; margin: 0 auto; }
.login h1 { margin-bottom: 4px; }
.password-field { position: relative; display: flex; }
.password-field input { flex: 1; padding-right: 44px; }
.eye { position: absolute; right: 4px; top: 50%; transform: translateY(-50%); background: none; border: none;
       color: #8a8fa3; padding: 6px; display: flex; }
.eye:hover { color: #e8e8ee; }
.login-error { margin: 0; font-size: 13px; color: #FF4433; }
.top { display: flex; justify-content: space-between; align-items: center; }
button.link { background: none; border: none; color: #8a8fa3; font-size: 13px; padding: 4px; }
.research { font-size: 14px; display: grid; gap: 8px; justify-items: start; }
.research a { display: inline-block; margin-left: 10px; color: #7fe6ff; }
.research iframe { border: 0; width: 100%; height: 92px; }
.status { margin: 0; font-size: 13px; color: #ffb347; }
.hint { margin: 0; font-size: 12px; color: #8a8fa3; }
</style>
