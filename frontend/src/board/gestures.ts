// Drag, pinch and wheel, for both boards. It knows only pixels, and whether something was a tap.
import { useEffect, useRef, type PointerEvent, type RefObject } from 'react'
import type { Point } from './geometry'

const TAP_SLOP = 8 // px; a longer drag moves the map

type Camera = {
  /** What was under `from` moves to `to`. */
  pan: (from: Point, to: Point) => void
  /** What is under `point` stays there. */
  zoom: (factor: number, point: Point) => void
}

const middle = (points: Point[]): Point => ({
  x: points.reduce((sum, point) => sum + point.x, 0) / points.length,
  y: points.reduce((sum, point) => sum + point.y, 0) / points.length,
})
const span = ([a, b]: Point[]) => (a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 1)

export function useGestures(element: RefObject<Element | null>, { pan, zoom }: Camera) {
  const touches = useRef(new Map<number, Point>())
  const moved = useRef(0)

  useEffect(() => {
    // React listens to `wheel` in a way that cannot stop the page from zooming, so it is added here.
    const target = element.current
    const wheel = (event: Event) => {
      const { deltaY, clientX, clientY } = event as WheelEvent
      event.preventDefault()
      zoom(Math.exp(-deltaY * 0.0015), { x: clientX, y: clientY })
    }
    target?.addEventListener('wheel', wheel, { passive: false })
    return () => target?.removeEventListener('wheel', wheel)
  })

  const up = (event: PointerEvent) => touches.current.delete(event.pointerId)
  return {
    handlers: {
      onPointerDown: (event: PointerEvent) => {
        if (!touches.current.size) moved.current = 0
        touches.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
      },
      onPointerMove: (event: PointerEvent) => {
        const all = touches.current
        const old = all.get(event.pointerId)
        if (!old) return
        const before = [...all.values()]
        all.set(event.pointerId, { x: event.clientX, y: event.clientY })
        const after = [...all.values()]
        moved.current += Math.hypot(event.clientX - old.x, event.clientY - old.y)
        if (moved.current <= TAP_SLOP) return
        pan(middle(before), middle(after))
        if (after.length === 2) zoom(span(after) / Math.max(1, span(before)), middle(after))
      },
      onPointerUp: up,
      onPointerCancel: up,
      onPointerLeave: up,
    },
    /** False after a movement. Ask it while handling a click. */
    wasTap: () => moved.current <= TAP_SLOP,
  }
}
