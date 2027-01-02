// The solid bodies that the pieces are made of, as plain triangles. No library: the flat board draws them without one,
// and the 3D board turns them into its own shapes. One unit is the side of a hex, y is up, z grows to the front.
export type V3 = [number, number, number]
export type Face = { a: V3; b: V3; c: V3; color: string }

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const normalOf = ({ a, b, c }: Face): V3 => {
  const n = cross(sub(b, a), sub(c, a))
  const long = Math.hypot(...n) || 1
  return [n[0] / long, n[1] / long, n[2] / long]
}

/** All bodies here are convex, so every side is turned away from the middle of its body. */
function convex(points: V3[], sides: number[][]): V3[][] {
  const middle = points.reduce<V3>((m, p) => [m[0] + p[0], m[1] + p[1], m[2] + p[2]], [0, 0, 0])
  middle.forEach((v, i) => (middle[i] = v / points.length))
  const triangles: V3[][] = []
  for (const side of sides) {
    const corners = side.map((i) => points[i] as V3)
    for (let i = 1; i + 1 < corners.length; i++) {
      const [a, b, c] = [corners[0], corners[i], corners[i + 1]] as [V3, V3, V3]
      const n = cross(sub(b, a), sub(c, a))
      if (Math.hypot(...n) < 1e-9) continue
      triangles.push(dot(n, sub(a, middle)) < 0 ? [a, c, b] : [a, b, c])
    }
  }
  return triangles
}

export type Body = V3[][]
export function box(w: number, h: number, d: number): Body {
  const p: V3[] = []
  for (const y of [-h / 2, h / 2])
    for (const [x, z] of [
      [-w / 2, -d / 2],
      [w / 2, -d / 2],
      [w / 2, d / 2],
      [-w / 2, d / 2],
    ] as const)
      p.push([x, y, z])
  return convex(p, [
    [0, 1, 2, 3],
    [4, 5, 6, 7],
    [0, 1, 5, 4],
    [1, 2, 6, 5],
    [2, 3, 7, 6],
    [3, 0, 4, 7],
  ])
}
/** Also a cone (top 0) and a pyramid (4 sides). */
export function cylinder(top: number, bottom: number, h: number, sides = 12, turn = 0): Body {
  const p: V3[] = []
  for (const [radius, y] of [
    [bottom, -h / 2],
    [top, h / 2],
  ] as const)
    for (let i = 0; i < sides; i++) {
      const a = turn + (i / sides) * Math.PI * 2
      p.push([Math.sin(a) * radius, y, Math.cos(a) * radius])
    }
  const round = [...Array(sides).keys()]
  return convex(p, [
    round,
    round.map((i) => i + sides),
    ...round.map((i) => [i, (i + 1) % sides, ((i + 1) % sides) + sides, i + sides]),
  ])
}
export const cone = (radius: number, h: number, sides = 12, turn = 0) => cylinder(0, radius, h, sides, turn)
/** A roof with two slopes: its gables look to the front and back. It stands on y = 0. */
export function gable(w: number, h: number, d: number): Body {
  const p: V3[] = []
  for (const z of [-d / 2, d / 2]) p.push([-w / 2, 0, z], [w / 2, 0, z], [0, h, z])
  return convex(p, [
    [0, 1, 2],
    [3, 4, 5],
    [0, 1, 4, 3],
    [1, 2, 5, 4],
    [2, 0, 3, 5],
  ])
}
export function ball(radius: number, sides = 10, rings = 6): Body {
  const out: Body = []
  const at = (i: number, j: number): V3 => {
    const [a, b] = [(i / sides) * Math.PI * 2, (j / rings) * Math.PI]
    return [radius * Math.sin(b) * Math.sin(a), radius * Math.cos(b), radius * Math.sin(b) * Math.cos(a)]
  }
  for (let i = 0; i < sides; i++)
    for (let j = 0; j < rings; j++) {
      const [a, b, c, d] = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)]
      for (const [p, q, r] of [
        [a, d, c],
        [a, c, b],
      ] as [V3, V3, V3][])
        if (Math.hypot(...cross(sub(q, p), sub(r, p))) > 1e-9) out.push([p, q, r])
    }
  return out
}

/** Turned around x, then y, then z, like three.js does it. */
function turned([x, y, z]: V3, [rx, ry, rz]: V3): V3 {
  ;[x, y] = [x * Math.cos(rz) - y * Math.sin(rz), x * Math.sin(rz) + y * Math.cos(rz)]
  ;[x, z] = [x * Math.cos(ry) + z * Math.sin(ry), -x * Math.sin(ry) + z * Math.cos(ry)]
  ;[y, z] = [y * Math.cos(rx) - z * Math.sin(rx), y * Math.sin(rx) + z * Math.cos(rx)]
  return [x, y, z]
}
/** A body in one colour at its place. */
export function part(body: Body, color: string, at: V3 = [0, 0, 0], turn: V3 = [0, 0, 0]): Face[] {
  return body.map((triangle) => {
    const [a, b, c] = triangle.map((p) => {
      const [x, y, z] = turned(p, turn)
      return [x + at[0], y + at[1], z + at[2]] as V3
    }) as [V3, V3, V3]
    return { a, b, c, color }
  })
}
/** Turns a whole model around the upright axis. */
export const spin = (faces: Face[], angle: number): Face[] =>
  faces.map(({ a, b, c, color }) => ({
    a: turned(a, [0, angle, 0]),
    b: turned(b, [0, angle, 0]),
    c: turned(c, [0, angle, 0]),
    color,
  }))
