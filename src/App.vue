<script setup>
import { ref, watch, onMounted, nextTick } from 'vue'
import { BACKGROUND, TABLE_ROWS, loadImage, drawCard } from './card.js'
import stars from './data/stars.json'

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
  token.value = ''
  localStorage.removeItem('starCardsToken')
}

const canvas = ref(null)
const name = ref('')
const nativeName = ref('')
const etymology = ref('')
const astrophysics = ref('')
const tableValues = ref(TABLE_ROWS.map(() => ''))
const background = ref(null)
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

const textCache = new Map()
let requestId = 0

async function fillFromStar(star) {
  name.value = star.name
  tableValues.value = tableFor(star)
  aiCells.value = TABLE_ROWS.map(() => false)
  const missingKeys = TABLE_KEYS.filter((_, i) => !tableValues.value[i])
  missing.value = TABLE_ROWS.filter((_, i) => !tableValues.value[i])

  const id = ++requestId
  if (textCache.has(star.name)) {
    applyResult(textCache.get(star.name))
    status.value = ''
    loading.value = false
    return
  }
  loading.value = true
  nativeName.value = ''
  etymology.value = ''
  astrophysics.value = ''
  status.value = ''
  try {
    const res = await fetch(`${API_URL}/api/describe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token.value}` },
      body: JSON.stringify({ name: star.name, missing: missingKeys }),
    })
    const data = await res.json()
    if (id !== requestId) return // a newer star was picked meanwhile
    if (res.status === 401) {
      filledName = '' // so the star fills again after logging back in
      logout()
      return
    }
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`)
    textCache.set(star.name, data)
    applyResult(data)
    status.value = data.etymology ? '' : 'No etymology text on the IAU page for this star.'
  } catch (err) {
    if (id === requestId) status.value = `Gemini failed: ${err.message}`
  } finally {
    if (id === requestId) loading.value = false
  }
}

function applyResult(data) {
  nativeName.value = data.nativeName
  etymology.value = data.etymology
  astrophysics.value = data.astrophysics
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
watch(name, (value) => {
  clearTimeout(typingTimer)
  const star = stars[starKey(value)]
  if (!star || star.name === filledName) return
  typingTimer = setTimeout(() => {
    filledName = star.name
    fillFromStar(star)
  }, 400)
})

function render() {
  if (!canvas.value) return
  drawCard(canvas.value, {
    background: background.value,
    name: name.value,
    nativeName: nativeName.value,
    etymology: etymology.value,
    astrophysics: astrophysics.value,
    tableValues: tableValues.value,
    aiCells: aiCells.value,
  })
}

async function loadBackground() {
  background.value = await loadImage(BACKGROUND)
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
        <input v-model="name" type="text" list="star-names" placeholder="Type a star name, e.g. Betelgeuse" maxlength="60" autofocus />
        <datalist id="star-names">
          <option v-for="n in starNames" :key="n" :value="n" />
        </datalist>
      </label>
      <button class="primary" :disabled="loading" @click="download">Download PNG</button>
    </div>
    <p v-if="status" class="status">{{ status }}</p>
    <p v-if="aiCells.some(Boolean)" class="status">
      <span class="ai-text">Red</span> = filled in by the AI (not on the website):
      {{ TABLE_ROWS.filter((_, i) => aiCells[i]).join(', ') }}
    </p>
    <p v-if="missing.length" class="status">Still empty (not on the website, AI didn't know): {{ missing.join(', ') }}</p>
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
      <textarea v-model="astrophysics" rows="3" placeholder="Facts about the star"></textarea>
    </label>
    <div class="table-inputs">
      <label v-for="(row, i) in TABLE_ROWS" :key="row">
        {{ row }}
        <input v-model="tableValues[i]" type="text" :class="{ ai: aiCells[i] }" @input="aiCells[i] = false" />
      </label>
    </div>
    </details>
    <div class="card-wrap" :class="{ loading }">
      <canvas ref="canvas" width="1000" height="1000"></canvas>
      <div v-if="loading" class="loader">
        <div class="spinner"></div>
        <span>Loading...</span>
      </div>
    </div>
    <p class="hint">Output is 1000 × 1000 px. Background credits: public/backgrounds/CREDITS.md</p>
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
.card-wrap.loading canvas { filter: grayscale(1) brightness(0.45); }
.loader {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 14px;
  font-size: 15px;
  color: #e8e8ee;
}
.spinner {
  width: 44px;
  height: 44px;
  border: 4px solid rgba(255, 255, 255, 0.2);
  border-top-color: #ff8c00;
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}
@keyframes spin { to { transform: rotate(360deg); } }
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
.status { margin: 0; font-size: 13px; color: #ffb347; }
.hint { margin: 0; font-size: 12px; color: #8a8fa3; }
</style>
