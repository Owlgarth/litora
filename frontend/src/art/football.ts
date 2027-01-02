// The "Football" style: each landscape is a shirt with a shield of our own. The colours and patterns are those that
// fans know. There is no crest and no name of a club: they are trademarks.
import { ART, type Ground } from './basics'
import { GLYPHS, SIDE, type GlyphName } from './glyphs'

type Ctx = CanvasRenderingContext2D
type Cut = 'hoops' | 'trim' | 'sides' | 'plain' | 'halves' | 'stripes' | 'checks'
type Shirt = { base: string; second: string; cut: Cut; ink?: string; sign?: GlyphName }

const SHIRTS: Record<Exclude<Ground, 'desert'>, Shirt> = {
  forest: { base: '#018749', second: '#f6f7f2', cut: 'hoops', ink: '#0b5c34', sign: 'lumber' },
  pasture: { base: '#f7f6f0', second: '#c9a227', cut: 'trim', ink: '#1d2a5c', sign: 'wool' },
  fields: { base: '#fde100', second: '#121212', cut: 'sides', ink: '#121212', sign: 'grain' },
  hills: { base: '#c8102e', second: '#8e0a20', cut: 'plain', ink: '#a80c26', sign: 'brick' },
  mountains: { base: '#004d98', second: '#a50044', cut: 'halves', ink: '#00386f', sign: 'ore' },
  gold: { base: '#f4f4f1', second: '#131313', cut: 'stripes', ink: '#a8791b', sign: 'nuggets' },
  uncharted: { base: '#6d7380', second: '#5c616d', cut: 'checks' },
}
const WASTE = '#d9c28e'

const box = (c: Ctx, x: number, y: number, w: number, h: number, color: string | CanvasGradient) => {
  c.fillStyle = color
  c.fillRect(x, y, w, h)
}

const CUTS: Record<Cut, (c: Ctx, color: string) => void> = {
  hoops: (c, color) => {
    for (let y = -0.72; y < 0.85; y += 0.34) box(c, -1, y, 2, 0.17, color)
  },
  stripes: (c, color) => {
    for (let x = -0.61; x < 0.7; x += 0.3) box(c, x, -1, 0.15, 2, color)
  },
  halves: (c, color) => {
    for (const x of [-0.5, -0.12, 0.26, 0.64]) box(c, x - 0.07, -1, 0.17, 2, color)
  },
  sides: (c, color) => {
    for (const x of [-0.6, 0.49]) box(c, x, -1, 0.11, 2, color)
    for (const x of [-0.43, 0.39]) box(c, x, -1, 0.04, 2, color)
  },
  trim: (c, color) => {
    for (const x of [-0.62, 0.55]) box(c, x, -1, 0.07, 2, color)
    for (const x of [-0.52, 0.49]) box(c, x, -1, 0.03, 2, color)
  },
  checks: (c, color) => {
    for (let i = -5; i < 5; i++)
      for (let j = -5; j < 5; j++) if ((i + j) & 1) box(c, i * 0.18, j * 0.18, 0.18, 0.18, color)
  },
  plain: () => {},
}

/** The weave and the folds of the cloth. */
function cloth(c: Ctx) {
  c.fillStyle = '#00000018'
  for (let y = -0.82; y < 0.82; y += 0.028)
    for (let x = -0.72 + (Math.round(y / 0.028) & 1) * 0.014; x < 0.72; x += 0.028) c.fillRect(x, y, 0.009, 0.009)
  const fold = c.createLinearGradient(-0.75, -0.2, 0.75, 0.2)
  const folds = [
    [0, '#00000066'],
    [0.18, '#ffffff22'],
    [0.34, '#00000026'],
    [0.55, '#ffffff1c'],
    [0.72, '#0000002e'],
    [0.86, '#ffffff14'],
    [1, '#00000066'],
  ] as const
  for (const [at, tone] of folds) fold.addColorStop(at, tone)
  box(c, -1, -1, 2, 2, fold)
}

/** The symbol sits high, so that the Number marker of the 3D board does not hide it. */
function shield(c: Ctx, symbol: GlyphName, ink: string) {
  const outline = () => {
    c.beginPath()
    c.moveTo(-0.3, -0.72)
    c.quadraticCurveTo(0, -0.83, 0.3, -0.72)
    c.lineTo(0.3, -0.4)
    c.quadraticCurveTo(0.27, -0.18, 0, -0.08)
    c.quadraticCurveTo(-0.27, -0.18, -0.3, -0.4)
    c.closePath()
  }
  c.save()
  c.shadowColor = '#0008'
  c.shadowBlur = 16
  c.shadowOffsetY = 7
  outline()
  c.fillStyle = '#fbf8ee'
  c.fill()
  c.restore()
  outline()
  c.lineWidth = 0.032
  c.strokeStyle = '#16161a'
  c.stroke()
  c.save()
  c.translate(-0.2, -0.72)
  c.scale(0.4 / SIDE, 0.4 / SIDE)
  c.fillStyle = ink
  c.fill(new Path2D(GLYPHS[symbol]))
  c.restore()
}

function ball(c: Ctx, x: number, y: number, r: number) {
  const circle = () => {
    c.beginPath()
    c.arc(x, y, r, 0, Math.PI * 2)
  }
  const five = (cx: number, cy: number, size: number, turn: number) => {
    const points = [0, 1, 2, 3, 4].map((i) => {
      const a = turn + (i * Math.PI * 2) / 5
      return [cx + Math.cos(a) * size, cy + Math.sin(a) * size] as const
    })
    c.beginPath()
    points.forEach(([px, py]) => c.lineTo(px, py))
    c.closePath()
    c.fillStyle = '#16161a'
    c.fill()
    return points
  }
  circle()
  c.fillStyle = '#fff'
  c.fill()
  c.save()
  circle()
  c.clip()
  c.strokeStyle = '#16161a'
  five(x, y, r * 0.36, -Math.PI / 2).forEach(([px, py], i) => {
    const a = -Math.PI / 2 + (i * Math.PI * 2) / 5
    c.beginPath()
    c.moveTo(px, py)
    c.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r)
    c.lineWidth = r * 0.07
    c.stroke()
    five(x + Math.cos(a) * r * 1.03, y + Math.sin(a) * r * 1.03, r * 0.32, a + Math.PI)
  })
  c.restore()
  circle()
  c.lineWidth = r * 0.08
  c.strokeStyle = '#16161a'
  c.stroke()
}

export function football(c: Ctx, ground: Ground) {
  if (ground === 'desert') return box(c, -1, -1, 2, 2, WASTE)
  const { base, second, cut, ink, sign } = SHIRTS[ground]
  box(c, -1, -1, 2, 2, base)
  CUTS[cut](c, second)
  cloth(c)
  if (sign && ink) shield(c, sign, ink)
  touchline(c)
  ball(c, 0, 0.62, 0.11)
}

/** The edge of a pitch: a wide line, a thin one inside it, and a quarter circle in every corner. */
function touchline(c: Ctx) {
  const corner = (i: number, radius: number) => {
    const a = Math.PI / 6 + (i * Math.PI) / 3
    return [Math.cos(a) * radius, Math.sin(a) * radius, a] as const
  }
  c.strokeStyle = '#f4f6ee'
  for (const [radius, width] of [
    [ART - 0.02, 0.05],
    [ART - 0.085, 0.014],
  ] as const) {
    c.beginPath()
    for (let i = 0; i < 6; i++) {
      const [x, y] = corner(i, radius)
      c.lineTo(x, y)
    }
    c.closePath()
    c.lineWidth = width
    c.stroke()
  }
  c.lineWidth = 0.014
  for (let i = 0; i < 6; i++) {
    const [x, y, a] = corner(i, ART - 0.085)
    c.beginPath()
    c.arc(x, y, 0.09, a + Math.PI - Math.PI / 3, a + Math.PI + Math.PI / 3)
    c.stroke()
  }
}
