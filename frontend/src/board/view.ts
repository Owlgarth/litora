// What of the map a player sees, and when it moves by itself. Both boards use it. It moves only for a reason: another
// size, a choice that cannot be seen, or a place that was asked for in the log.
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { pace } from '../settings'
import type { BoardMap, Point } from './geometry'

/** The point of the map in the middle of the free part, and how large the map is: 1 shows all of it. */
export type Seen = Point & { zoom: number }
/** A place that has to be visible, with the room around it in units of the map. */
export type Wanted = { at: string; around: number }

/** How a board looks at its map. */
export type Lens = {
  now: () => Seen
  whole: () => Seen
  show: (view: Seen) => void
  /** The view in which all these places are visible, or null if they are already. */
  toShow: (places: Wanted[]) => Seen | null
}

const MOVE = 450 // ms
const BACK = 900 // ms; between two parts of one choice, there is a moment without any

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value))

/** `toShow` for a board that is seen straight from above. `free` is the free part in units of the whole map. */
export function toShowFlat(now: Seen, places: (Point & { around: number })[], free: { w: number; h: number }) {
  if (!places.length) return null
  const left = Math.min(...places.map(({ x, around }) => x - around))
  const right = Math.max(...places.map(({ x, around }) => x + around))
  const top = Math.min(...places.map(({ y, around }) => y - around))
  const bottom = Math.max(...places.map(({ y, around }) => y + around))
  const half = (zoom: number) => ({ w: free.w / 2 / zoom, h: free.h / 2 / zoom })
  const seen = half(now.zoom)
  if (left >= now.x - seen.w && right <= now.x + seen.w && top >= now.y - seen.h && bottom <= now.y + seen.h)
    return null
  // As near as now, or far enough for all of them. Never farther than the whole map.
  const zoom = Math.min(now.zoom, free.w / (right - left), free.h / (bottom - top))
  if (zoom <= 1) return { x: 0, y: 0, zoom: 1 }
  const { w, h } = half(zoom)
  // The shortest way there.
  return { x: clamp(now.x, right - w, left + w), y: clamp(now.y, bottom - h, top + h), zoom }
}

/** The middle of the island on which everybody starts: the one with the most Tiles. */
function homeOf(map: BoardMap, hexes: { id: string; island: number | null }[]): Point {
  const islands = new Map<number, Point[]>()
  for (const { id, island } of hexes) {
    const place = map.hexes.get(id)
    if (island === null || !place || place.sea) continue
    islands.set(island, [...(islands.get(island) ?? []), place])
  }
  const home = [...islands.values()].sort((a, b) => b.length - a.length)[0]
  if (!home) return { x: 0, y: 0 }
  const middle = (values: number[]) => (Math.min(...values) + Math.max(...values)) / 2
  return { x: middle(home.map(({ x }) => x)), y: middle(home.map(({ y }) => y)) }
}

type Options = {
  map: BoardMap
  hexes: { id: string; island: number | null }[]
  /** The zoom of the chosen size of the Tiles. */
  zoom: number
  recenter: number
  /** What can be chosen now. */
  wanted: Wanted[]
  /** A place that was asked for in the log. */
  place: string | null
  /** False until the board knows its size. */
  ready: boolean
}

/** Returns what has to be called when a person moves the map. */
export function useView(lens: Lens, { map, hexes, zoom, recenter, wanted, place, ready }: Options) {
  const home = useMemo(() => homeOf(map, hexes), [map, hexes])
  const latest = useRef({ lens, home, wanted })
  useLayoutEffect(() => {
    latest.current = { lens, home, wanted }
  })
  const frame = useRef(0)
  const going = useRef<Seen | null>(null) // where a movement leads
  const before = useRef<Seen | null>(null) // where the player was before the map moved for a choice
  const [own] = useMemo(() => {
    const stop = () => {
      cancelAnimationFrame(frame.current)
      going.current = null
    }
    const move = (to: Seen) => {
      stop()
      const from = latest.current.lens.now()
      const length = pace(MOVE)
      if (!length) return latest.current.lens.show(to)
      going.current = to
      const started = performance.now()
      const step = (time: number) => {
        const part = clamp((time - started) / length, 0, 1)
        const done = part * part * (3 - 2 * part)
        latest.current.lens.show({
          x: from.x + (to.x - from.x) * done,
          y: from.y + (to.y - from.y) * done,
          zoom: from.zoom * (to.zoom / from.zoom) ** done,
        })
        if (part < 1) frame.current = requestAnimationFrame(step)
        else going.current = null
      }
      frame.current = requestAnimationFrame(step)
    }
    /** At once, without a way back. */
    const jump = (to: Seen) => {
      stop()
      before.current = null
      latest.current.lens.show(to)
    }
    const taken = () => {
      stop()
      before.current = null
    }
    return [{ stop, move, jump, taken }]
  }, [])
  useEffect(() => own.stop, [own])

  // A new size, or a new board: the home island in the middle, or the whole map.
  useLayoutEffect(() => {
    if (!ready) return
    const { lens, home } = latest.current
    own.jump(zoom === 1 ? lens.whole() : { ...home, zoom })
  }, [ready, map, zoom, own])

  const recentered = useRef(recenter)
  useEffect(() => {
    if (recentered.current === recenter) return
    recentered.current = recenter
    own.jump(latest.current.lens.whole())
  }, [recenter, own])

  // Something has to be chosen: show all of it, and afterwards go back.
  const key = wanted.map(({ at }) => at).join()
  useEffect(() => {
    if (!ready) return
    if (!key) {
      const end = window.setTimeout(() => {
        const back = before.current
        before.current = null
        if (back) own.move(back)
      }, BACK)
      return () => window.clearTimeout(end)
    }
    const way = going.current
    own.stop()
    const to = latest.current.lens.toShow(latest.current.wanted)
    if (to) {
      before.current ??= way ?? latest.current.lens.now()
      own.move(to)
    }
  }, [ready, key, zoom, recenter, own])

  useEffect(() => {
    if (!ready || !place) return
    const to = latest.current.lens.toShow([{ at: place, around: 0.7 }])
    if (to) own.move(to)
  }, [ready, place, own])

  return own.taken
}
