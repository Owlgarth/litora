// The sign of a Warden in the styles with models, on both boards. In every style it says the same: one chevron for each
// level; active, filled with the colour of the player; resting, only a ring in that colour around a pale middle.
import type { ModelStyle } from './looks'

export type Shield = { color: string; mark: string; edge: string; level: number; active: boolean }
const PALE = '#e9dcbc'
const INK = '#2b1f18'

function outline(style: ModelStyle, size: number): Path2D {
  const p = new Path2D()
  const at = (x: number, y: number) => [128 + (x - 128) * size, 132 + (y - 132) * size] as const
  const move = (x: number, y: number) => p.moveTo(...at(x, y))
  const line = (x: number, y: number) => p.lineTo(...at(x, y))
  const curve = (a: number, b: number, x: number, y: number) => p.quadraticCurveTo(...at(a, b), ...at(x, y))
  if (style === 'Football') {
    // A shirt.
    move(86, 34)
    curve(128, 62, 170, 34)
    line(238, 66)
    line(220, 118)
    line(196, 108)
    line(196, 226)
    curve(128, 240, 60, 226)
    line(60, 108)
    line(36, 118)
    line(18, 66)
  } else if (style === 'Fantasy') {
    move(30, 40)
    curve(80, 46, 128, 14)
    curve(176, 46, 226, 40)
    curve(232, 170, 128, 244)
    curve(24, 170, 30, 40)
  } else {
    move(36, 36)
    curve(128, 12, 220, 36)
    line(220, 136)
    curve(212, 204, 128, 240)
    curve(44, 204, 36, 136)
  }
  p.closePath()
  return p
}

/** Rows of a shield on a grid of 16 x 16 squares: where each row begins and ends. */
const ROWS: [number, number][] = [
  [2, 14],
  [2, 14],
  [2, 14],
  [2, 14],
  [2, 14],
  [2, 14],
  [2, 14],
  [2, 14],
  [3, 13],
  [3, 13],
  [4, 12],
  [5, 11],
  [6, 10],
  [7, 9],
]
function squares(c: CanvasRenderingContext2D, { color, mark, edge, level, active }: Shield) {
  const S = 16
  const inside = (x: number, y: number) => {
    const row = ROWS[y - 1]
    return row !== undefined && x >= row[0] && x < row[1]
  }
  const near = (x: number, y: number, far: number) =>
    [-far, 0, far].every((dx) => [-far, 0, far].every((dy) => inside(x + dx, y + dy)))
  const put = (x: number, y: number, fill: string) => {
    c.fillStyle = fill
    c.fillRect(x * S, y * S, S, S)
  }
  for (let y = 0; y < 16; y++)
    for (let x = 0; x < 16; x++) {
      if (!inside(x, y)) {
        if ([-1, 0, 1].some((dx) => [-1, 0, 1].some((dy) => inside(x + dx, y + dy)))) put(x, y, edge)
        continue
      }
      put(x, y, !active && near(x, y, 2) ? PALE : color)
    }
  const rows = active ? 3 : 2
  const half = active ? 4 : 3
  const first = 7 - Math.round((level * rows) / 2)
  for (let i = 0; i < level; i++)
    for (let k = 0; k < half; k++)
      for (const x of [7 - k, 8 + k]) {
        put(x, first + i * rows + k, active ? mark : INK)
        if (active) put(x, first + i * rows + k + 1, mark)
      }
}

export function shield(style: ModelStyle, sign: Shield): HTMLCanvasElement {
  const { color, mark, edge, level, active } = sign
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  const c = canvas.getContext('2d')
  if (!c) throw new Error('This browser cannot draw pictures')
  if (style === 'Blocks') {
    squares(c, sign)
    return canvas
  }
  c.lineCap = c.lineJoin = 'round'
  const whole = outline(style, 1)
  // The line around it, in the edge colour of the player.
  c.strokeStyle = edge
  c.lineWidth = 18
  c.stroke(whole)
  if (style === 'Football') {
    c.fillStyle = color
    c.fill(whole)
    c.strokeStyle = '#f8f8f4'
    c.lineWidth = 12
    c.beginPath()
    c.moveTo(90, 38)
    c.quadraticCurveTo(128, 64, 166, 38)
    for (const [x1, x2] of [
      [27, 45],
      [229, 211],
    ] as const) {
      c.moveTo(x1, 92)
      c.lineTo(x2, 111)
    }
    c.stroke()
  } else {
    // A rim of steel, or of bronze, with light from the upper left.
    const metal = c.createLinearGradient(40, 20, 220, 230)
    const tones = style === 'Fantasy' ? ['#ffe6a6', '#c08a32', '#6f4a16'] : ['#f6f8fa', '#aeb7c2', '#5f6772']
    tones.forEach((tone, i) => metal.addColorStop(i / 2, tone))
    c.fillStyle = metal
    c.fill(whole)
    c.fillStyle = color
    c.fill(outline(style, 0.83))
    const round = c.createLinearGradient(50, 40, 210, 220)
    round.addColorStop(0, '#ffffff4d')
    round.addColorStop(0.45, '#ffffff00')
    round.addColorStop(1, '#00000055')
    c.fillStyle = round
    c.fill(outline(style, 0.83))
    c.strokeStyle = '#00000070'
    c.lineWidth = 4
    c.stroke(outline(style, 0.83))
  }
  if (!active) {
    c.fillStyle = PALE
    c.fill(outline(style, style === 'Football' ? 0.56 : 0.58))
  }
  c.strokeStyle = active ? mark : INK
  c.lineWidth = active ? 25 : 19
  const size = active ? 1 : 0.72
  for (let i = 0; i < level; i++) {
    const y = (style === 'Football' ? 140 : 122) + (i - (level - 1) / 2) * 46 * size
    c.beginPath()
    c.moveTo(128 - 46 * size, y + 23 * size)
    c.lineTo(128, y - 23 * size)
    c.lineTo(128 + 46 * size, y + 23 * size)
    c.stroke()
  }
  if (style === 'Miniature')
    for (const [x, y] of [
      [56, 50],
      [200, 50],
      [52, 140],
      [204, 140],
    ] as const) {
      c.fillStyle = '#4d545e'
      c.beginPath()
      c.arc(x, y, 7, 0, 7)
      c.fill()
    }
  return canvas
}
