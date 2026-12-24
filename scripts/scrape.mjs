// Scrapes star data from exopla.net and writes src/data/stars.json.
// Run with: npm run scrape
import { writeFile, mkdir, rename } from 'node:fs/promises'

const CATALOG_URL = 'https://exopla.net/star-names/database/naked-eye-catalog/'
import { NAMES_URL, fetchPage, parseTable, readNames, key } from '../server/catalog.js'
const OUT = new URL('../src/data/stars.json', import.meta.url)

// Plain positive number, or '' (the catalog has a few spreadsheet-corrupted cells like "3036/11/08").
function num(s) {
  const t = (s || '').replace(/,/g, '')
  return /^\d+(\.\d+)?$/.test(t) && Number(t) > 0 ? Number(t) : ''
}
function spaced(constellation) {
  return constellation.replace(/([a-z])([A-Z])/g, '$1 $2')
}
const [catalogHtml, namesHtml] = await Promise.all([fetchPage(CATALOG_URL), fetchPage(NAMES_URL)])

// Naked-eye catalog columns:
// 0 NEC, 1 Name, 2 HIP, 3 RA, 4 DE, 5 Vmag, 6 Gmag, 7 type, 8 HR, 9 HD, 10 Bayer/other,
// 11 constellation, 12 distance (ly), 13 B-V, 14 VmagMax, 15 VmagMin, 16 absMag, 17 L, 18 M, 19 R
const catalog = parseTable(catalogHtml).filter((c) => c.length >= 20)
const byHip = new Map()
const byName = new Map()
for (const c of catalog) {
  const hip = c[2].replace(/^HIP\s*/, '')
  const stats = {
    hip,
    constellation: spaced(c[11]),
    vmag: c[5],
    spectral: c[7] && c[7] !== '~' ? c[7] : '',
    distance: num(c[12]),
    mass: num(c[18]),
    radius: num(c[19]),
    luminosity: num(c[17]),
    bayer: c[10],
  }
  if (hip) byHip.set(hip, stats)
  if (c[1]) byName.set(key(c[1]), { name: c[1], ...stats })
}

if (catalog.length < 9000) throw new Error('Incomplete naked-eye catalog')
const stars = readNames(namesHtml, byHip, byName)
const nameCount = Object.keys(stars).length
// Named catalog stars missing from the IAU list (no etymology text, but still have stats).
for (const [k, s] of byName) {
  if (stars[k]) continue
  stars[k] = { ...s, temperature: '', designation: '', origin: '', language: '', adopted: '' }
}

await mkdir(new URL('.', OUT), { recursive: true })
const temp = new URL('./stars-' + process.pid + '.tmp', OUT)
await writeFile(temp, JSON.stringify(stars, null, 1))
await rename(temp, OUT)
console.log(`Wrote ${Object.keys(stars).length} stars (${nameCount} IAU names, ${catalog.length} catalog rows).`)
