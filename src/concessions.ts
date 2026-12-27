import type * as T from 'three'
import { popcornStationSize } from './layout'

export type BoxBuilder = (
  g: T.Group,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  fill: string,
) => T.Mesh

export const concessionHeaders = [
  'MOVIE NIGHT SNACKS',
  'POPCORN & CANDY',
  'TOYS & TREATS',
  'CANDY & SNACKS',
] as const

export const popcornMarqueeY = 2.02

function popcornBucket(box: BoxBuilder, g: T.Group, x: number, y: number, z: number, s: number) {
  box(g, x, y + 0.14 * s, z, 0.18 * s, 0.28 * s, 0.16 * s, '#fff7e4')
  for (const stripe of [-0.056, 0, 0.056]) {
    box(g, x + stripe * s, y + 0.14 * s, z + 0.081 * s, 0.026 * s, 0.26 * s, 0.006 * s, '#e23232')
  }
  box(g, x, y + 0.275 * s, z, 0.192 * s, 0.028 * s, 0.172 * s, '#ffbe2e')
  box(g, x, y + 0.32 * s, z, 0.155 * s, 0.075 * s, 0.135 * s, '#ffe170')
  box(g, x - 0.045 * s, y + 0.355 * s, z + 0.02 * s, 0.07 * s, 0.065 * s, 0.07 * s, '#fff3b8')
  box(g, x + 0.042 * s, y + 0.35 * s, z - 0.015 * s, 0.072 * s, 0.06 * s, 0.072 * s, '#f4bf3a')
  box(g, x + 0.005 * s, y + 0.375 * s, z + 0.01 * s, 0.07 * s, 0.055 * s, 0.065 * s, '#ffe782')
}

export function stockPopcornStation(box: BoxBuilder, station: T.Group) {
  const { width, depth } = popcornStationSize
  const red = '#bc3043',
    cream = '#fff1c9',
    gold = '#ffbc3d',
    dark = '#411c29'

  const cabinet = box(station, 0, 0.485, 0, width, 0.97, depth, red)
  box(station, 0, 0.067, 0, width, 0.134, depth, dark)
  box(station, 0, 0.517, depth / 2, 0.91, 0.66, 0.008, cream)
  for (const x of [-0.36, -0.18, 0, 0.18, 0.36]) {
    box(station, x, 0.517, depth / 2 + 0.005, 0.093, 0.66, 0.004, red)
  }
  box(station, 0, 0.975, 0, width, 0.08, depth, gold)
  const back = box(station, 0, 1.447, -0.365, width, 0.88, 0.088, '#683144')
  box(station, 0, 1.119, -0.307, 0.975, 0.214, 0.034, '#e69537')
  for (const x of [-0.52, 0.52]) {
    for (const z of [-0.347, 0.19]) box(station, x, 1.447, z, 0.057, 0.88, 0.055, gold)
  }
  const marquee = box(station, 0, popcornMarqueeY, 0, width, 0.266, depth, red)
  box(station, 0, popcornMarqueeY - 0.136, 0, width, 0.035, depth, gold)
  box(station, 0, popcornMarqueeY + 0.135, 0, width, 0.032, depth, gold)

  // Brass kettle over the warming bin, with filled tubs on the front ledge.
  box(station, 0, 1.805, -0.105, 0.045, 0.177, 0.051, gold)
  box(station, 0, 1.658, -0.11, 0.334, 0.124, 0.28, '#b27442')
  box(station, 0, 1.719, -0.11, 0.368, 0.035, 0.306, gold)
  box(station, 0.21, 1.665, -0.102, 0.143, 0.035, 0.042, dark)
  box(station, 0, 1.069, -0.09, 0.92, 0.14, 0.433, '#f6b743')
  const kernels = [cream, '#ffe080', '#ffca55'] as const
  for (let col = 0; col < 9; col++) {
    for (let row = 0; row < 3; row++) {
      const seed = col * 5 + row * 7
      box(
        station,
        (col - 4) * 0.097,
        1.14 + (seed % 5) * 0.014,
        -0.25 + row * 0.116,
        0.128,
        0.081,
        0.142,
        kernels[seed % kernels.length]!,
      ).rotation.y = seed * 0.46
    }
  }
  box(station, 0, 1.067, 0.137, 0.976, 0.152, 0.039, '#e3a449')
  for (const x of [-0.319, 0.319]) popcornBucket(box, station, x, 1.014, 0.302, 0.76)
  return [cabinet, back, marquee]
}

const candyPalettes = [
  { body: '#d92b3a', band: '#ffcf34', accent: '#fff6e0' },
  { body: '#1c9b66', band: '#3c2117', accent: '#e8fff2' },
  { body: '#f06a1d', band: '#ffd944', accent: '#3d1f14' },
  { body: '#7035b8', band: '#ff5ea8', accent: '#fff5d8' },
  { body: '#2082d6', band: '#ffcf34', accent: '#e33434' },
  { body: '#e03e7d', band: '#fff2c2', accent: '#254aa1' },
] as const

const toyBoxColors = ['#199a9e', '#2456c4', '#d93737', '#6c3bb8'] as const

// Check if a rack's back (-z in local space) is pressed against another rack's back.
export function hasPairedBack(
  rack: { x: number; z: number; angle: number },
  others: readonly { x: number; z: number; angle: number }[],
  depth: number,
) {
  const bx = rack.x - Math.sin(rack.angle) * (depth / 2)
  const bz = rack.z - Math.cos(rack.angle) * (depth / 2)
  for (const other of others) {
    if (other === rack) continue
    if (Math.cos(rack.angle - other.angle) > -0.5) continue
    const ox = other.x - Math.sin(other.angle) * (depth / 2)
    const oz = other.z - Math.cos(other.angle) * (depth / 2)
    if (Math.hypot(bx - ox, bz - oz) < 0.45) return true
  }
  return false
}

// Stock one shelf slot (~0.48m wide) with recognizable '90s video store concessions:
// theater candy boxes, striped popcorn buckets, popcorn bags, and retro toys.
export function stockConcessionSlot(
  box: BoxBuilder,
  g: T.Group,
  x: number,
  y: number,
  frontZ: number,
  s: number,
  seed: number,
  detailed: boolean,
) {
  const z = frontZ - 0.1 * s
  const kind = ((seed % 4) + 4) % 4

  if (!detailed) {
    if (kind === 0) {
      const a = candyPalettes[seed % candyPalettes.length]!
      const b = candyPalettes[(seed + 2) % candyPalettes.length]!
      box(g, x - 0.1 * s, y + 0.17 * s, z, 0.18 * s, 0.34 * s, 0.09 * s, a.body)
      box(g, x + 0.1 * s, y + 0.155 * s, z, 0.18 * s, 0.31 * s, 0.09 * s, b.body)
      box(g, x + 0.02 * s, y + 0.36 * s, z, 0.2 * s, 0.1 * s, 0.08 * s, a.band)
    } else if (kind === 1) {
      box(g, x - 0.1 * s, y + 0.145 * s, z, 0.18 * s, 0.29 * s, 0.15 * s, '#fff5dc')
      box(g, x - 0.1 * s, y + 0.145 * s, z + 0.078 * s, 0.06 * s, 0.27 * s, 0.01 * s, '#e23232')
      box(g, x - 0.1 * s, y + 0.32 * s, z, 0.16 * s, 0.08 * s, 0.14 * s, '#ffe272')
      box(g, x + 0.11 * s, y + 0.17 * s, z, 0.16 * s, 0.34 * s, 0.1 * s, '#ffd84d')
    } else if (kind === 2) {
      const col = toyBoxColors[seed % toyBoxColors.length]!
      box(g, x - 0.09 * s, y + 0.19 * s, z, 0.2 * s, 0.38 * s, 0.12 * s, col)
      box(
        g,
        x + 0.12 * s,
        y + 0.14 * s,
        z,
        0.14 * s,
        0.28 * s,
        0.12 * s,
        seed % 2 ? '#c4783c' : '#c8d6e8',
      )
    } else {
      box(g, x - 0.11 * s, y + 0.17 * s, z, 0.17 * s, 0.34 * s, 0.1 * s, '#fff0c2')
      box(g, x - 0.11 * s, y + 0.17 * s, z + 0.052 * s, 0.172 * s, 0.09 * s, 0.01 * s, '#e33b2e')
      box(g, x + 0.1 * s, y + 0.12 * s, z, 0.18 * s, 0.24 * s, 0.13 * s, '#174099')
      box(g, x + 0.1 * s, y + 0.26 * s, z, 0.15 * s, 0.08 * s, 0.11 * s, '#e03434')
    }
    return
  }

  if (kind === 0) {
    // Theater candy boxes: two standing boxes + a stacked horizontal box.
    const a = candyPalettes[seed % candyPalettes.length]!
    const b = candyPalettes[(seed + 2) % candyPalettes.length]!
    const c = candyPalettes[(seed + 4) % candyPalettes.length]!
    // Left tall candy box
    const lx = x - 0.11 * s
    box(g, lx, y + 0.175 * s, z, 0.185 * s, 0.35 * s, 0.088 * s, a.body)
    box(g, lx, y + 0.2 * s, z + 0.045 * s, 0.187 * s, 0.11 * s, 0.006 * s, a.band)
    box(g, lx, y + 0.2 * s, z + 0.049 * s, 0.13 * s, 0.045 * s, 0.005 * s, a.accent)
    box(g, lx, y + 0.09 * s, z + 0.046 * s, 0.12 * s, 0.03 * s, 0.005 * s, a.accent)
    // Right candy box
    const rx = x + 0.105 * s
    box(g, rx, y + 0.15 * s, z, 0.185 * s, 0.3 * s, 0.088 * s, b.body)
    box(g, rx, y + 0.165 * s, z + 0.045 * s, 0.187 * s, 0.095 * s, 0.006 * s, b.band)
    box(g, rx, y + 0.165 * s, z + 0.049 * s, 0.12 * s, 0.038 * s, 0.005 * s, b.accent)
    // Stacked horizontal treat box resting on top
    box(g, rx - 0.01 * s, y + 0.35 * s, z, 0.195 * s, 0.1 * s, 0.082 * s, c.body)
    box(g, rx - 0.01 * s, y + 0.35 * s, z + 0.042 * s, 0.14 * s, 0.042 * s, 0.006 * s, c.band)
  } else if (kind === 1) {
    // Classic red-and-white striped popcorn bucket + movie-night butter popcorn bag.
    popcornBucket(box, g, x - 0.105 * s, y, z, s)

    // Standing foil/paper popcorn bag next to the bucket
    const px = x + 0.115 * s
    box(g, px, y + 0.155 * s, z, 0.165 * s, 0.31 * s, 0.105 * s, '#ffd84d')
    box(g, px, y + 0.325 * s, z, 0.18 * s, 0.042 * s, 0.036 * s, '#f0b830')
    box(g, px, y + 0.17 * s, z + 0.054 * s, 0.168 * s, 0.095 * s, 0.006 * s, '#d9332b')
    box(g, px, y + 0.17 * s, z + 0.058 * s, 0.115 * s, 0.045 * s, 0.005 * s, '#fff6dc')
    box(g, px, y + 0.08 * s, z + 0.054 * s, 0.168 * s, 0.032 * s, 0.006 * s, '#153582')
  } else if (kind === 2) {
    // Windowed collectible action-figure box + retro plush bear or toy robot.
    const tx = x - 0.1 * s
    const boxCol = toyBoxColors[seed % toyBoxColors.length]!
    box(g, tx, y + 0.185 * s, z, 0.2 * s, 0.37 * s, 0.12 * s, boxCol)
    box(g, tx, y + 0.395 * s, z - 0.03 * s, 0.2 * s, 0.065 * s, 0.025 * s, '#ffcf34')
    box(g, tx, y + 0.185 * s, z + 0.058 * s, 0.145 * s, 0.26 * s, 0.012 * s, '#101b36')
    // Mini hero/dino figure inside the display window
    box(g, tx, y + 0.255 * s, z + 0.065 * s, 0.052 * s, 0.052 * s, 0.018 * s, '#ffd39b')
    box(g, tx, y + 0.185 * s, z + 0.065 * s, 0.078 * s, 0.088 * s, 0.018 * s, '#ff4938')
    box(g, tx, y + 0.105 * s, z + 0.065 * s, 0.064 * s, 0.072 * s, 0.018 * s, '#2b67d6')

    const rx = x + 0.115 * s
    if (seed % 2 === 0) {
      // Cute retro plush teddy bear
      box(g, rx, y + 0.1 * s, z, 0.135 * s, 0.15 * s, 0.11 * s, '#c4783c')
      box(g, rx, y + 0.1 * s, z + 0.056 * s, 0.082 * s, 0.095 * s, 0.01 * s, '#f2cfa0')
      box(g, rx, y + 0.225 * s, z, 0.115 * s, 0.105 * s, 0.105 * s, '#c4783c')
      box(g, rx - 0.048 * s, y + 0.285 * s, z, 0.038 * s, 0.038 * s, 0.035 * s, '#a85f2a')
      box(g, rx + 0.048 * s, y + 0.285 * s, z, 0.038 * s, 0.038 * s, 0.035 * s, '#a85f2a')
      box(g, rx, y + 0.212 * s, z + 0.055 * s, 0.052 * s, 0.036 * s, 0.02 * s, '#f2cfa0')
      box(g, rx, y + 0.165 * s, z + 0.058 * s, 0.056 * s, 0.024 * s, 0.012 * s, '#e03434')
      box(g, rx - 0.05 * s, y + 0.028 * s, z + 0.04 * s, 0.048 * s, 0.055 * s, 0.07 * s, '#a85f2a')
      box(g, rx + 0.05 * s, y + 0.028 * s, z + 0.04 * s, 0.048 * s, 0.055 * s, 0.07 * s, '#a85f2a')
    } else {
      // Retro tin toy robot
      box(g, rx - 0.036 * s, y + 0.045 * s, z, 0.044 * s, 0.09 * s, 0.065 * s, '#7e93b0')
      box(g, rx + 0.036 * s, y + 0.045 * s, z, 0.044 * s, 0.09 * s, 0.065 * s, '#7e93b0')
      box(g, rx, y + 0.155 * s, z, 0.135 * s, 0.14 * s, 0.095 * s, '#c8d6e8')
      box(g, rx, y + 0.158 * s, z + 0.049 * s, 0.088 * s, 0.062 * s, 0.01 * s, '#e53935')
      box(g, rx, y + 0.158 * s, z + 0.055 * s, 0.045 * s, 0.024 * s, 0.008 * s, '#ffcf34')
      box(g, rx, y + 0.268 * s, z, 0.1 * s, 0.088 * s, 0.088 * s, '#d8e3f2')
      box(g, rx, y + 0.272 * s, z + 0.046 * s, 0.072 * s, 0.026 * s, 0.008 * s, '#3ce8d8')
      box(g, rx, y + 0.33 * s, z, 0.014 * s, 0.045 * s, 0.014 * s, '#e53935')
    }
  } else {
    // Tall movie-night popcorn bag + retro soda 4-pack carrier & candy tin.
    const bx = x - 0.115 * s
    box(g, bx, y + 0.165 * s, z, 0.17 * s, 0.33 * s, 0.105 * s, '#fff0c2')
    box(g, bx, y + 0.345 * s, z, 0.184 * s, 0.042 * s, 0.036 * s, '#f2b838')
    box(g, bx, y + 0.21 * s, z + 0.054 * s, 0.172 * s, 0.065 * s, 0.006 * s, '#f46b24')
    box(g, bx, y + 0.135 * s, z + 0.054 * s, 0.172 * s, 0.065 * s, 0.006 * s, '#d92b3a')
    box(g, bx, y + 0.172 * s, z + 0.058 * s, 0.105 * s, 0.05 * s, 0.005 * s, '#ffcf34')

    // Soda 4-pack carrier with silver-topped cans + small candy box
    const sx = x + 0.105 * s
    box(g, sx, y + 0.075 * s, z, 0.195 * s, 0.15 * s, 0.13 * s, '#174099')
    box(g, sx, y + 0.08 * s, z + 0.067 * s, 0.15 * s, 0.055 * s, 0.006 * s, '#ffcf34')
    const canColor = seed % 2 === 0 ? '#e03434' : '#22a35f'
    for (const cx of [-0.045, 0.045]) {
      box(g, sx + cx * s, y + 0.19 * s, z, 0.068 * s, 0.12 * s, 0.068 * s, canColor)
      box(g, sx + cx * s, y + 0.255 * s, z, 0.064 * s, 0.016 * s, 0.064 * s, '#dce5f0')
    }
  }
}
