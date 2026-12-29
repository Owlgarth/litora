// The camera of the 3D board: it looks at a point on the ground from a fixed angle. It knows no React.
import * as THREE from 'three'
import type { BoardMap, Point } from '../geometry'

const TILT = (58 * Math.PI) / 180
const ZOOM = { in: 3, out: 0.6 } // compared to the whole map
type Rect = { x: number; y: number; w: number; h: number }

export class MapCamera {
  private readonly eye = new THREE.PerspectiveCamera(28, 1, 1, 160)
  private readonly corners: Point[]
  private target: Point = { x: 0, y: 0 }
  private distance = 30
  private whole = 30 // the distance that shows the whole map
  private size = { w: 1, h: 1 }
  private free: Rect = { x: 0, y: 0, w: 1, h: 1 }
  private changed: () => void = () => undefined

  constructor(private readonly map: BoardMap) {
    this.corners = [...map.vertices.values()].map(({ x, y }) => ({ x, y }))
    // Marks are laid before the size is known, and need a camera that stands somewhere.
    this.look(this.target, this.distance)
  }

  /** `changed` is called after every movement. */
  attach(changed: () => void): THREE.PerspectiveCamera {
    this.changed = changed
    return this.eye
  }

  /** The pixel of a point of the map, at this height above the sea. */
  project(x: number, height: number, z: number): Point {
    const seen = new THREE.Vector3(x, height, z).project(this.eye)
    return { x: ((seen.x + 1) / 2) * this.size.w, y: ((1 - seen.y) / 2) * this.size.h }
  }

  /** How many pixels one unit has at a point, from left to right. */
  scaleAt(x: number, height: number, z: number): number {
    return this.project(x + 0.5, height, z).x - this.project(x - 0.5, height, z).x
  }

  /** The matrix that lays a flat drawing on the ground around this point. */
  matrix(x: number, height: number, z: number): [a: number, b: number, c: number, d: number, e: number, f: number] {
    const small = 0.05
    const o = this.project(x, height, z)
    const [right, front] = [this.project(x + small, height, z), this.project(x, height, z + small)]
    const [a, b] = [(right.x - o.x) / small, (right.y - o.y) / small]
    const [c, d] = [(front.x - o.x) / small, (front.y - o.y) / small]
    return [a, b, c, d, o.x, o.y]
  }

  /** Where the ray through a pixel meets the ground. */
  ground(pixel: Point): Point {
    const far = new THREE.Vector3((pixel.x / this.size.w) * 2 - 1, 1 - (pixel.y / this.size.h) * 2, 0.5)
    const ray = far.unproject(this.eye).sub(this.eye.position)
    const steps = -this.eye.position.y / Math.min(-1e-6, ray.y)
    return { x: this.eye.position.x + ray.x * steps, y: this.eye.position.z + ray.z * steps }
  }

  pan(from: Point, to: Point) {
    const [a, b] = [this.ground(from), this.ground(to)]
    this.look({ x: this.target.x + a.x - b.x, y: this.target.y + a.y - b.y }, this.distance)
    this.changed()
  }

  zoom(factor: number, pixel: Point) {
    const before = this.ground(pixel)
    this.look(this.target, this.limit(this.distance / factor))
    const after = this.ground(pixel)
    this.look({ x: this.target.x + before.x - after.x, y: this.target.y + before.y - after.y }, this.distance)
    this.changed()
  }

  /** Show the whole map in the part of the picture that no panel covers. */
  fit(size: { w: number; h: number }, free: Rect) {
    this.size = size
    this.free = free
    let [near, far] = [4, 120]
    for (let i = 0; i < 24; i++) {
      const middle = (near + far) / 2
      if (this.shows(middle)) far = middle
      else near = middle
    }
    this.shows(far)
    this.whole = far
    this.changed()
  }

  /** Only the size has changed: keep what the player looks at. */
  resize(size: { w: number; h: number }, free: Rect) {
    const part = this.distance / this.whole
    const { target } = this
    this.fit(size, free)
    this.look(target, this.limit(this.whole * part))
    this.changed()
  }

  private limit(distance: number) {
    return THREE.MathUtils.clamp(distance, this.whole / ZOOM.in, this.whole / ZOOM.out)
  }

  /** Moves the map into the middle of the free part, and says whether all of it is visible. */
  private shows(distance: number): boolean {
    const { x, y, w, h } = this.free
    this.look({ x: 0, y: 0 }, distance)
    let seen: Rect = { x: 0, y: 0, w: 0, h: 0 }
    for (let i = 0; i < 4; i++) {
      const points = this.corners.map((corner) => this.project(corner.x, 0, corner.y))
      const [left, right] = [Math.min(...points.map((p) => p.x)), Math.max(...points.map((p) => p.x))]
      const [top, bottom] = [Math.min(...points.map((p) => p.y)), Math.max(...points.map((p) => p.y))]
      seen = { x: left, y: top, w: right - left, h: bottom - top }
      const [is, should] = [
        this.ground({ x: (left + right) / 2, y: (top + bottom) / 2 }),
        this.ground({ x: x + w / 2, y: y + h / 2 }),
      ]
      this.look({ x: this.target.x + is.x - should.x, y: this.target.y + is.y - should.y }, distance)
    }
    return seen.w <= w && seen.h <= h
  }

  private look(target: Point, distance: number) {
    const { box } = this.map
    const { w, h } = this.size
    this.target = {
      x: THREE.MathUtils.clamp(target.x, -box.w / 2, box.w / 2),
      y: THREE.MathUtils.clamp(target.y, -box.h / 2, box.h / 2),
    }
    this.distance = distance
    const { eye, free } = this
    eye.aspect = w / h
    // The point that it looks at is in the middle of the free part, not of the window.
    eye.setViewOffset(w, h, w / 2 - (free.x + free.w / 2), h / 2 - (free.y + free.h / 2), w, h)
    eye.position.set(this.target.x, Math.sin(TILT) * distance, this.target.y + Math.cos(TILT) * distance)
    eye.lookAt(this.target.x, 0, this.target.y)
    eye.updateMatrixWorld()
  }
}
