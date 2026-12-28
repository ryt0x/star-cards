import { test } from 'node:test'
import assert from 'node:assert/strict'
import { selectFact } from './research.js'
import { handleApi } from './api.js'
import stars from '../src/data/stars.json' with { type: 'json' }

const disk = 'Hubble and Webb reveal an unusually smooth disk of dust surrounding Vega.'
function candidate(text = disk, segment = text) {
  return {
    content: { parts: [{ text }] },
    groundingMetadata: {
      groundingChunks: [{ web: { uri: 'https://example.org/disk' } }, { web: { uri: 'https://example.org/unused' } }],
      groundingSupports: [{ segment: { text: segment }, groundingChunkIndices: [0] }],
    },
  }
}
test('only attached sources are displayed', () => {
  const fact = selectFact(candidate())
  assert.equal(fact.astrophysics, disk)
  assert.deepEqual(fact.sources.map(s => s.url), ['https://example.org/disk'])
})
test('rejects unsupported clauses and unsafe links', () => {
  assert.ok(selectFact(candidate(disk + ' It hosts a planet.', disk)).review)
  const bad = candidate()
  bad.groundingMetadata.groundingChunks[0].web.uri = 'javascript:void(0)'
  assert.ok(selectFact(bad).review)
  assert.ok(selectFact({}).review)
})
test('filters recaps, duplicates and overlong paragraphs', () => {
  assert.ok(selectFact(candidate('Vega is a rotating star 25 light-years away.')).review)
  assert.ok(selectFact(candidate(), disk).review)
  assert.ok(selectFact(candidate(disk.repeat(4))).review)
})
test('authenticated search preserves base data on failure and retries independently', async t => {
  const env = { GEMINI_API_KEY: 'mock', STAR_CARDS_PASSWORD: 'test' }
  let token = ''
  async function post(path, body) {
    const res = await handleApi(new Request('https://localhost/api/' + path, {
      method: 'POST', headers: { Authorization: 'Bearer ' + token }, body: JSON.stringify(body),
    }), env, stars)
    assert.equal(res.status, 200)
    return res.json()
  }
  token = (await post('login', { password: 'test' })).token
  let baseCalls = 0
  const searches = []
  t.mock.method(globalThis, 'fetch', async (_, options) => {
    const body = JSON.parse(options.body)
    if (body.tools?.[0]?.google_search) {
      searches.push(body.contents[0].parts[0].text)
      return searches.length === 1 ? new Response('', { status: 429 }) : Response.json({ candidates: [candidate()] })
    }
    baseCalls++
    const text = JSON.stringify({ etymology: 'Test origin', estimates: { mass: 'test' } })
    return Response.json({ candidates: [{ content: { parts: [{ text }] } }] })
  })
  const first = await post('describe', { name: 'Vega', missing: ['mass'] })
  assert.equal(first.etymology, 'Test origin')
  assert.equal(first.estimates.mass, 'test')
  assert.match(first.review, /429/)
  const retry = await post('describe', { name: 'Vega', researchOnly: true, previous: 'old caption' })
  assert.equal(retry.astrophysics, disk)
  assert.match(searches[1], /HIP 91262/)
  assert.match(searches[1], /old caption/)
  assert.equal(baseCalls, 1)
  assert.equal(retry.etymology, undefined)
})

import { research, lightContext } from './research.js'
const now = new Date().getUTCFullYear()
const run = (star, previous) => research('https://example.org', 'mock', star, previous)
function simulate(t, ...answers) {
  return t.mock.method(globalThis, 'fetch', async () => Response.json({ candidates: [answers.shift()] }))
}
test('Remenherysah gets the historical comparison only after a failed discovery', async t => {
  const star = Object.values(stars).find(s => s.hip === '23123')
  simulate(t, candidate(), {}, {})
  assert.equal((await run(star)).astrophysics, disk)
  const result = await run(star)
  assert.match(result.astrophysics, /orange .K2-type.*Crab Nebula in 1054/)
  assert.ok(result.astrophysics.length <= 180 && result.historical)
  assert.equal((await run(star, disk)).astrophysics, '')
})
test('date and source checks include BCE and exclude out-of-range events', async t => {
  const star = { spectral: 'G2V', distance: now + 99 }
  const clause = 'observers mapped the skies in 100 BCE'
  simulate(t, {}, candidate(clause), {}, candidate('observers mapped the skies in 900 CE'), {}, {})
  assert.ok((await run(star)).historical)
  assert.equal((await run(star)).astrophysics, '')
  assert.equal((await run(star)).astrophysics, '')
  assert.equal(lightContext({ ...star, distance: '' }), null)
  assert.equal(lightContext({ ...star, spectral: '' }), null)
})
test('a giant gets the pressure connection and both references', async t => {
  simulate(t, {})
  const result = await run({ spectral: 'K3III', distance: now - 1643 })
  assert.match(result.astrophysics, /Torricelli.*gravity/)
  assert.equal(result.sources.length, 2)
})

test('offline catalog facts survive search outages and never override a draft', async t => {
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('offline') })
  const fact = await run(stars.sipazianna)
  assert.match(fact.astrophysics, /companion.*15%/)
  assert.match(fact.sources[0].url, /caltech.edu/)
  assert.match((await run(stars.vega)).astrophysics, /debris/)
  assert.equal((await run(stars.sipazianna, 'existing text')).astrophysics, '')
})
test('nearest historical event is used even during an outage', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response('', { status: 429 }))
  const fact = await run({ spectral: 'G0V', distance: now - 1998 })
  assert.match(fact.astrophysics, /Space Station module launched in 1998/)
  assert.equal(fact.historical, true)
  assert.match(fact.sources[0].url, /zarya/)
})
test('citation may omit a subject but never a negation or another claim', () => {
  const phrase = 'has a companion.'
  assert.ok(selectFact(candidate('The star  ' + phrase, phrase)).astrophysics)
  assert.ok(selectFact(candidate('It possibly ' + phrase, phrase)).review)
  assert.ok(selectFact(candidate('It never ' + phrase, phrase)).review)
})
test('live grounded caption wins over local reference', async t => {
  const text = 'The star has a faint companion.'
  simulate(t, candidate(text))
  assert.equal((await run(stars.sipazianna)).astrophysics, text)
})

test('catalog coverage during an outage, including sparse and multi-planet systems', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response('', { status: 429 }))
  const entries = Object.values(stars).filter(s => !['Name', 'proper names'].includes(s.name))
  const blanks = []
  for (const star of entries) {
    const result = await run(star)
    if (!result.astrophysics) {
      blanks.push(star.name)
      continue
    }
    assert.ok(result.astrophysics.length <= 180, star.name)
    assert.doesNotMatch(result.astrophysics, /NaN|undefined|Infinity/)
    assert.ok(result.sources.length && result.sources.every(s => new URL(s.url).protocol === 'https:'), star.name)
  }
  assert.ok(blanks.length <= entries.length * 0.02, blanks.join(', '))
  assert.match((await run(stars.orkaria)).astrophysics, /1.58 Earth days/)
  assert.match((await run(stars.lich)).astrophysics, /3 planets/)
  assert.match((await run(stars.matza)).astrophysics, /imaged/)
  assert.equal((await run(stars.orkaria, 'My own draft')).astrophysics, '')
})

test('fallback uses measured values only and skips unsupported stars', async t => {
  simulate(t, {}, {}, {})
  const solar = await run({ name: 'Example', luminosity: 14400 })
  assert.match(solar.astrophysics, /10 days/)
  const sparse = await run({ name: 'Example', distance: 326.156 })
  assert.match(sparse.astrophysics, /10 milliarcseconds/)
  const empty = await run({ name: 'Example', designation: 'GJ 1214 A', distance: -5, luminosity: Infinity })
  assert.equal(empty.astrophysics, '')
  assert.ok(empty.review)
})
