// A small painter for landscapes with height: a height map gets light, shadows and soft corners, and is then seen a
// little from the front, so that mountains stand up and houses show their walls.
import { random } from '../basics'
import { clamp, noise, rgb, tint, type RGB } from './colors'

export const W = 576 // points across a tile, which is 2 units wide
const LINES = 648 // more rows than the picture: what lies below it can stand up into it
const P = 2 / W
const TOP = -0.98
export const LIFT = 0.8 // how far one unit of height moves up on the screen

type Colour = RGB | ((height: number, x: number, y: number) => RGB)
/** A side of a thing that faces the viewer: `[r, g, b, glow]`. */
type Wall = (x: number, z: number) => [number, number, number, number]
type Point = [height: number, color: RGB, glow?: number]
type XY = [number, number]
export type Light = { sun: string; sky: string; shade: number }

export class Scene {
  readonly seed: number
  readonly chance: () => number
  private readonly heights = new Float32Array(W * LINES)
  private readonly bases = new Float32Array(W * LINES)
  private readonly colors = new Float32Array(W * LINES * 3)
  private readonly glows = new Float32Array(W * LINES)
  private readonly sides = new Uint8Array(W * LINES)
  /** The land before things stand on it. */
  private readonly flat = new Float32Array(W * LINES)
  private readonly walls: (Wall | null)[] = [null]

  constructor(seed: number) {
    this.seed = seed
    this.chance = random(seed * 7919 + 13)
  }
  private set(i: number, height: number, color: RGB, glow = 0, wall = 0, base = 0) {
    this.heights[i] = height
    this.colors.set(color, i * 3)
    this.glows[i] = glow
    this.sides[i] = wall
    this.bases[i] = base
  }
  /** The land itself. */
  land(at: (x: number, y: number) => Point) {
    for (let j = 0; j < LINES; j++)
      for (let i = 0; i < W; i++) {
        const [height, color, glow] = at(-1 + (i + 0.5) * P, TOP + (j + 0.5) * P)
        this.set(j * W + i, height, color, glow)
      }
    this.flat.set(this.heights)
  }
  ground(x: number, y: number) {
    const i = clamp(Math.round((x + 1) / P), 0, W - 1),
      j = clamp(Math.round((y - TOP) / P), 0, LINES - 1)
    return this.flat[j * W + i] ?? 0
  }
  wall(at: Wall) {
    this.walls.push(at)
    return this.walls.length - 1
  }
  /** A thing on the land. `at(u, v)`, both from -1 to 1, gives its point there, or nothing. */
  put(
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    at: (u: number, v: number, x: number, y: number) => Point | null,
    wall = 0,
    base = this.ground(cx, cy),
  ) {
    const i0 = Math.max(0, Math.floor((cx - rx + 1) / P)),
      i1 = Math.min(W - 1, Math.ceil((cx + rx + 1) / P))
    const j0 = Math.max(0, Math.floor((cy - ry - TOP) / P)),
      j1 = Math.min(LINES - 1, Math.ceil((cy + ry - TOP) / P))
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const x = -1 + (i + 0.5) * P,
          y = TOP + (j + 0.5) * P
        const point = at((x - cx) / rx, (y - cy) / ry, x, y)
        const k = j * W + i
        if (!point || base + point[0] <= (this.heights[k] ?? 0)) continue
        this.set(k, base + point[0], point[1], point[2], wall, base)
      }
  }

  // ---- Simple bodies ----
  dome(x: number, y: number, r: number, high: number, color: Colour, { lift = 0, lumps = 0 } = {}) {
    this.put(x, y, r, r, (u, v, px, py) => {
      const d = u * u + v * v
      if (d > 1) return null
      const bump = lumps ? (noise(px * 45, py * 45, this.seed) - 0.5) * lumps : 0
      const height = lift + high * Math.sqrt(1 - d) + bump
      return [height, typeof color === 'function' ? color(height - lift, px, py) : color]
    })
  }
  cone(x: number, y: number, r: number, high: number, color: Colour, { lift = 0, glow = 0, rough = 0, wall = 0 } = {}) {
    const reach = r * 1.15
    this.put(
      x,
      y,
      reach,
      reach,
      (u, v, px, py) => {
        const ragged = 1 + (rough ? Math.sin(Math.atan2(v, u) * 9 + x * 40) * rough : 0)
        const d = Math.hypot(u, v) * 1.15 * ragged
        if (d > 1) return null
        const height = lift + high * (1 - d)
        return [height, typeof color === 'function' ? color(1 - d, px, py) : color, glow]
      },
      wall,
    )
  }
  box(x: number, y: number, rx: number, ry: number, high: number, color: RGB, { wall = 0, base = NaN } = {}) {
    this.put(x, y, rx, ry, () => [high, color], wall, Number.isNaN(base) ? undefined : base)
  }
  /** A roof whose ridge runs from left to right. */
  roof(x: number, y: number, rx: number, ry: number, low: number, high: number, color: RGB, wall: number) {
    this.put(
      x,
      y,
      rx,
      ry,
      (_, v) => [low + high * (1 - Math.abs(v)), tint(color, Math.floor((v + 1) * 5) & 1 ? 0.9 : 1.06)],
      wall,
    )
  }
  pillar(x: number, y: number, r: number, high: number, color: RGB, { wall = 0 } = {}) {
    this.put(x, y, r, r, (u, v) => (u * u + v * v > 1 ? null : [high, color]), wall)
  }
  /** A thick line over the land. `high` may change from one end to the other. */
  line(a: XY, b: XY, r: number, high: number, color: RGB) {
    const steps = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (r * 0.4)) + 1
    for (let s = 0; s <= steps; s++) {
      const t = s / steps
      this.put(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, r, r, (u, v) => {
        const d = u * u + v * v
        return d > 1 ? null : [high + r * 0.6 * Math.sqrt(1 - d), color]
      })
    }
  }

  // ---- The picture ----
  /** The light that falls on each point of the land. */
  private lit(light: Light) {
    const { heights, colors, glows, sides } = this
    const from = [-0.66, 0.16, 0.73] as const
    const level = Math.hypot(from[0], from[1]),
      rise = from[2] / level
    const sun = tint(rgb(light.sun), (0.9 * 1.15) / 255),
      sky = tint(rgb(light.sky), 0.95 / 255)
    let top = 0
    for (const height of heights) if (height > top) top = height
    const soft = blur(heights, 12)
    const lit = new Float32Array(W * LINES * 3)
    for (let j = 0; j < LINES; j++)
      for (let i = 0; i < W; i++) {
        const k = j * W + i
        const side = sides[k] ?? 0
        const height = heights[k] ?? 0
        // The edge of a thing does not slope down to what lies beside it.
        const near = (di: number, dj: number) => {
          const n = clamp(j + dj, 0, LINES - 1) * W + clamp(i + di, 0, W - 1)
          return side && sides[n] !== side ? height : (heights[n] ?? 0)
        }
        const nx = -(near(2, 0) - near(-2, 0)) / (4 * P),
          ny = -(near(0, 2) - near(0, -2)) / (4 * P)
        const slope = Math.max(0, (nx * from[0] + ny * from[1] + from[2]) / Math.hypot(nx, ny, 1))
        let dark = 0
        for (let s = 1; s < 60 && dark < 1; s++) {
          const d = s * 3
          const ray = height + d * P * rise + 0.006
          if (ray > top) break
          const x = Math.round(i + (from[0] / level) * d),
            y = Math.round(j + (from[1] / level) * d)
          if (x < 0 || x >= W || y < 0 || y >= LINES) break
          const over = (heights[y * W + x] ?? 0) - ray
          if (over > 0) dark = Math.min(1, dark + 0.35 + over * 18)
        }
        const corner = clamp(1 - ((soft[k] ?? 0) - height) * 3.2 * light.shade, 0.5, 1.08)
        const glow = glows[k] ?? 0
        for (let c = 0; c < 3; c++) {
          const base = colors[k * 3 + c] ?? 0
          const value = base * ((sky[c] ?? 0) * 0.62 + (sun[c] ?? 0) * slope * (1 - dark * 0.9)) * corner
          lit[k * 3 + c] = value + (base * 1.12 - value) * glow
        }
      }
    return { lit, wallLight: [0, 1, 2].map((c) => (sky[c] ?? 0) * 0.6 + (sun[c] ?? 0) * 0.18) }
  }
  /** The scene as seen from the front, and apart from it what glows in it. */
  render(light: Light) {
    const { heights, bases, glows, sides } = this
    const { lit, wallLight } = this.lit(light)
    const picture = new ImageData(W, W),
      shine = new ImageData(W, W)
    const write = (x: number, y: number, r: number, g: number, b: number, glow: number) => {
      const o = (y * W + x) * 4
      picture.data.set([r, g, b, 255], o)
      shine.data.set([r * glow, g * glow, b * glow, 255], o)
    }
    // Each column from the front to the back: a point hides what lies behind it and lower.
    for (let i = 0; i < W; i++) {
      let lowest = W
      for (let j = LINES - 1; j >= 0 && lowest > 0; j--) {
        const k = j * W + i
        const y = TOP + (j + 0.5) * P
        const row = Math.floor((y - (heights[k] ?? 0) * LIFT + 1) / P)
        if (row >= lowest) continue
        const wall = this.walls[sides[k] ?? 0]
        for (let s = Math.max(0, row); s < lowest; s++) {
          if (wall && s > row + 1) {
            const z = (y - (-1 + (s + 0.5) * P)) / LIFT - (bases[k] ?? 0)
            const [r, g, b, glow] = wall(-1 + (i + 0.5) * P, z)
            const low = clamp(0.72 + z * 2, 0.72, 1)
            const by = (c: number) => (wallLight[c] ?? 0) * low + (1 - (wallLight[c] ?? 0) * low) * glow
            write(i, s, r * by(0), g * by(1), b * by(2), glow)
          } else {
            const f = 1 - Math.min(0.2, Math.max(0, s - row - 2) * 0.004)
            write(i, s, (lit[k * 3] ?? 0) * f, (lit[k * 3 + 1] ?? 0) * f, (lit[k * 3 + 2] ?? 0) * f, glows[k] ?? 0)
          }
        }
        lowest = Math.max(0, row)
      }
    }
    return { picture, shine }
  }
}

/** The mean of the points around each one, first along the rows and then along the columns. */
function blur(source: Float32Array, radius: number) {
  const pass = (from: Float32Array, count: number, length: number, step: number, stride: number) => {
    const to = new Float32Array(from.length)
    for (let n = 0; n < count; n++) {
      const start = n * stride
      const at = (i: number) => from[start + clamp(i, 0, length - 1) * step] ?? 0
      let sum = 0
      for (let i = -radius; i <= radius; i++) sum += at(i)
      for (let i = 0; i < length; i++) {
        to[start + i * step] = sum / (radius * 2 + 1)
        sum += at(i + radius + 1) - at(i - radius)
      }
    }
    return to
  }
  return pass(pass(source, LINES, W, 1, W), W, LINES, W, 1)
}
