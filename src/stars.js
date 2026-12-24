const classes = 'OBAFGKM'
const temperatures = [30000, 10000, 7500, 6000, 5200, 3700, 0]
const colors = ['#408fff','#92caff','#def4ff','#fff3dc','#ffd271','#ff962c','#ff451e','#ffad32']

function number(value) {
  return parseFloat(String(value).replace(/[ ,]/g, ''))
}

function disk(ctx, atlas, index, x, y, diameter, angle = 0, warmth = 0) {
  const w = atlas.width / 4
  const h = atlas.height / 2
  const side = diameter / 0.84
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(angle)
  const glow = ctx.createRadialGradient(0, 0, diameter * .45, 0, 0, diameter * .61)
  glow.addColorStop(0, colors[index])
  glow.addColorStop(.4, colors[index] + '77')
  glow.addColorStop(1, colors[index] + '00')
  ctx.fillStyle = glow
  ctx.fillRect(-side, -side, side * 2, side * 2)
  ctx.beginPath()
  ctx.arc(0, 0, side * .498, 0, Math.PI * 2)
  ctx.clip()
  ctx.drawImage(atlas, index % 4 * w, Math.floor(index / 4) * h, w, h,
    -side / 2, -side / 2, side, side)
  if (warmth) {
    ctx.globalCompositeOperation = 'soft-light'
    ctx.globalAlpha = Math.abs(warmth)
    ctx.fillStyle = warmth > 0 ? '#ff9933' : '#70bfff'
    ctx.beginPath()
    ctx.arc(0, 0, diameter / 2, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()
}

export function drawStars(ctx, { atlas, logo }, name, values, top, bottom) {
  const temp = number(values[6])
  const radius = number(values[5])
  const spectral = String(values[3] || '').trim().replace(/^(sd|d|g)(?=[OBAFGKM])/, '').toUpperCase().match(/^[OBAFGKM]/)?.[0]
  const index = spectral ? classes.indexOf(spectral)
    : temp > 0 ? temperatures.findIndex(t => temp >= t) : -1
  const showSun = index >= 0 && radius > 0 && Number.isFinite(radius)
  // Fit both disks at one common scale. Large disks extend past the frame.
  const diameter = showSun ? Math.min(650, 360 * radius) : 650
  const sun = showSun ? diameter / radius : 0
  const largeSun = sun > 110
  const logoX = largeSun ? 175 : 78
  ctx.drawImage(logo, logoX, 875, 180, 180 * logo.height / logo.width)
  if (index < 0) return

  const mid = [38000, 18000, 8700, 6700, 5700, 4500, 3200][index]
  const warmth = temp > 0 ? Math.max(-.35, Math.min(.35, (mid - temp) / mid)) : 0
  let seed = 0
  for (const char of name) seed = (seed * 31 + char.codePointAt(0)) | 0
  const angle = seed % 360 * Math.PI / 180
  disk(ctx, atlas, index, 855, 111, 140, angle, warmth)
  const left = Math.max(516, 745 - diameter / 2)
  const y = top + Math.max(210, diameter / 2 + 34)
  disk(ctx, atlas, index, left + diameter / 2, y, diameter, angle, warmth)

  ctx.save()
  ctx.font = 'bold 32px Calibri, sans-serif'
  ctx.fillStyle = '#ffe1a3'
  ctx.shadowColor = '#050812'
  ctx.shadowBlur = 6
  ctx.textBaseline = 'top'
  ctx.fillText(name, 510, top, 415)
  if (showSun) {
    if (largeSun) {
      disk(ctx, atlas, 7, 0, bottom - sun / 2 + 15, sun)
      ctx.fillText('Sun', 60, bottom + 26)
    } else {
      disk(ctx, atlas, 7, 385, 931, sun)
      ctx.textAlign = 'center'
      ctx.fillText('Sun', 385, Math.min(873, 895 - sun / 2))
    }
  }
  ctx.restore()
}
