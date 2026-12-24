export const NAMES_URL = 'https://exopla.net/star-names/modern-iau-star-names/'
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

export function parseTable(html) {
  const start = html.indexOf('</thead>')
  const body = html.slice(start, html.indexOf('</table>', start))
  return [...body.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map(([, row]) =>
    [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(([, c]) =>
      decode(c.replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim(),
    ),
  )
}

export async function fetchPage(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(25000), headers: { 'User-Agent': 'Mozilla/5.0 (star-cards scraper)' } })
  if (!res.ok) throw new Error(`${url} → HTTP ${res.status}`)
  return res.text()
}

export const key = (name) => name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim()


export function readNames(namesHtml, byHip = new Map(), byName = new Map()) {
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
  if (names.length < 650 || !stars.sirius) throw new Error("Incomplete IAU catalog")
  return stars
}
