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
