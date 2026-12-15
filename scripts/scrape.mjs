// Scrapes star data from exopla.net and writes src/data/stars.json.
// Run with: npm run scrape
import { writeFile, mkdir } from 'node:fs/promises'

const CATALOG_URL = 'https://exopla.net/star-names/database/naked-eye-catalog/'
const NAMES_URL = 'https://exopla.net/star-names/modern-iau-star-names/'
const OUT = new URL('../src/data/stars.json', import.meta.url)

const CONSTELLATIONS = {
  And: 'Andromeda', Ant: 'Antlia', Aps: 'Apus', Aqr: 'Aquarius', Aql: 'Aquila', Ara: 'Ara', Ari: 'Aries',
  Aur: 'Auriga', Boo: 'Boötes', Cae: 'Caelum', Cam: 'Camelopardalis', Cnc: 'Cancer', CVn: 'Canes Venatici',
  CMa: 'Canis Major', CMi: 'Canis Minor', Cap: 'Capricornus', Car: 'Carina', Cas: 'Cassiopeia',
  Cen: 'Centaurus', Cep: 'Cepheus', Cet: 'Cetus', Cha: 'Chamaeleon', Cir: 'Circinus', Col: 'Columba',
  Com: 'Coma Berenices', CrA: 'Corona Australis', CrB: 'Corona Borealis', Crv: 'Corvus', Crt: 'Crater',
  Cru: 'Crux', Cyg: 'Cygnus', Del: 'Delphinus', Dor: 'Dorado', Dra: 'Draco', Equ: 'Equuleus',
  Eri: 'Eridanus', For: 'Fornax', Gem: 'Gemini', Gru: 'Grus', Her: 'Hercules', Hor: 'Horologium',
  Hya: 'Hydra', Hyi: 'Hydrus', Ind: 'Indus', Lac: 'Lacerta', Leo: 'Leo', LMi: 'Leo Minor', Lep: 'Lepus',
  Lib: 'Libra', Lup: 'Lupus', Lyn: 'Lynx', Lyr: 'Lyra', Men: 'Mensa', Mic: 'Microscopium',
  Mon: 'Monoceros', Mus: 'Musca', Nor: 'Norma', Oct: 'Octans', Oph: 'Ophiuchus', Ori: 'Orion',
  Pav: 'Pavo', Peg: 'Pegasus', Per: 'Perseus', Phe: 'Phoenix', Pic: 'Pictor', Psc: 'Pisces',
  PsA: 'Piscis Austrinus', Pup: 'Puppis', Pyx: 'Pyxis', Ret: 'Reticulum', Sge: 'Sagitta',
  Sgr: 'Sagittarius', Sco: 'Scorpius', Scl: 'Sculptor', Sct: 'Scutum', Ser: 'Serpens', Sex: 'Sextans',
  Tau: 'Taurus', Tel: 'Telescopium', Tri: 'Triangulum', TrA: 'Triangulum Australe', Tuc: 'Tucana',
  UMa: 'Ursa Major', UMi: 'Ursa Minor', Vel: 'Vela', Vir: 'Virgo', Vol: 'Volans', Vul: 'Vulpecula',
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }
function decode(s) {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m)
}

function parseTable(html) {
  const start = html.indexOf('</thead>')
  const body = html.slice(start, html.indexOf('</table>', start))
  return [...body.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map(([, row]) =>
    [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(([, c]) =>
      decode(c.replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim(),
    ),
  )
}

async function fetchPage(url) {
  const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (star-cards scraper)' } })
  if (!res.ok) throw new Error(`${url} → HTTP ${res.status}`)
  return res.text()
}

// Plain positive number, or '' (the catalog has a few spreadsheet-corrupted cells like "3036/11/08").
function num(s) {
  const t = (s || '').replace(/,/g, '')
  return /^\d+(\.\d+)?$/.test(t) && Number(t) > 0 ? Number(t) : ''
}
function spaced(constellation) {
  return constellation.replace(/([a-z])([A-Z])/g, '$1 $2')
}
const key = (name) => name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim()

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

// Modern IAU names columns:
// 0 name, 1 NEC+, 2 designation, 3 HIP, 4 Bayer ID, 5 Simbad spelling, 6 constellation abbr,
// 7 origin, 8 language, 9 reference, 10 adoption date, 13 RA, 14 DEC, 15 mag, 16 band
const names = parseTable(namesHtml).filter((c) => c.length >= 16 && c[0])

const stars = {}
for (const c of names) {
  const stats = (c[3] && byHip.get(c[3])) || byName.get(key(c[0])) || {}
  stars[key(c[0])] = {
    name: c[0],
    constellation: stats.constellation || CONSTELLATIONS[c[6]] || c[6] || '',
    hip: c[3] || stats.hip || '',
    vmag: stats.vmag || c[15] || '',
    spectral: stats.spectral || '',
    mass: stats.mass ?? '',
    radius: stats.radius ?? '',
    temperature: '', // neither page lists temperature
    distance: stats.distance ?? '',
    luminosity: stats.luminosity ?? '',
    bayer: c[4] || stats.bayer || '',
    designation: c[2] && c[2] !== '-' ? c[2] : '',
    origin: c[7] || '',
    language: c[8] || '',
    adopted: c[10] || '',
  }
}
// Named catalog stars missing from the IAU list (no etymology text, but still have stats).
for (const [k, s] of byName) {
  if (stars[k]) continue
  stars[k] = { ...s, temperature: '', designation: '', origin: '', language: '', adopted: '' }
}

await mkdir(new URL('.', OUT), { recursive: true })
await writeFile(OUT, JSON.stringify(stars, null, 1))
console.log(`Wrote ${Object.keys(stars).length} stars (${names.length} IAU names, ${catalog.length} catalog rows).`)
