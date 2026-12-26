import { grain, paint } from './art'
import { crossingZ, demoSize, depth, laneX, rackSize, sectionSize, spacing } from './floor'
import { themes, type Plan, type Pose } from './layout'

type Context = CanvasRenderingContext2D
const paper = '#fff5d8'
const night = '#091631'

function label(
  c: Context,
  text: string,
  x: number,
  y: number,
  size: number,
  color: string,
  width: number,
) {
  c.font = size + 'px Anton'
  c.textBaseline = 'middle'
  c.fillStyle = color
  c.fillText(text.toUpperCase(), x, y, width)
}

// Same north-up diagram for the directory, wall panels and hanging ceiling sign.
export function drawMap(c: Context, plan: Plan, viewer?: Pose, heading?: string, activeCode?: string) {
  const scaleX = 326 / (plan.demo ? demoSize : spacing),
    scaleZ = 336 / (plan.demo ? demoSize : depth)
  const { accent, ink } = themes[plan.theme % themes.length]!
  c.fillStyle = night
  c.fillRect(0, 0, 768, 432)
  c.fillStyle = ink
  c.fillRect(14, 14, 388, 404)
  c.strokeStyle = accent
  c.lineWidth = 3
  c.strokeRect(45, 48, 326, 336)
  c.textAlign = 'center'
  label(c, 'N', 65, 30, 19, paper, 28)
  for (const { x, z, aisle } of plan.exits) {
    const px = 208 + x * 162 + (z ? laneX * scaleX : 0),
      py = 216 + z * 167 + (x ? crossingZ * scaleZ : 0)
    c.fillStyle = accent
    c.fillRect(px - 40, py - 17, 80, 34)
    label(c, String(aisle), px, py, 24, night, 70)
  }
  c.textAlign = 'left'
  label(c, heading || plan.title, 430, 55, 57, accent, 310)
  for (let i = 0; i < 3; i++) {
    c.fillStyle = [accent, '#ff812d', '#fe4251'][i]!
    c.fillRect(430, 100 + 7 * i, 307, 5)
  }
  plan.racks.forEach(({ x, z, angle, code, label: name, category, detail }, i) => {
    const size = plan.demo && i > 0 ? sectionSize : rackSize
    const hw = (size.width * scaleX) / 2
    const hd = (size.headerDepth * scaleZ) / 2
    const selected = activeCode !== undefined && code === activeCode
    c.save()
    c.translate(208 + x * scaleX, 216 + z * scaleZ)
    c.rotate(-angle)
    c.fillStyle = selected ? paper : accent
    c.fillRect(-hw, -hd, hw * 2, hd * 2)
    c.fillStyle = selected ? accent : paper
    c.fillRect(-hw, hd - 3, hw * 2, 3)
    if (selected) {
      c.strokeStyle = '#ffffff'
      c.lineWidth = 3
      c.strokeRect(-hw - 3, -hd - 3, hw * 2 + 6, hd * 2 + 6)
    }
    c.rotate(angle)
    c.textAlign = 'center'
    label(c, code, 0, 0, 19, night, 24)
    c.restore()
    if (plan.demo) {
      const y = 151 + 39 * i
      label(c, code, 430, y, 27, accent, 32)
      label(c, detail || name, 474, y, 26, paper, 268)
    } else {
      const y = 166 + 88 * i
      label(c, code, 430, y, 27, accent, 32)
      label(c, category || name, 474, y - 13, 28, accent, 268)
      label(c, detail || name, 474, y + 17, 22, paper, 268)
    }
  })
  if (viewer) {
    c.save()
    c.translate(208 + viewer.x * scaleX, 216 + viewer.z * scaleZ)
    c.rotate(-viewer.angle)
    c.fillStyle = '#ff405d'
    c.strokeStyle = '#fff'
    c.beginPath()
    c.moveTo(0, -17)
    c.lineTo(12, 11)
    c.lineTo(0, 6)
    c.lineTo(-12, 11)
    c.closePath()
    c.fill()
    c.stroke()
    c.restore()
  }
  if (!plan.demo)
    label(
      c,
      viewer ? 'YOU ARE HERE' : heading ? plan.title : 'M   /   TELEPORT',
      430,
      395,
      18,
      viewer ? '#ff7387' : accent,
      300,
    )
}

export function guide(plan: Plan) {
  const { ink, accent } = themes[plan.theme % themes.length]!
  const w = plan.demo ? 768 : 640,
    h = plan.demo ? 768 : Math.round((w * depth) / spacing)
  const unit = w / (plan.demo ? demoSize : spacing)
  return paint(w, h, (c) => {
    c.fillStyle = ink
    c.fillRect(0, 0, w, h)
    grain(c, 26000, 0.14)
    c.translate(w / 2, h / 2)
    c.strokeStyle = accent
    c.globalAlpha = 0.25
    for (let y = -h / 2; y < h / 2; y += 40) {
      for (let x = -w / 2; x < w / 2; x += 40) {
        c.save()
        c.translate(x + 20, y + 20)
        c.rotate((x + y) * 0.16)
        c.beginPath()
        if (plan.theme === 0) {
          c.moveTo(-6, 5)
          c.lineTo(0, -6)
          c.lineTo(6, 5)
          c.closePath()
        } else if (plan.theme === 1) c.arc(0, 0, 7, 0, Math.PI * 1.55)
        else if (plan.theme === 2) c.rect(-5, -5, 10, 10)
        else {
          c.moveTo(-7, -4)
          c.lineTo(0, 3)
          c.lineTo(7, -4)
        }
        c.lineWidth = 2
        c.stroke()
        c.restore()
      }
    }
    c.globalAlpha = 1
    // Subtle carpet zone framing tailored to each room's floorplan style.
    c.save()
    c.strokeStyle = accent
    c.globalAlpha = 0.42
    c.lineWidth = 6
    if (plan.style === 'island' || plan.style === 'courtyard') {
      c.strokeRect(-2.15 * unit, -2.25 * unit, 4.3 * unit, 2.85 * unit)
    } else if (plan.style === 'alcove' || plan.style === 'corridor') {
      c.strokeRect(-2.15 * unit, -4.6 * unit, 4.3 * unit, 3.2 * unit)
    } else if (plan.style === 'alcoves' || plan.style === 'gondola') {
      if (plan.style === 'gondola') c.strokeRect(-6 * unit, -1.6 * unit, 2.8 * unit, 5.2 * unit)
      else c.strokeRect(-6.8 * unit, 0.6 * unit, 4.4 * unit, 2.35 * unit)
      c.strokeRect(2.4 * unit, 0.6 * unit, 4.4 * unit, 2.35 * unit)
    }
    c.restore()
    // A carpet runner links the entrances via the open crossing in front of the center rack.
    const crossing = crossingZ * unit
    for (const { x, z, aisle } of plan.exits) {
      const lane = z ? laneX * unit : (x * w) / 2
      const end = z ? (z * h) / 2 : crossing
      c.beginPath()
      c.moveTo(0, crossing)
      c.lineTo(lane, crossing)
      c.lineTo(lane, end)
      c.lineJoin = 'round'
      for (const [color, width] of [
        [accent, 40],
        [night, 35],
      ] as const) {
        c.strokeStyle = color
        c.lineWidth = width
        c.stroke()
      }
      c.save()
      c.translate(lane - x * 72, end - z * 72)
      c.rotate(Math.atan2(z, x))
      c.textAlign = 'center'
      label(c, String(aisle), -15, 0, 25, paper, 60)
      label(c, '❯❯', 40, 0, 20, accent, 40)
      c.restore()
    }
    for (const [i, rack] of plan.racks.entries()) {
      c.save()
      c.translate(rack.x * unit, rack.z * unit)
      c.rotate(-rack.angle)
      c.translate(0, unit * (i === 0 ? 0.85 : 1.08))
      c.textAlign = 'center'
      c.fillStyle = accent
      c.fillRect(-62, -14, 124, 28)
      label(c, plan.demo ? rack.label : rack.category || rack.label, 0, 0, 20, night, 112)
      for (const side of [-1, 1]) {
        for (let j = 0; j < 3; j++) {
          c.fillStyle = [accent, '#ff812d', '#fe4251'][j]!
          c.fillRect(67 * side, j * 9 - 12, side * (36 - j * 6), 6)
        }
      }
      c.restore()
    }
  })
}
