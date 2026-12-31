// The camera of the 3D board: it looks at a point on the ground from a fixed angle. It knows no React.
import * as THREE from 'three'
import type { BoardMap, Point } from '../geometry'
import type { Seen } from '../view'

const TILT = (58 * Math.PI) / 180
const ZOOM = { in: 3, out: 0.6 } // compared to the whole map
type Rect = { x: number; y: number; w: number; h: number }

export class MapCamera {
  private readonly eye = new THREE.PerspectiveCamera(28, 1, 1, 160)
  private readonly corners: Point[]
  private target: Point = { x: 0, y: 0 }
  private distance = 30
  private far = 30 // the distance that shows the whole map
  private middle: Point = { x: 0, y: 0 } // what it looks at then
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
    this.far = far
    this.middle = this.target
    this.changed()
  }

  /** Only the size has changed: keep what the player looks at. */
  resize(size: { w: number; h: number }, free: Rect) {
    const seen = this.now()
    this.fit(size, free)
    this.show(seen)
  }

  now(): Seen {
    return { ...this.target, zoom: this.far / this.distance }
  }

  whole(): Seen {
    return { ...this.middle, zoom: 1 }
  }

  show({ x, y, zoom }: Seen) {
    this.look({ x, y }, this.limit(this.far / zoom))
    this.changed()
  }

  /**
   * The view in which all these places are visible, or null if they are already. The camera is as near as now or farther,
   * but never farther than for the whole map. Each place is a point above the ground and the room around it.
   */
  toShow(places: (Point & { height: number; around: number })[]): Seen | null {
    const { free } = this
    const bounds = () => {
      let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity]
      for (const { x, y, height, around } of places) {
        const pixel = this.project(x, height, y)
        const room = around * this.scaleAt(x, height, y)
        left = Math.min(left, pixel.x - room)
        right = Math.max(right, pixel.x + room)
        // The ground is tilted, so from front to back there is less room.
        top = Math.min(top, pixel.y - room * Math.sin(TILT))
        bottom = Math.max(bottom, pixel.y + room * Math.sin(TILT))
      }
      return { left, top, right, bottom }
    }
    /** How far the map has to move so that a span lies between the two edges. A wider one goes to the middle. */
    const shift = (from: number, to: number, low: number, high: number) => {
      if (to - from > high - low) return (low + high - from - to) / 2
      return from < low ? low - from : to > high ? high - to : 0
    }
    const inside = () => {
      const { left, top, right, bottom } = bounds()
      const fits = (from: number, to: number, low: number, high: number) => from >= low - 1 && to <= high + 1
      return fits(left, right, free.x, free.x + free.w) && fits(top, bottom, free.y, free.y + free.h)
    }
    if (!places.length || inside()) return null

    const [target, distance] = [this.target, this.distance]
    let zoom = this.far / distance
    let found: Seen = this.whole()
    for (let tries = 0; tries < 8 && zoom > 1; tries++) {
      this.look(target, this.limit(this.far / zoom))
      for (let step = 0; step < 3; step++) {
        const { left, top, right, bottom } = bounds()
        const middle = { x: free.x + free.w / 2, y: free.y + free.h / 2 }
        const [a, b] = [
          this.ground(middle),
          this.ground({
            x: middle.x + shift(left, right, free.x, free.x + free.w),
            y: middle.y + shift(top, bottom, free.y, free.y + free.h),
          }),
        ]
        this.look({ x: this.target.x + a.x - b.x, y: this.target.y + a.y - b.y }, this.distance)
      }
      if (inside()) {
        found = this.now()
        break
      }
      const { left, top, right, bottom } = bounds()
      zoom *= Math.min(0.96, free.w / (right - left), free.h / (bottom - top))
    }
    this.look(target, distance)
    return found
  }

  private limit(distance: number) {
    return THREE.MathUtils.clamp(distance, this.far / ZOOM.in, this.far / ZOOM.out)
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
