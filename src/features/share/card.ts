/**
 * Square share images (1080 × 1080) drawn in the browser, so they can be sent on WhatsApp like a photo.
 * Everything on the card comes from public data already on the page.
 */

export type CardTone = 'good' | 'warn' | 'bad' | 'neutral'

export type CardSpec = {
  /** Public photo of the problem, if any; drawn across the top. */
  photoUrl?: string | null
  eyebrow: string
  title: string
  status?: { text: string; tone: CardTone } | null
  stats: { value: string; label: string }[]
  /** One big figure for the empty middle of a card without a photo, e.g. a score. */
  hero?: { value: string; suffix: string; label: string; tone: CardTone } | null
  /** Usually the page address, shown at the bottom. */
  footer: string
}

export const CARD_SIZE = 1080
const PAD = 72
const ink = { text: '#17261e', muted: '#55615a', brand: '#1d5737', line: '#dfe7e2', paper: '#ffffff', band: '#f2f6f3' }
const tones: Record<CardTone, { fg: string; bg: string }> = {
  good: { fg: '#065f46', bg: '#d1fae5' },
  warn: { fg: '#854d0e', bg: '#fef3c7' },
  bad: { fg: '#991b1b', bg: '#fee2e2' },
  neutral: { fg: '#334155', bg: '#e2e8f0' },
}

/**
 * Splits text into at most `maxLines` lines that fit `width`; the last line ends with "…" when text is cut.
 * Breaks between words; a single over-long word is cut by characters.
 */
export function wrapLines(text: string, width: number, maxLines: number, measure: (s: string) => number) {
  const words = text.trim().split(/\s+/).filter(Boolean)
  const lines: string[] = []
  let current = ''
  let k = 0
  while (k < words.length && lines.length < maxLines) {
    const word = words[k]!
    const next = current ? `${current} ${word}` : word
    if (measure(next) <= width) {
      current = next
      k++
    } else if (current) {
      lines.push(current)
      current = ''
    } else {
      // One word wider than the line: cut it.
      let cut = word
      while (cut.length > 1 && measure(cut) > width) cut = cut.slice(0, -1)
      lines.push(cut)
      words[k] = word.slice(cut.length)
      if (!words[k]) k++
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current)
    current = ''
  }
  if ((current !== '' || k < words.length) && lines.length > 0) {
    let last = lines[lines.length - 1]!
    while (last.length > 1 && measure(`${last}…`) > width) last = last.slice(0, -1).trimEnd()
    lines[lines.length - 1] = `${last}…`
  }
  return lines
}

function fontFamily() {
  if (typeof document === 'undefined') return 'sans-serif'
  return getComputedStyle(document.body).fontFamily || 'sans-serif'
}

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('image'))
    img.src = src
  })
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

function draw(ctx: CanvasRenderingContext2D, spec: CardSpec, photo: HTMLImageElement | null) {
  const family = fontFamily()
  const font = (weight: number, size: number) => `${weight} ${size}px ${family}`
  const inner = CARD_SIZE - PAD * 2
  ctx.fillStyle = ink.paper
  ctx.fillRect(0, 0, CARD_SIZE, CARD_SIZE)
  ctx.textBaseline = 'alphabetic'

  // Top: the photo, or a plain brand band.
  let y: number
  if (photo) {
    const h = 430
    const scale = Math.max(CARD_SIZE / photo.width, h / photo.height)
    const w = photo.width * scale
    const ph = photo.height * scale
    ctx.save()
    ctx.beginPath()
    ctx.rect(0, 0, CARD_SIZE, h)
    ctx.clip()
    ctx.drawImage(photo, (CARD_SIZE - w) / 2, (h - ph) / 2, w, ph)
    ctx.restore()
    y = h + 64
  } else {
    ctx.fillStyle = ink.brand
    ctx.fillRect(0, 0, CARD_SIZE, 24)
    y = 24 + 88
  }

  ctx.fillStyle = ink.muted
  ctx.font = font(600, 32)
  for (const line of wrapLines(spec.eyebrow, inner, 1, (s) => ctx.measureText(s).width)) {
    ctx.fillText(line, PAD, y)
    y += 40
  }
  y += 22

  ctx.fillStyle = ink.text
  const titleSize = photo ? 54 : 66
  ctx.font = font(700, titleSize)
  for (const line of wrapLines(spec.title, inner, photo ? 2 : 3, (s) => ctx.measureText(s).width)) {
    ctx.fillText(line, PAD, y + titleSize * 0.8)
    y += titleSize * 1.18
  }
  y += 18

  if (spec.status) {
    const tone = tones[spec.status.tone]
    ctx.font = font(600, 30)
    const w = Math.min(inner, ctx.measureText(spec.status.text).width + 48)
    ctx.fillStyle = tone.bg
    roundRect(ctx, PAD, y, w, 56, 28)
    ctx.fill()
    ctx.fillStyle = tone.fg
    ctx.fillText(wrapLines(spec.status.text, w - 48, 1, (s) => ctx.measureText(s).width)[0] ?? '', PAD + 24, y + 38)
    y += 56
  }

  // Figures sit just above the footer band so every card lines up the same way.
  const footerTop = CARD_SIZE - 118
  if (spec.hero && !photo) {
    const base = y + 230
    ctx.fillStyle = tones[spec.hero.tone].fg
    ctx.font = font(800, 200)
    ctx.fillText(spec.hero.value, PAD - 8, base)
    const w = ctx.measureText(spec.hero.value).width
    ctx.fillStyle = ink.muted
    ctx.font = font(600, 56)
    ctx.fillText(spec.hero.suffix, PAD + w + 4, base)
    ctx.font = font(500, 30)
    ctx.fillText(wrapLines(spec.hero.label, inner, 1, (t) => ctx.measureText(t).width)[0] ?? '', PAD, base + 52)
  }
  const stats = spec.stats.slice(0, 3)
  if (stats.length > 0) {
    const top = footerTop - 214
    const col = inner / stats.length
    ctx.strokeStyle = ink.line
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(PAD, top - 28)
    ctx.lineTo(CARD_SIZE - PAD, top - 28)
    ctx.stroke()
    stats.forEach((s, i) => {
      const x = PAD + col * i
      ctx.fillStyle = ink.text
      ctx.font = font(700, 64)
      ctx.fillText(wrapLines(s.value, col - 24, 1, (t) => ctx.measureText(t).width)[0] ?? '', x, top + 56)
      ctx.fillStyle = ink.muted
      ctx.font = font(500, 28)
      wrapLines(s.label, col - 32, 3, (t) => ctx.measureText(t).width).forEach((line, n) => ctx.fillText(line, x, top + 104 + n * 36))
    })
  }

  ctx.fillStyle = ink.band
  ctx.fillRect(0, footerTop, CARD_SIZE, CARD_SIZE - footerTop)
  ctx.fillStyle = ink.brand
  ctx.font = font(800, 38)
  ctx.fillText('Drushtikona', PAD, footerTop + 72)
  const brandWidth = ctx.measureText('Drushtikona').width
  ctx.fillStyle = ink.muted
  ctx.font = font(500, 28)
  const url = wrapLines(spec.footer, inner - brandWidth - 40, 1, (s) => ctx.measureText(s).width)[0] ?? ''
  ctx.textAlign = 'right'
  ctx.fillText(url, CARD_SIZE - PAD, footerTop + 70)
  ctx.textAlign = 'left'
}

function toBlob(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('canvas'))), 'image/png'),
  )
}

/** Draws the card as a PNG. If the photo cannot be used (offline, blocked), the card is drawn without it. */
export async function drawShareCard(spec: CardSpec): Promise<Blob> {
  await document.fonts?.ready
  const canvas = document.createElement('canvas')
  canvas.width = CARD_SIZE
  canvas.height = CARD_SIZE
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('canvas')
  const photo = spec.photoUrl ? await loadImage(spec.photoUrl).catch(() => null) : null
  draw(ctx, spec, photo)
  try {
    return await toBlob(canvas)
  } catch {
    // A photo served without permission to reuse it "taints" the canvas; draw again without it.
    draw(ctx, spec, null)
    return toBlob(canvas)
  }
}
