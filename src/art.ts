import * as THREE from 'three'
import first from './assets/covers-1.webp'
import second from './assets/covers-2.webp'
import { catalog } from './catalog'

type Context = CanvasRenderingContext2D
export function paint(w: number, h: number, draw: (c: Context) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  draw(canvas.getContext('2d')!)
  const t = new THREE.CanvasTexture(canvas)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return t
}
export const colors = [
  '#ee368c',
  '#ffc24e',
  '#e4faff',
  '#ff3832',
  '#f6e7d0',
  '#ffde3d',
  '#ff4929',
  '#fff2e6',
  '#abf830',
  '#f2ffff',
  '#e52f24',
  '#ffd281',
]
export function grain(c: Context, n: number, range: number) {
  const { width: w, height: h } = c.canvas
  const image = c.getImageData(0, 0, w, h)
  const data = image.data
  const maxDelta = Math.round(255 * range)
  for (let i = 0; i < n; i++) {
    const x = (Math.random() * w) | 0
    const y = (Math.random() * h) | 0
    const alpha = Math.random() * range
    const target = Math.random() > 0.5 ? 255 : 0
    const delta = Math.round((target === 255 ? maxDelta : -maxDelta) * (alpha / range))
    const size = Math.random() > 0.5 ? 2 : 1
    for (let dy = 0; dy < size && y + dy < h; dy++) {
      for (let dx = 0; dx < size && x + dx < w; dx++) {
        const idx = ((y + dy) * w + (x + dx)) * 4
        data[idx] = Math.max(0, Math.min(255, data[idx]! + delta))
        data[idx + 1] = Math.max(0, Math.min(255, data[idx + 1]! + delta))
        data[idx + 2] = Math.max(0, Math.min(255, data[idx + 2]! + delta))
      }
    }
  }
  c.putImageData(image, 0, 0)
}
export function carpet() {
  const t = paint(768, 768, (c) => {
    c.fillStyle = '#233366'
    c.fillRect(0, 0, 768, 768)
    for (let i = 0; i < 1750; i++) {
      c.save()
      c.translate(Math.random() * 768, Math.random() * 768)
      c.rotate(Math.random() * 6.28)
      const carpetPalette = [
        '#44588e',
        '#616195',
        '#172855',
        '#15204c',
        '#34538e',
        '#a46066',
        '#4387a1',
        '#b79366',
      ] as const
      c.strokeStyle = carpetPalette[Math.floor(Math.random() * carpetPalette.length)]!
      c.lineWidth = 2
      c.beginPath()
      c.moveTo(0, 0)
      c.lineTo(7, 3)
      if (i % 5 === 0) c.lineTo(10, -3)
      c.stroke()
      c.restore()
    }
    grain(c, 240000, 0.17)
  })
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(5, 5)
  return t
}
export function ceiling() {
  const t = paint(512, 512, (c) => {
    c.fillStyle = '#c1bbad'
    c.fillRect(0, 0, 512, 512)
    grain(c, 24000, 0.18)
    for (const [width, color] of [
      [13, '#4c4745'],
      [9, '#8b8381'],
      [6, '#b5afa3'],
    ] as const) {
      c.strokeStyle = color
      c.lineWidth = width
      c.strokeRect(0, 0, 512, 512)
    }
  })
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(12, 12)
  return t
}
export function wood() {
  const t = paint(1024, 128, (c) => {
    c.fillStyle = '#9b542e'
    c.fillRect(0, 0, 1024, 128)
    for (let i = 0; i < 470; i++) {
      c.fillStyle = i % 2 ? '#fdb5741c' : '#300d061a'
      c.fillRect(Math.random() * 1350 - 450, Math.random() * 128, 500 * Math.random(), Math.random() * 2)
    }
    grain(c, 16000, 0.09)
  })
  return t
}
export function fade(radial = false) {
  return paint(256, 256, (c) => {
    const g = radial
      ? c.createRadialGradient(128, 128, 0, 128, 128, 128)
      : c.createLinearGradient(0, 0, 0, 256)
    g.addColorStop(0, '#fff')
    g.addColorStop(0.42, '#ffffff66')
    g.addColorStop(1, '#ffffff00')
    c.fillStyle = g
    c.fillRect(0, 0, 256, 256)
  })
}
export function marquee(label: string, large: boolean, scale = 1) {
  const w = large ? 2048 : 1024,
    h = large ? 208 : 220
  return paint(w * scale, h * scale, (c) => {
    c.scale(scale, scale)
    const bg = c.createLinearGradient(0, 0, 0, h)
    bg.addColorStop(0, '#254aa1')
    bg.addColorStop(0.55, '#123583')
    bg.addColorStop(1, '#0c2462')
    c.fillStyle = bg
    c.fillRect(0, 0, w, h)
    c.fillStyle = '#ffbf30'
    c.fillRect(0, 8, w, 6)
    c.fillRect(0, h - 14, w, 6)
    c.translate(w / 2, h / 2)
    c.transform(1, 0, -0.16, 1, 0, 0)
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.font = large ? '150px Anton' : '134px Anton'
    c.letterSpacing = '4px'
    const end = Math.min(w / 2 + 30, c.measureText(label).width / 2 + 52)
    const stripeColors = ['#ffcf39', '#ff852a', '#f64030'] as const
    for (let i = 0; i < 3; i++) {
      c.fillStyle = stripeColors[i]!
      for (const sign of [-1, 1]) c.fillRect(end * sign, i * 26 - 36, sign * (w / 2 + 30 - end), 19)
    }
    c.shadowColor = '#020e39'
    c.shadowOffsetY = 7
    c.shadowOffsetX = 5
    c.fillStyle = large ? '#ffcf39' : '#fff1c5'
    c.fillText(label, 0, 5, w - 120)
  })
}
export function drawNeon(c: Context, text?: string) {
  c.clearRect(0, 0, c.canvas.width, c.canvas.height)
  const label = text?.trim() ? text : 'Be Kind, Rewind'
  c.save()
  c.font = '184px Yellowtail'
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.shadowColor = '#ff0066'
  c.fillStyle = '#ff3a86'
  for (const b of [72, 46, 24, 12, 6, 1]) {
    c.shadowBlur = b
    if (b < 10) c.fillStyle = '#fff2ec'
    c.fillText(label, 768, 151, 1420)
  }
  c.restore()
}
export function neon(text?: string) {
  return paint(1536, 300, (c) => drawNeon(c, text))
}
export async function loadCovers() {
  const atlases = await Promise.all(
    [first, second].map(async (src) => {
      const img = new Image()
      img.src = src
      await img.decode()
      return img
    }),
  )
  return catalog.map(({ id, title }) => {
    const a = atlases[Math.floor(id / 6)]!,
      w = a.width / 3,
      h = a.height / 2
    const cover = paint(416, 624, (c) => {
      c.drawImage(a, (id % 3) * w + 2, (Math.floor(id / 3) % 2) * h + 2, w - 4, h - 4, 0, 0, 416, 624)
      const g = c.createLinearGradient(0, 0, 416, 0)
      for (const [p, col] of [
        [0, '#000b'],
        [0.01, '#fff6'],
        [0.02, '#fff0'],
        [0.032, '#0005'],
        [0.04, '#fff2'],
        [0.072, '#fff0'],
        [0.96, '#fff0'],
        [0.986, '#fff4'],
        [1, '#0009'],
      ] as const)
        g.addColorStop(p, col)
      c.fillStyle = g
      c.fillRect(0, 0, 416, 624)
      c.strokeStyle = '#ffffff55'
      c.lineWidth = 5
      c.strokeRect(0, 0, 416, 624)
    })
    const spine = paint(128, 640, (c) => {
      c.drawImage(cover.image, 0, 0, 128, 640)
      c.fillStyle = id === 3 ? '#fffbeb' : id === 10 ? '#ffe442' : '#070c1ad9'
      c.fillRect(0, 0, 128, 640)
      c.fillStyle = colors[id]!
      c.font = 'bold 27px Barlow'
      c.textAlign = 'center'
      c.fillText('VHS', 64, 50)
      c.drawImage(cover.image, 0, 0, 416, 416, 12, 523, 104, 104)
      c.translate(64, 290)
      c.rotate(Math.PI / 2)
      c.font = '57px Anton'
      c.textBaseline = 'middle'
      c.fillText(title.toUpperCase(), 0, 0, 421)
    })
    return { cover, spine }
  })
}
