import { drawStars } from './stars.js'
// Card layout spec — keep in sync with NOTES.md
export const CARD = {
  size: 1000,
  banner: {
    top: 52,
    height: 117,
    // orange, opacity fades left -> right
    color: [255, 140, 0],
    opacityStart: 0.6,
    opacityEnd: 0.1,
  },
  name: {
    paddingLeft: 80,
    maxFontSize: 64,
    font: 'Calibri, Carlito, sans-serif',
    weight: 700,
    color: '#62E1F1',
    nativeGap: 24, // space between the name and its original-script spelling
    nativeWeight: 400,
  },
  // "Etymology:" / "Astrophysics:" sections under the banner
  sections: {
    top: 220, // y of the first line (banner ends at 169)
    paddingLeft: 75,
    paddingRight: 80,
    fontSize: 30, // label size; shrinks automatically if text is too long
    textFontSize: 26, // white content size (scales together with the label)
    minFontSize: 14,
    lineHeight: 33, // at the label size, scales with font size
    bottomMargin: 165, // text never goes below y = 950
    gap: 10, // extra space between the two sections
    font: 'Calibri, Carlito, sans-serif',
    labelWeight: 700,
    labelColor: '#62E1F1',
    textWeight: 400,
    textColor: '#ffffff',
  },
  // 2 x 8 data table under the Astrophysics text
  table: {
    gapAbove: 20, // from the bottom of the last Astrophysics line
    left: 78,
    colWidths: [250, 160],
    rowHeight: 53,
    cellPadding: 8,
    fontSize: 24,
    font: 'Calibri, Carlito, sans-serif',
    labelWeight: 700,
    labelColor: '#ffffff',
    valueWeight: 700,
    valueColor: '#ffffff',
    aiValueColor: '#FF4433', // values filled in by the AI (not from the source website)
    lineColor: 'rgba(255,255,255,0.6)',
    lineWidth: 1.5,
  },
}

export const SECTION_LABELS = ['Etymology:', 'Astrophysics:']

export const TABLE_ROWS = [
  'Constellation',
  'Hipparcos Name',
  'Apparent mag (V)',
  'Spectral type',
  'Mass',
  'Radius',
  'Temperature',
  'Distance',
]

export async function loadArtwork() {
  const images = await Promise.all(Array.from({ length: 11 }, (_, i) =>
    loadImage(`${import.meta.env.BASE_URL}wgsn/Picture${i + 1}.png`)
  ))
  const atlas = await loadImage(import.meta.env.BASE_URL + "stars.png")
  return { atlas, icons: images.slice(0, 8), logo: images[8], background: images[9], banner: images[10] }
}

export function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = reject
    img.src = src
  })
}

// Draw the full card onto a 1000x1000 canvas
export function drawCard(canvas, { artwork, name, nativeName = '', etymology = '', astrophysics = '', tableValues = [], aiCells = [] }) {
  const { background, icons } = artwork
  const { size, banner, name: n } = CARD
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  ctx.clearRect(0, 0, size, size)

  // Background: scale to cover 1000x1000 (center-crop if not square)
  if (background) {
    const scale = Math.max(size / background.width, size / background.height)
    const w = background.width * scale
    const h = background.height * scale
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(background, (size - w) / 2, (size - h) / 2, w, h)
  } else {
    ctx.fillStyle = '#050812'
    ctx.fillRect(0, 0, size, size)
  }

  // Name banner
  ctx.drawImage(artwork.banner, 0, banner.top, size, banner.height)

  // Name text + original-script spelling after it (e.g. "Weixiu 胃宿"), shrunk together to fit
  if (name) {
    let fontSize = n.maxFontSize
    const maxWidth = 670
    const nameFont = (fs) => `${n.weight} ${fs}px ${n.font}`
    const nativeFont = (fs) => `${n.nativeWeight} ${fs}px ${n.font}`
    let nameW
    do {
      ctx.font = nameFont(fontSize)
      nameW = ctx.measureText(name).width
      let total = nameW
      if (nativeName) {
        ctx.font = nativeFont(fontSize)
        total += n.nativeGap * (fontSize / n.maxFontSize) + ctx.measureText(nativeName).width
      }
      if (total <= maxWidth) break
      fontSize -= 2
    } while (fontSize > 12)
    const y = banner.top + banner.height / 2
    ctx.fillStyle = n.color
    ctx.textBaseline = 'middle'
    ctx.font = nameFont(fontSize)
    ctx.fillText(name, n.paddingLeft, y)
    if (nativeName) {
      ctx.font = nativeFont(fontSize)
      ctx.fillText(nativeName, n.paddingLeft + nameW + n.nativeGap * (fontSize / n.maxFontSize), y)
    }
  }

  // Sections: cyan label followed by white text, word-wrapped.
  // Shrink the font until the sections + the table below them fit above the bottom margin.
  const s = CARD.sections
  const t = CARD.table
  const tableHeight = TABLE_ROWS.length * t.rowHeight
  const texts = [etymology, astrophysics]
  const bottomLimit = size - s.bottomMargin - t.gapAbove - tableHeight
  let fontSize = s.fontSize
  while (fontSize > s.minFontSize && layoutSections(ctx, texts, fontSize, false) > bottomLimit) {
    fontSize -= 1
  }
  const sectionsBottom = layoutSections(ctx, texts, fontSize, true)

  const top = Math.max(385, sectionsBottom + t.gapAbove)
  drawStars(ctx, artwork, name, tableValues, top, top + tableHeight)
  ctx.fillStyle = "rgba(6, 9, 20, .52)"
  ctx.fillRect(t.left, top, t.colWidths[0] + t.colWidths[1], tableHeight)
  drawTable(ctx, top, tableValues, aiCells, icons)
}

function drawTable(ctx, top, values, aiCells, icons) {
  const t = CARD.table
  const [w1, w2] = t.colWidths
  const width = w1 + w2
  const height = TABLE_ROWS.length * t.rowHeight

  // Grid lines
  ctx.strokeStyle = t.lineColor
  ctx.lineWidth = t.lineWidth
  ctx.beginPath()
  for (let i = 0; i <= TABLE_ROWS.length; i++) {
    const y = top + i * t.rowHeight
    ctx.moveTo(t.left, y)
    ctx.lineTo(t.left + width, y)
  }
  for (const x of [t.left, t.left + w1, t.left + width]) {
    ctx.moveTo(x, top)
    ctx.lineTo(x, top + height)
  }
  ctx.stroke()

  // Cell text, vertically centered; shrinks if it doesn't fit the cell width
  ctx.textBaseline = 'middle'
  const cellText = (text, x, cellW, y, weight, color, center = false) => {
    if (!text) return
    const maxW = cellW - t.cellPadding * 2
    let fs = t.fontSize
    do {
      ctx.font = `${weight} ${fs}px ${t.font}`
      if (ctx.measureText(text).width <= maxW) break
      fs -= 1
    } while (fs > 10)
    ctx.fillStyle = color
    ctx.textAlign = center ? 'center' : 'left'
    ctx.fillText(text, center ? x + cellW / 2 : x + t.cellPadding, y)
    ctx.textAlign = 'left'
  }
  TABLE_ROWS.forEach((label, i) => {
    const cy = top + i * t.rowHeight + t.rowHeight / 2
    const icon = icons[i]
    const scale = Math.min(37 / icon.width, 37 / icon.height)
    const w = icon.width * scale
    const h = icon.height * scale
    ctx.drawImage(icon, t.left + w1 - 24 - w / 2, cy - h / 2, w, h)
    cellText(label, t.left, w1 - 42, cy, t.labelWeight, t.labelColor)
    cellText(values[i] || '', t.left + w1, w2, cy, t.valueWeight, aiCells[i] ? t.aiValueColor : t.valueColor, true)
  })
}

// Lays out (and optionally draws) both sections at a font size.
// Returns the y of the bottom of the last line.
function layoutSections(ctx, texts, fontSize, draw) {
  const s = CARD.sections
  const k = fontSize / s.fontSize
  const lineHeight = s.lineHeight * k
  const gap = s.gap * k
  let y = s.top
  texts.forEach((text, i) => {
    y = labeledParagraph(ctx, SECTION_LABELS[i], text, y, fontSize, lineHeight, draw)
    if (i < texts.length - 1) y += gap
  })
  // y is the baseline of the next (empty) line; bottom of text is ~a line above that
  return y - lineHeight + fontSize * 0.25
}

// "Label: text..." wrapping within the section width. Returns the baseline y of the next line.
function labeledParagraph(ctx, label, text, y, fontSize, lineHeight, draw) {
  const s = CARD.sections
  const left = s.paddingLeft
  const right = CARD.size - s.paddingRight
  ctx.textBaseline = 'alphabetic'

  const labelFont = `${s.labelWeight} ${fontSize}px ${s.font}`
  const textFont = `${s.textWeight} ${(fontSize * s.textFontSize) / s.fontSize}px ${s.font}`
  ctx.font = textFont
  const space = ctx.measureText(' ').width

  // 1) Break into visual lines. Each line: { items: [{ text, font, color, w, gapBefore }], wrapped }
  //    `wrapped` = the line ended because it was full (gets justified); the last line of a
  //    paragraph (before Enter or the end) stays left-aligned, like normal justified text.
  const lines = []
  let cur = { items: [], wrapped: false }
  let x = left
  const newLine = (wrapped) => {
    cur.wrapped = wrapped
    lines.push(cur)
    cur = { items: [], wrapped: false }
    x = left
  }
  const add = (text, font, color, w, gapBefore) => {
    cur.items.push({ text, font, color, w, gapBefore: gapBefore && cur.items.length > 0 })
    x += (gapBefore && cur.items.length > 1 ? space : 0) + w
  }

  ctx.font = labelFont
  add(label, labelFont, s.labelColor, ctx.measureText(label).width, false)
  ctx.font = textFont

  text.split('\n').forEach((para, pi) => {
    if (pi > 0) newLine(false)
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const w = ctx.measureText(word).width
      const lead = cur.items.length ? space : 0
      if (x + lead + w <= right) {
        add(word, textFont, s.textColor, w, true)
        continue
      }
      // Doesn't fit here: move to the next line if it fits on a whole line
      if (w <= right - left) {
        newLine(true)
        add(word, textFont, s.textColor, w, true)
        continue
      }
      // Word longer than a whole line: break it letter by letter
      let piece = ''
      let gap = true
      for (const ch of word) {
        const lead2 = gap && cur.items.length ? space : 0
        if (x + lead2 + ctx.measureText(piece + ch).width > right && (piece || cur.items.length)) {
          if (piece) add(piece, textFont, s.textColor, ctx.measureText(piece).width, gap)
          newLine(true)
          piece = ''
          gap = true
        }
        piece += ch
      }
      if (piece) add(piece, textFont, s.textColor, ctx.measureText(piece).width, gap)
    }
  })
  lines.push(cur)

  // 2) Draw, spreading leftover space across the word gaps on full lines
  lines.forEach((line, li) => {
    const ly = y + li * lineHeight
    if (!draw) return
    const gaps = line.items.filter((it) => it.gapBefore).length
    const used = line.items.reduce((sum, it) => sum + it.w + (it.gapBefore ? space : 0), 0)
    const extra = line.wrapped && gaps > 0 ? (right - left - used) / gaps : 0
    let lx = left
    for (const it of line.items) {
      if (it.gapBefore) lx += space + extra
      ctx.font = it.font
      ctx.fillStyle = it.color
      ctx.fillText(it.text, lx, ly)
      lx += it.w
    }
  })
  return y + lines.length * lineHeight
}
