export type ImagePalette = {
  primary: string
  secondary: string
  softBg: string
  glowRgba: string
}

const DEFAULT_PALETTE: ImagePalette = {
  primary: '#6b85f8',
  secondary: '#14cfc4',
  softBg: '#eef1fe',
  glowRgba: 'rgba(107, 133, 248, 0.22)'
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255
  const gn = g / 255
  const bn = b / 255
  const max = Math.max(rn, gn, bn)
  const min = Math.min(rn, gn, bn)
  const l = (max + min) / 2
  if (max === min) return [0, 0, l]
  const d = max - min
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  let h = 0
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0)
  else if (max === gn) h = (bn - rn) / d + 2
  else h = (rn - gn) / d + 4
  return [h / 6, s, l]
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const hue = ((h % 1) + 1) % 1
  if (s === 0) {
    const v = Math.round(l * 255)
    return [v, v, v]
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s
  const p = 2 * l - q
  const hue2rgb = (t: number) => {
    let tt = t
    if (tt < 0) tt += 1
    if (tt > 1) tt -= 1
    if (tt < 1 / 6) return p + (q - p) * 6 * tt
    if (tt < 1 / 2) return q
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6
    return p
  }
  return [
    Math.round(hue2rgb(hue + 1 / 3) * 255),
    Math.round(hue2rgb(hue) * 255),
    Math.round(hue2rgb(hue - 1 / 3) * 255)
  ]
}

export async function extractImagePalette(src: string): Promise<ImagePalette> {
  if (typeof document === 'undefined' || !src) return DEFAULT_PALETTE
  return new Promise((resolve) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      try {
        const size = 36
        const canvas = document.createElement('canvas')
        canvas.width = size
        canvas.height = size
        const ctx = canvas.getContext('2d')
        if (!ctx) return resolve(DEFAULT_PALETTE)
        ctx.drawImage(img, 0, 0, size, size)
        const data = ctx.getImageData(0, 0, size, size).data

        // 12 hue buckets weighted by vibrancy to skip white plates, shadows, and dull gray pixels
        const buckets = Array.from({ length: 12 }, () => ({ w: 0, r: 0, g: 0, b: 0 }))
        let fallbackR = 0, fallbackG = 0, fallbackB = 0, fallbackCount = 0

        for (let i = 0; i < data.length; i += 4) {
          const a = data[i + 3]
          if (a < 140) continue
          const r = data[i]
          const g = data[i + 1]
          const b = data[i + 2]
          const max = Math.max(r, g, b)
          const min = Math.min(r, g, b)
          const delta = max - min

          // Skip pure white / ceramic plate highlights and near-black shadows
          if (max > 235 && delta < 28) continue
          if (max < 28) continue

          fallbackR += r
          fallbackG += g
          fallbackB += b
          fallbackCount++

          const [h, s, l] = rgbToHsl(r, g, b)
          // Skip low-saturation gray/beige tableware pixels
          if (s < 0.16 || l > 0.88 || l < 0.12) continue

          // Favor appetizing mid-lightness, high-saturation food colors
          const lightnessScore = 1 - Math.abs(l - 0.5) * 1.35
          const weight = (s * s) * Math.max(0.15, lightnessScore)
          const idx = Math.min(11, Math.floor(h * 12))
          buckets[idx].w += weight
          buckets[idx].r += r * weight
          buckets[idx].g += g * weight
          buckets[idx].b += b * weight
        }

        const best = buckets.reduce((acc, cur) => (cur.w > acc.w ? cur : acc), buckets[0])
        let r: number
        let g: number
        let b: number

        if (best.w > 0.25) {
          r = Math.round(best.r / best.w)
          g = Math.round(best.g / best.w)
          b = Math.round(best.b / best.w)
        } else if (fallbackCount > 0) {
          r = Math.round(fallbackR / fallbackCount)
          g = Math.round(fallbackG / fallbackCount)
          b = Math.round(fallbackB / fallbackCount)
        } else {
          return resolve(DEFAULT_PALETTE)
        }

        // Boost vibrancy gently so the extracted food glow reads clearly on Liquid Glass cards
        const [h, s, l] = rgbToHsl(r, g, b)
        const vividS = Math.min(0.86, Math.max(0.42, s * 1.15))
        const vividL = Math.min(0.6, Math.max(0.42, l))
        const [pr, pg, pb] = hslToRgb(h, vividS, vividL)
        const [sr, sg, sb] = hslToRgb(h + 0.08, Math.min(0.82, vividS * 0.92), Math.min(0.68, vividL + 0.08))

        resolve({
          primary: `rgb(${pr}, ${pg}, ${pb})`,
          secondary: `rgb(${sr}, ${sg}, ${sb})`,
          softBg: `rgba(${pr}, ${pg}, ${pb}, 0.13)`,
          glowRgba: `rgba(${pr}, ${pg}, ${pb}, 0.28)`
        })
      } catch {
        resolve(DEFAULT_PALETTE)
      }
    }
    img.onerror = () => resolve(DEFAULT_PALETTE)
    img.src = src
  })
}

export type SharePosterOptions = {
  badge?: string
  title: string
  subtitle: string
  primaryStat: string
  primaryUnit: string
  stats: { label: string; value: string }[]
  photoUrl?: string
  accent?: string
}

function loadImageSafe(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    const timer = window.setTimeout(() => resolve(null), 2500)
    img.onload = () => {
      window.clearTimeout(timer)
      resolve(img)
    }
    img.onerror = () => {
      window.clearTimeout(timer)
      resolve(null)
    }
    img.src = src
  })
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number
) {
  const ir = img.naturalWidth / Math.max(1, img.naturalHeight)
  const tr = w / Math.max(1, h)
  let sx = 0
  let sy = 0
  let sw = img.naturalWidth
  let sh = img.naturalHeight
  if (ir > tr) {
    sw = img.naturalHeight * tr
    sx = (img.naturalWidth - sw) / 2
  } else {
    sh = img.naturalWidth / tr
    sy = (img.naturalHeight - sh) / 2
  }
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h)
}

function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text
  let out = text
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1)
  }
  return `${out}…`
}

export async function renderLiquidSharePoster(opts: SharePosterOptions): Promise<string> {
  const W = 780
  const H = 1080
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')!
  const accent = opts.accent ?? '#6b85f8'

  // 1. Diffused Aurora Backdrop
  const baseGrad = ctx.createLinearGradient(0, 0, W, H)
  baseGrad.addColorStop(0, '#eef2ff')
  baseGrad.addColorStop(0.45, '#f6f8fe')
  baseGrad.addColorStop(1, '#e6faf7')
  ctx.fillStyle = baseGrad
  ctx.fillRect(0, 0, W, H)

  const orb1 = ctx.createRadialGradient(140, 120, 20, 140, 120, 440)
  orb1.addColorStop(0, 'rgba(107, 133, 248, 0.34)')
  orb1.addColorStop(0.6, 'rgba(161, 140, 248, 0.14)')
  orb1.addColorStop(1, 'rgba(107, 133, 248, 0)')
  ctx.fillStyle = orb1
  ctx.fillRect(0, 0, W, H)

  const orb2 = ctx.createRadialGradient(670, 220, 20, 670, 220, 380)
  orb2.addColorStop(0, 'rgba(20, 207, 196, 0.28)')
  orb2.addColorStop(0.65, 'rgba(84, 168, 248, 0.12)')
  orb2.addColorStop(1, 'rgba(20, 207, 196, 0)')
  ctx.fillStyle = orb2
  ctx.fillRect(0, 0, W, H)

  const orb3 = ctx.createRadialGradient(390, 960, 20, 390, 960, 460)
  orb3.addColorStop(0, 'rgba(248, 168, 72, 0.18)')
  orb3.addColorStop(0.6, 'rgba(107, 133, 248, 0.1)')
  orb3.addColorStop(1, 'rgba(248, 168, 72, 0)')
  ctx.fillStyle = orb3
  ctx.fillRect(0, 0, W, H)

  // 2. Main Apple Liquid Glass Card with ambient shadow & Fresnel rim
  const cardX = 44
  const cardY = 48
  const cardW = W - 88
  const cardH = H - 96

  ctx.save()
  ctx.shadowColor = 'rgba(11, 26, 51, 0.13)'
  ctx.shadowBlur = 46
  ctx.shadowOffsetY = 20
  const cardFill = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY + cardH)
  cardFill.addColorStop(0, 'rgba(255, 255, 255, 0.88)')
  cardFill.addColorStop(0.55, 'rgba(252, 253, 255, 0.78)')
  cardFill.addColorStop(1, 'rgba(245, 249, 255, 0.84)')
  ctx.fillStyle = cardFill
  ctx.beginPath()
  ctx.roundRect(cardX, cardY, cardW, cardH, 44)
  ctx.fill()
  ctx.restore()

  // Specular top-left diagonal glass sheen inside card
  ctx.save()
  ctx.beginPath()
  ctx.roundRect(cardX, cardY, cardW, cardH, 44)
  ctx.clip()
  const sheen = ctx.createLinearGradient(cardX, cardY, cardX + 340, cardY + 340)
  sheen.addColorStop(0, 'rgba(255, 255, 255, 0.65)')
  sheen.addColorStop(0.45, 'rgba(255, 255, 255, 0.08)')
  sheen.addColorStop(1, 'rgba(255, 255, 255, 0)')
  ctx.fillStyle = sheen
  ctx.fillRect(cardX, cardY, cardW, 380)
  ctx.restore()

  // Fresnel luminous stroke
  const rimGrad = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY + cardH)
  rimGrad.addColorStop(0, 'rgba(255, 255, 255, 0.96)')
  rimGrad.addColorStop(0.5, 'rgba(107, 133, 248, 0.22)')
  rimGrad.addColorStop(1, 'rgba(255, 255, 255, 0.72)')
  ctx.strokeStyle = rimGrad
  ctx.lineWidth = 2.5
  ctx.beginPath()
  ctx.roundRect(cardX + 1.25, cardY + 1.25, cardW - 2.5, cardH - 2.5, 43)
  ctx.stroke()

  // 3. Top Badge Pill
  const badgeText = opts.badge ?? 'VelaFit · 吃与练打卡'
  ctx.font = '600 22px -apple-system, BlinkMacSystemFont, "PingFang SC", system-ui, sans-serif'
  const badgeW = Math.min(cardW - 104, ctx.measureText(badgeText).width + 44)
  ctx.fillStyle = 'rgba(107, 133, 248, 0.12)'
  ctx.beginPath()
  ctx.roundRect(92, 96, badgeW, 44, 22)
  ctx.fill()
  ctx.strokeStyle = 'rgba(107, 133, 248, 0.26)'
  ctx.lineWidth = 1.5
  ctx.stroke()
  ctx.fillStyle = '#4a63d8'
  ctx.fillText(badgeText, 114, 126)

  // 4. Title & Subtitle
  const photoImg = opts.photoUrl ? await loadImageSafe(opts.photoUrl) : null
  const heroTextMaxW = photoImg ? 374 : cardW - 104

  ctx.fillStyle = '#0b1a33'
  ctx.font = '800 46px -apple-system, BlinkMacSystemFont, "PingFang SC", system-ui, sans-serif'
  ctx.fillText(fitText(ctx, opts.title, cardW - 104), 92, 208)

  ctx.fillStyle = '#5b6577'
  ctx.font = '500 25px -apple-system, BlinkMacSystemFont, "PingFang SC", system-ui, sans-serif'
  ctx.fillText(fitText(ctx, opts.subtitle, cardW - 104), 92, 252)

  // 5. Hero Stat + Optional Rounded Photo Thumbnail
  const heroTopY = 304
  if (photoImg) {
    const px = 486
    const py = heroTopY
    const ps = 202
    ctx.save()
    ctx.shadowColor = 'rgba(11, 26, 51, 0.18)'
    ctx.shadowBlur = 28
    ctx.shadowOffsetY = 12
    ctx.beginPath()
    ctx.roundRect(px, py, ps, ps, 32)
    ctx.fillStyle = '#ffffff'
    ctx.fill()
    ctx.restore()

    ctx.save()
    ctx.beginPath()
    ctx.roundRect(px + 4, py + 4, ps - 8, ps - 8, 28)
    ctx.clip()
    drawCoverImage(ctx, photoImg, px + 4, py + 4, ps - 8, ps - 8)
    ctx.restore()

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.roundRect(px + 4, py + 4, ps - 8, ps - 8, 28)
    ctx.stroke()
  }

  // Primary stat glow halo
  const statGlow = ctx.createRadialGradient(210, 392, 10, 210, 392, 170)
  statGlow.addColorStop(0, 'rgba(107, 133, 248, 0.14)')
  statGlow.addColorStop(1, 'rgba(107, 133, 248, 0)')
  ctx.fillStyle = statGlow
  ctx.fillRect(72, 280, 340, 220)

  ctx.fillStyle = accent
  ctx.font = '800 94px "SF Pro Rounded", -apple-system, BlinkMacSystemFont, system-ui, sans-serif'
  ctx.fillText(fitText(ctx, opts.primaryStat, heroTextMaxW), 92, 418)

  ctx.fillStyle = '#5b6577'
  ctx.font = '600 28px -apple-system, BlinkMacSystemFont, "PingFang SC", system-ui, sans-serif'
  ctx.fillText(fitText(ctx, opts.primaryUnit, heroTextMaxW), 94, 466)

  // 6. 2×2 Liquid Glass Stat Cards
  const gridStartY = 548
  const cellW = 286
  const cellH = 142
  const gapX = 24
  const gapY = 24
  const dotColors = ['#f87050', '#14cfc4', '#f8a848', '#a18cf8']

  opts.stats.slice(0, 4).forEach((st, idx) => {
    const col = idx % 2
    const row = Math.floor(idx / 2)
    const x = 92 + col * (cellW + gapX)
    const y = gridStartY + row * (cellH + gapY)

    ctx.save()
    ctx.shadowColor = 'rgba(11, 26, 51, 0.06)'
    ctx.shadowBlur = 18
    ctx.shadowOffsetY = 8
    const cGrad = ctx.createLinearGradient(x, y, x, y + cellH)
    cGrad.addColorStop(0, 'rgba(255, 255, 255, 0.92)')
    cGrad.addColorStop(1, 'rgba(241, 245, 252, 0.76)')
    ctx.fillStyle = cGrad
    ctx.beginPath()
    ctx.roundRect(x, y, cellW, cellH, 26)
    ctx.fill()
    ctx.restore()

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)'
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.roundRect(x + 0.75, y + 0.75, cellW - 1.5, cellH - 1.5, 25.5)
    ctx.stroke()

    ctx.strokeStyle = 'rgba(11, 26, 51, 0.06)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.roundRect(x, y, cellW, cellH, 26)
    ctx.stroke()

    // Semantic dot
    ctx.fillStyle = dotColors[idx % dotColors.length]
    ctx.beginPath()
    ctx.arc(x + 30, y + 40, 6, 0, Math.PI * 2)
    ctx.fill()

    ctx.fillStyle = '#5b6577'
    ctx.font = '600 22px -apple-system, BlinkMacSystemFont, "PingFang SC", system-ui, sans-serif'
    ctx.fillText(fitText(ctx, st.label, cellW - 64), x + 46, y + 48)

    ctx.fillStyle = '#0b1a33'
    ctx.font = '800 36px "SF Pro Rounded", -apple-system, BlinkMacSystemFont, system-ui, sans-serif'
    ctx.fillText(fitText(ctx, st.value, cellW - 48), x + 26, y + 106)
  })

  // 7. Footer Brand Mark
  const footY = 924
  ctx.strokeStyle = 'rgba(11, 26, 51, 0.08)'
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(92, footY)
  ctx.lineTo(W - 92, footY)
  ctx.stroke()

  const orbLogo = ctx.createLinearGradient(92, footY + 26, 130, footY + 64)
  orbLogo.addColorStop(0, '#6b85f8')
  orbLogo.addColorStop(0.55, '#14cfc4')
  orbLogo.addColorStop(1, '#a18cf8')
  ctx.fillStyle = orbLogo
  ctx.beginPath()
  ctx.roundRect(92, footY + 28, 38, 38, 13)
  ctx.fill()

  ctx.fillStyle = '#ffffff'
  ctx.font = '800 22px "SF Pro Rounded", -apple-system, system-ui, sans-serif'
  ctx.fillText('O', 103, footY + 55)

  ctx.fillStyle = '#0b1a33'
  ctx.font = '700 23px -apple-system, BlinkMacSystemFont, "PingFang SC", system-ui, sans-serif'
  ctx.fillText('VelaFit', 144, footY + 52)

  ctx.fillStyle = '#687384'
  ctx.font = '500 20px -apple-system, BlinkMacSystemFont, "PingFang SC", system-ui, sans-serif'
  ctx.fillText('全部功能免费的智能饮食与训练伙伴', 222, footY + 52)

  return canvas.toDataURL('image/png')
}
