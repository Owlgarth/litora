// Colours as numbers, and noise for uneven land.
export type RGB = [number, number, number]

export const rgb = (hex: string): RGB => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as RGB
export const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v)
export const mix = (a: RGB, b: RGB, t: number): RGB => {
  const k = clamp(t)
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]
}
export const tint = (a: RGB, k: number): RGB => [a[0] * k, a[1] * k, a[2] * k]
export const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a))
  return t * t * (3 - 2 * t)
}

/** The same number from 0 to 1 for the same place and seed. */
export function hash(x: number, y: number, s: number) {
  let n = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1442695041)) | 0
  n = Math.imul(n ^ (n >>> 13), 1274126177)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}
export function noise(x: number, y: number, s = 0) {
  const xi = Math.floor(x),
    yi = Math.floor(y),
    xf = x - xi,
    yf = y - yi
  const u = xf * xf * (3 - 2 * xf),
    v = yf * yf * (3 - 2 * yf)
  const a = hash(xi, yi, s),
    b = hash(xi + 1, yi, s),
    c = hash(xi, yi + 1, s),
    d = hash(xi + 1, yi + 1, s)
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
}
export function fbm(x: number, y: number, s = 0, octaves = 4) {
  let sum = 0,
    amp = 0.5,
    f = 1
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise(x * f, y * f, s + i * 17)
    f *= 2.03
    amp *= 0.5
  }
  return sum / (1 - amp * 2)
}
/** Sharp crests, as on rock. */
export function ridged(x: number, y: number, s = 0) {
  let sum = 0,
    amp = 0.55,
    f = 1
  for (let i = 0; i < 4; i++) {
    const r = 1 - Math.abs(noise(x * f, y * f, s + i * 31) * 2 - 1)
    sum += amp * r * r
    f *= 2.1
    amp *= 0.5
  }
  return sum
}
