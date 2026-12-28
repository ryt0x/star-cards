import planets from '../server/planet-orbits.json' with { type: 'json' }

const names = { title: 'IAU · Catalog of Star Names', url: 'https://exopla.net/star-names/modern-iau-star-names/' }
const catalog = { title: 'WGSN · Naked Eye Catalog', url: 'https://exopla.net/star-names/database/naked-eye-catalog/' }
const glossary = { title: 'NASA · Parallax and parsecs', url: 'https://science.nasa.gov/universe/glossary/' }

// Short paraphrases of the physical descriptions in the WGSN name entries.
// Match the catalog designation, never a partial name or a nearby component.
const notes = new Map([
  ['2MASS J16281370-2431391', 'We see this young star’s planet-forming disk edge-on. The disk hides the star, leaving two patches of reflected light visible.'],
  ['HD 61005', 'A disk of material encircles the star, and a surrounding nebula gives the system its winged outline.'],
  ['HH 540', 'Infrared images reveal a compact structure around this Herbig–Haro object on the outskirts of the Orion Nebula.'],
  ['IRAS 04302+2247', 'Infrared images of this protostar reveal a structure shaped like a pair of butterfly wings.'],
  ['IRAS 09371+1212', 'This aging star is shedding material. Its unusual infrared spectrum shows signs of ice.'],
  ['IRAS 19417+1701', 'Gas flows away from the central binary along its poles and equator, forming a ring dotted with bright knots.'],
  ['RAFGL 961', 'A small eye-shaped nebula surrounds this star within the much larger Rosette Nebula.'],
  ['V* V927 Per', 'Infrared observations reveal bow shocks in the cloud of dust around this star.'],
  ['WR 102ka', 'A flower-shaped nebula surrounds this nitrogen-sequence Wolf–Rayet star.'],
  ['WRAY 16-147', 'A planetary nebula surrounds the central source, with a structure that resembles a crab.'],
  ['HD 197890', 'This flare star spins once in about nine hours. Its outbursts release X-rays and ultraviolet light.'],
  ['HD 44179', 'A pair of stars lies inside a nebula with two lobes. Early infrared images showed the nebula’s striking rectangular outline.'],
  ['2MASS J05243042+4244506', 'Astronomers classify this system as a cataclysmic variable. It appears close to a supernova remnant in the sky.'],
  ['2MASS J20555125+4352246', 'The star appears close to the North America Nebula in the sky.'],
  ['IRAS 05327+3404', 'Astronomers discovered this young stellar object with the James Clerk Maxwell Telescope on Mauna Kea.'],
  ['PSR J1412+7922', 'When astronomers identified this isolated neutron star, it joined a group of just seven known examples of its kind.'],
  ['WR 67-1', 'Astronomers found evidence that this Wolf–Rayet star formed in isolation.'],
  ['HD 116798', 'An observer mistook this star for a planet in 1722.'],
  ['HD 240429', 'This star is one of a pair that move together through space. Astronomers studied their spectra in 2018.'],
  ['HD 240430', 'Spectroscopy in 2018 explored this star and its companion, which share a common motion through space.'],
  ['V*4647 Sgr', 'A nebula surrounds this blue supergiant, tracing the outline of a pistol.'],
  ['HR 5958', 'This recurrent nova has flared more than once. Astronomers recorded one of its eruptions in 1866.'],
  ['PSR B0633+17', 'This object emits gamma rays, a form of light far more energetic than the visible light our eyes detect.'],
  ['GJ 699', 'This star holds the record for apparent motion across the sky among stars. E. E. Barnard measured its rapid movement in 1916.'],
  ['GJ 551', 'Our nearest stellar neighbour beyond the Sun moves across the sky alongside the other stars of Alpha Centauri.'],
])

const references = new Map([
  ['HR 1880', ['This is the fainter member of the close pair in Lambda Orionis. A telescope also reveals a third star farther out.',
    'Sky & Telescope · Winter triples', 'https://skyandtelescope.org/astronomy-news/winters-finest-triple-stars/']],
  ['HR 6730', ['The two stars of 95 Herculis appear nearly equal in brightness but differ in colour. Only about six arcseconds separate them on the sky.',
    'Sky & Telescope · Double stars', 'https://skyandtelescope.org/stargazing-and-observing/celestial-objects-to-watch/double-stars/colored-double-stars-real-and-imagined/']],
  ['HR 4375', ['The motion of the two visible stars in this system enabled Félix Savary to calculate the first orbit of a binary star.',
    'Stelle Doppie · Xi Ursae Majoris', 'https://www.stelledoppie.it/index2.php?iddoppia=50368&menu=29']],
  ['TrES-3 Parent Star', ['A gas giant nearly twice as massive as Jupiter races around this star in just 1.3 Earth days.',
    'NASA · TrES-3 b', 'https://science.nasa.gov/exoplanet-catalog/tres-3-b/']],
  ['HD 133086', ['The planet Halla orbits so close to this giant that astronomers are investigating how it escaped being swallowed as the star expanded.',
    'NASA · Halla', 'https://science.nasa.gov/universe/exoplanets/discovery-alert-the-planet-that-shouldnt-be-there/']],
])

function caption(astrophysics, ...sources) {
  return { astrophysics, sources, review: '', suggestions: '', catalogFallback: true }
}

function rounded(value) {
  return value.toLocaleString('en-US', { maximumSignificantDigits: 3 })
}

export function systemFact(star) {
  if (star.name === 'Siwarha' && star.bayer === 'α Ori B') {
    return caption('This star and the red supergiant Betelgeuse orbit a common centre of mass. Astronomers designate this companion Alpha Orionis B.', names)
  }
  const ref = references.get(star.designation)
  if (ref) return caption(ref[0], { title: ref[1], url: ref[2] })
  const note = notes.get(star.designation)
  if (note) return caption(note, names)
  const matches = planets.filter(p => p.hostname === star.designation)
  if (!matches.length) return null
  const p = matches[0]
  const source = {
    title: 'NASA Exoplanet Archive · ' + p.hostname,
    url: 'https://exoplanetarchive.ipac.caltech.edu/overview/' + encodeURIComponent(p.hostname),
  }
  if (p.discoverymethod === 'Imaging') {
    return caption('Astronomers directly imaged ' + p.pl_name + ', a faint companion to this star.', source)
  }
  const periods = matches.filter(x => x.pl_orbperlim === 0 && x.pl_orbper > 0)
    .map(x => x.pl_orbper).sort((a, b) => a - b)
  if (!periods.length) return null
  if (periods.length > 1) {
    return caption(`This star hosts at least ${periods.length} planets. Their orbital periods range from about ${rounded(periods[0])} to ${rounded(periods.at(-1))} Earth days.`, source)
  }
  const period = periods[0]
  const duration = period < 1 ? rounded(period * 24) + ' hours' : rounded(period) + ' Earth days'
  const method = p.discoverymethod === 'Transit'
    ? 'Astronomers detected it by the dip in starlight as it crosses the star’s face.'
    : 'Its gravity makes the star wobble, shifting the lines in the star’s spectrum.'
  return caption(`A planet circles this star in about ${duration}. ${method}`, source)
}

export function measurementFact(star) {
  const { luminosity, distance } = star
  if (Number.isFinite(luminosity) && luminosity > 0) {
    if (luminosity < 1) return caption(`This star radiates about ${rounded(luminosity * 100)}% as much energy each second as the Sun does.`, catalog)
    if (luminosity >= 60) {
      const minutes = luminosity / 60
      const time = minutes >= 24 ? rounded(minutes / 24) + ' days' : rounded(minutes) + ' hours'
      return caption(`In one minute this star radiates about as much energy as the Sun releases in ${time}.`, catalog)
    }
    return caption(`The Sun would take about ${rounded(luminosity)} minutes to radiate as much energy as this star releases in one minute.`, catalog)
  }
  if (star.name && Number.isFinite(distance) && distance >= 1) {
    const angle = rounded(3261.56 / distance)
    return caption(`As Earth orbits the Sun, this star appears to shift against the distant sky. Its distance implies a parallax of about ${angle} milliarcseconds.`, catalog, glossary)
  }
  return null
}
