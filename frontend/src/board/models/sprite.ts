// Draws a model for the flat board without 3D support: heights go up on the screen, the ground keeps its shape, so a
// road lies exactly on its Path. The light comes from where it comes from on the 3D board, and throws a shadow.
import type { Model, ModelStyle } from './looks'
import { normalOf, type Face, type V3 } from './solids'

/** One pixel of a picture, in units of the map: about one of a sharp screen. "Blocks" shows its squares. */
const PIXEL = { sharp: 1 / 150, blocky: 1.28 / 72 }
/** Room around a piece for its line and the soft border of its shadow, in pixels of the picture. */
const ROOM = 8
const LEAN = 0.28 // a higher point shifts this much to the right, so the left sides can be seen
const RISE = 0.78 // and this much up

/** An entry of a list of numbers, at a place that is known to be inside of it. */
const at = (list: ArrayLike<number>, i: number) => list[i] as number

const unit = ([x, y, z]: V3): V3 => {
  const long = Math.hypot(x, y, z)
  return [x / long, y / long, z / long]
}
const SUN = unit([-7, 12, 5])
const EYE = unit([-LEAN, 1, RISE])
const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const exact = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)
// Worked out once: it is asked for every pixel.
const STEPS = 4096
const SCREEN = Float32Array.from({ length: STEPS + 1 }, (_, i) => exact(i / STEPS))
const screen = (v: number) => at(SCREEN, Math.round(Math.min(1, v) * STEPS))
const rgb = (hex: string): V3 => {
  const n = parseInt(hex.slice(1), 16)
  return [linear((n >> 16) / 255), linear(((n >> 8) & 255) / 255), linear((n & 255) / 255)]
}
const SKY = rgb('#fff3e0')
const EARTH = rgb('#a8875f')
const LIGHT = rgb('#fff0d6')

export type Colors = { team: string; edge: string }
/** In units of the map, from the place of the piece. */
export type Box = { x: number; y: number; width: number; height: number }
/** The picture is cut to what can be seen of it. `body` is where the piece itself is, without its shadow. */
export type Sprite = { href: string; image: Box; body: Box }

/** Where the corners of a face are seen, and where their shadow falls on the ground, in units of the map. */
function projected({ a, b, c }: Face) {
  const points = [a, b, c]
  return {
    seen: points.map(([x, y, z]) => [x + LEAN * y, z - RISE * y] as [number, number]),
    cast: points.map(([x, y, z]) => [x - SUN[0] * (y / SUN[1]), z - SUN[2] * (y / SUN[1])] as [number, number]),
  }
}

export function sprite(style: ModelStyle, model: Model, { team, edge }: Colors): Sprite {
  const pixels = style === 'Blocks'
  const pixel = pixels ? PIXEL.blocky : PIXEL.sharp
  const fine = pixels ? 1 : 2 // the picture is drawn this much finer and then made smaller: that smooths its lines
  const faces = [...model.team, ...model.fixed].map((face, i) => ({
    face,
    own: i < model.team.length,
    ...projected(face),
  }))

  // Only the part of the map that the piece and its shadow reach is drawn.
  let [left, top, right, bottom] = [0, 0, 0, 0]
  for (const { seen, cast } of faces)
    for (const [x, y] of [...seen, ...cast]) {
      ;[left, top] = [Math.min(left, x), Math.min(top, y)]
      ;[right, bottom] = [Math.max(right, x), Math.max(bottom, y)]
    }
  const [firstX, firstY] = [Math.floor(left / pixel) - ROOM, Math.floor(top / pixel) - ROOM]
  const [width, height] = [Math.ceil(right / pixel) + ROOM - firstX, Math.ceil(bottom / pixel) + ROOM - firstY]

  const [wide, high] = [width * fine, height * fine]
  const total = wide * high
  const depth = new Float32Array(total).fill(-Infinity)
  const color = new Float32Array(total * 3)
  const normals = new Float32Array(total * 3)
  const shadow = new Float32Array(total)
  const toGrid = ([x, y]: [number, number]) =>
    [(x / pixel - firstX) * fine, (y / pixel - firstY) * fine] as [number, number]

  /** Calls `set` for every pixel whose middle lies in the triangle, with its weights. */
  const fill = (p: [number, number][], set: (i: number, u: number, v: number, w: number) => void) => {
    const [[ax, ay], [bx, by], [cx, cy]] = p as [[number, number], [number, number], [number, number]]
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
    if (Math.abs(area) < 1e-6) return
    const [x0, x1] = [Math.floor(Math.min(ax, bx, cx)), Math.ceil(Math.max(ax, bx, cx))]
    const [y0, y1] = [Math.floor(Math.min(ay, by, cy)), Math.ceil(Math.max(ay, by, cy))]
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const [px, py] = [x + 0.5, y + 0.5]
        const u = ((bx - px) * (cy - py) - (by - py) * (cx - px)) / area
        const v = ((cx - px) * (ay - py) - (cy - py) * (ax - px)) / area
        const w = 1 - u - v
        if (u >= -1e-5 && v >= -1e-5 && w >= -1e-5) set(y * wide + x, u, v, w)
      }
  }

  const paint = rgb(team)
  // A black piece swallows all shades. A little lighter, its shape can be seen.
  const dark = paint[0] * 0.21 + paint[1] * 0.72 + paint[2] * 0.07 < 0.03
  if (dark) paint.forEach((v, i) => (paint[i] = v + (1 - v) * 0.025))

  for (const { face, own, seen, cast } of faces) {
    const points = [face.a, face.b, face.c] as const
    let n = normalOf(face)
    if (n[0] * EYE[0] + n[1] * EYE[1] + n[2] * EYE[2] < 0) n = [-n[0], -n[1], -n[2]]
    const sun = Math.max(0, n[0] * SUN[0] + n[1] * SUN[1] + n[2] * SUN[2])
    const sky = (n[1] + 1) / 2
    const base = rgb(face.color)
    const lit = [0, 1, 2].map((i) => {
      const body = at(base, i) * (own ? at(paint, i) : 1)
      const light = ((at(EARTH, i) + (at(SKY, i) - at(EARTH, i)) * sky) * 1.8 + at(LIGHT, i) * sun * 2.1) / Math.PI
      return body * light + (own ? body * 0.16 : 0)
    })
    fill(seen.map(toGrid), (i, u, v, w) => {
      const height = u * points[0][1] + v * points[1][1] + w * points[2][1]
      if (height <= at(depth, i)) return
      depth[i] = height
      // The foot of a piece is a little darker: that sets it on the ground.
      const foot = 0.8 + 0.2 * Math.min(1, Math.max(0, height / 0.14))
      for (let k = 0; k < 3; k++) {
        color[i * 3 + k] = at(lit, k) * foot
        normals[i * 3 + k] = at(n, k)
      }
    })
    fill(cast.map(toGrid), (i) => (shadow[i] = 1))
  }

  // The shadow is soft at its border.
  const soft = pixels ? shadow : blur(blur(shadow, wide, 3 * fine), wide, 2 * fine)
  // A line around the whole piece, in the edge colour of the player: it parts the piece from the Tile.
  const around = new Uint8Array(total)
  const reach = pixels ? 1 : 3
  for (let y = 0; y < high; y++)
    for (let x = 0; x < wide; x++) {
      const i = y * wide + x
      if (depth[i] === -Infinity) continue
      const inside =
        depth[i - 1] !== -Infinity &&
        depth[i + 1] !== -Infinity &&
        depth[i - wide] !== -Infinity &&
        depth[i + wide] !== -Infinity
      if (inside) continue
      for (let dy = -reach; dy <= reach; dy++)
        for (let dx = -reach; dx <= reach; dx++)
          if (dx * dx + dy * dy <= reach * reach + (pixels ? 0 : 1)) around[(y + dy) * wide + x + dx] = 1
    }

  const creased = (i: number, j: number) => {
    if (depth[j] === -Infinity) return false
    const turn =
      at(normals, i * 3) * at(normals, j * 3) +
      at(normals, i * 3 + 1) * at(normals, j * 3 + 1) +
      at(normals, i * 3 + 2) * at(normals, j * 3 + 2)
    return turn < 0.6 || Math.abs(at(depth, i) - at(depth, j)) > 0.05
  }

  const line = rgb(edge.startsWith('#') ? edge : '#201b26').map(exact)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const c = canvas.getContext('2d')
  if (!c) throw new Error('This browser cannot draw pictures')
  const image = c.createImageData(width, height)
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      let [r, g, b, a] = [0, 0, 0, 0]
      for (let sy = 0; sy < fine; sy++)
        for (let sx = 0; sx < fine; sx++) {
          const i = (y * fine + sy) * wide + x * fine + sx
          let red: number, green: number, blue: number, alpha: number
          if (depth[i] !== -Infinity) {
            red = screen(at(color, i * 3))
            green = screen(at(color, i * 3 + 1))
            blue = screen(at(color, i * 3 + 2))
            alpha = 1
            // Where two sides meet at a sharp angle, or one thing stands before another, a thin line.
            if (!pixels && (creased(i, i + 1) || creased(i, i + wide)))
              [red, green, blue] = [red * 0.62, green * 0.62, blue * 0.62]
          } else if (around[i]) {
            ;[red, green, blue, alpha] = [at(line, 0), at(line, 1), at(line, 2), 0.95]
          } else {
            ;[red, green, blue, alpha] = [0.07, 0.05, 0.02, at(soft, i) * 0.42]
          }
          r += red * alpha
          g += green * alpha
          b += blue * alpha
          a += alpha
        }
      const o = (y * width + x) * 4
      if (a > 0) {
        image.data[o] = (r / a) * 255
        image.data[o + 1] = (g / a) * 255
        image.data[o + 2] = (b / a) * 255
        image.data[o + 3] = (a / (fine * fine)) * 255
      }
    }
  const seen = bounds(width, height, (i) => at(image.data, i * 4 + 3) > 4)
  const solid = bounds(width, height, (i) => {
    const [x, y] = [i % width, Math.floor(i / width)]
    return depth[y * fine * wide + x * fine] !== -Infinity
  })
  canvas.width = seen.width
  canvas.height = seen.height
  c.putImageData(image, -seen.x, -seen.y)
  const onMap = (box: Box): Box => ({
    x: (firstX + box.x) * pixel,
    y: (firstY + box.y) * pixel,
    width: box.width * pixel,
    height: box.height * pixel,
  })
  return { href: canvas.toDataURL(), image: onMap(seen), body: onMap(solid) }
}

/** The smallest rectangle around the pixels of a picture that `has` says yes to, in pixels. */
function bounds(width: number, height: number, has: (i: number) => boolean): Box {
  let [left, top, right, bottom] = [width, height, 0, 0]
  for (let i = 0; i < width * height; i++) {
    if (!has(i)) continue
    const [x, y] = [i % width, Math.floor(i / width)]
    ;[left, top] = [Math.min(left, x), Math.min(top, y)]
    ;[right, bottom] = [Math.max(right, x + 1), Math.max(bottom, y + 1)]
  }
  return { x: left, y: top, width: Math.max(1, right - left), height: Math.max(1, bottom - top) }
}

/** Blurs a picture that is `wide` pixels wide, first along its rows and then along its columns. */
function blur(from: Float32Array, wide: number, r: number) {
  const high = from.length / wide
  const pass = (source: Float32Array, step: number, row: number, lines: number, long: number) => {
    const to = new Float32Array(source.length)
    for (let line = 0; line < lines; line++) {
      let sum = 0
      for (let i = -r; i < long; i++) {
        if (i + r < long) sum += at(source, line * row + (i + r) * step)
        if (i - r - 1 >= 0) sum -= at(source, line * row + (i - r - 1) * step)
        if (i >= 0) to[line * row + i * step] = sum / (2 * r + 1)
      }
    }
    return to
  }
  return pass(pass(from, 1, wide, high, wide), wide, 1, wide, high)
}
