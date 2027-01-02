// The 3D board. A canvas shows sea, Tiles and pieces, and takes no taps. What can be tapped lies over it.
import { Canvas, useThree } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import { placeOf, type Point } from '../geometry'
import { useGestures } from '../gestures'
import { Marks, usePlaceBox, type BoardProps } from '../marks'
import { banditScale, harborShift, scaleOf, TILE_ZOOM } from '../sizes'
import { useView, type Lens } from '../view'
import { LOOKS } from '../../art/pictures'
import { MapCamera } from './camera'
import { Ground, HARBOR_OUT } from './Ground'
import { release } from './models'
import { redrawShadows, stillShadows } from './movement'
import { groundAt, Pieces } from './Pieces'
import { readSeatColors } from './seats'
import { Water } from './Water'

type Props = BoardProps & { onDrawn: () => void; onLost: () => void }

const FINGER = 18 // px; no tap area has a smaller radius
const NEAR = 24 // px; so close to a piece, a tap means this piece
const PIECE_HEIGHT = 0.2

export default function Board3D(props: Props) {
  const { map, hexes, harbors, style, pieces = [], robber, pirate, merchant, focus } = props
  const {
    targets = [],
    ghost = null,
    chosen,
    fresh,
    spots,
    recenter = 0,
    place = null,
    sizes,
    test,
    onPick,
    onSpot,
    onSelect,
    onDrawn,
    onLost,
  } = props
  const { t } = useTranslation()
  const root = useRef<HTMLDivElement>(null)
  const free = useRef<HTMLDivElement>(null)
  const marks = useRef<SVGSVGElement>(null)
  const [camera] = useState(() => new MapCamera(map))
  const [colors] = useState(readSeatColors) // they never change during a game
  const scale = scaleOf(sizes)
  const harborOut = HARBOR_OUT + harborShift(scale)
  const [fitted, setFitted] = useState(false) // the camera knows the size of the board

  const inside = ({ x, y }: Point): Point => {
    const frame = root.current?.getBoundingClientRect()
    return { x: x - (frame?.left ?? 0), y: y - (frame?.top ?? 0) }
  }
  const lens: Lens = {
    now: () => camera.now(),
    whole: () => camera.whole(),
    show: (view) => camera.show(view),
    toShow: (places) =>
      camera.toShow(
        places.flatMap(({ at, around }) => {
          const point = placeOf(map, at)
          return point ? [{ x: point.x, y: point.y, height: groundAt(map, at), around }] : []
        }),
      ),
  }
  const wanted = targets.map(({ id, look }) => ({ at: id, around: look === 'hex' ? 0.9 : 0.45 }))
  const zoomed = TILE_ZOOM[sizes?.tile ?? 'M']
  const taken = useView(lens, { map, hexes, zoom: zoomed, recenter, wanted, place, ready: fitted })
  const { handlers, wasTap } = useGestures(root, {
    pan: (from, to) => {
      taken()
      camera.pan(inside(from), inside(to))
    },
    zoom: (factor, point) => {
      taken()
      camera.zoom(factor, inside(point))
    },
  })

  const lay = ({ x, y }: Point, angle: number, id: string) => {
    const numbers = camera.matrix(x, groundAt(map, id), y).map((number) => number.toFixed(3))
    return `matrix(${numbers.join(' ')})${angle ? ` rotate(${angle})` : ''}`
  }
  const where = (id: string) => {
    const place = placeOf(map, id)
    if (!place) return null
    const height = groundAt(map, id)
    const scale = camera.scaleAt(place.x, height, place.y)
    return { ...camera.project(place.x, height, place.y), gap: scale * 0.75 + 6 }
  }
  const room = () => {
    const [outer, inner] = [root.current?.getBoundingClientRect(), free.current?.getBoundingClientRect()]
    if (!outer || !inner) return null
    return { width: outer.width, height: outer.height, left: inner.left - outer.left, right: outer.right - inner.right }
  }
  const { layBox, content } = usePlaceBox(props.box, where, room)

  /** Lay all marks again, directly in the page: this happens for every movement of the camera. */
  const layMarks = () => {
    for (const mark of marks.current?.querySelectorAll<SVGElement>('[data-lay]') ?? []) {
      const [id = '', x, y, angle] = (mark.dataset.lay ?? '').split(' ')
      const point = { x: Number(x), y: Number(y) }
      mark.setAttribute('transform', lay(point, Number(angle), id))
      const hit = mark.querySelector<SVGCircleElement>('circle.hit')
      if (hit)
        hit.setAttribute('transform', upright(camera, point, groundAt(map, id), Number(angle), hit.r.baseVal.value))
    }
    layBox()
  }
  const moved = useRef(layMarks)
  useLayoutEffect(() => {
    moved.current = layMarks
    layMarks()
  })
  const [onMove] = useState(() => () => moved.current())

  /** Round tap areas overlap. The mark whose middle is nearest to the finger was meant. */
  const meant = (event: MouseEvent, id: string) => {
    if (map.hexes.has(id)) return id
    const finger = inside({ x: event.clientX, y: event.clientY })
    const ids = targets.length ? targets.map((target) => target.id) : (spots ?? [])
    return nearest(ids, (one) => distance(where(one), finger)) ?? id
  }
  /** A tap beside all marks: a piece, the land or the open sea. */
  const tapped = (event: MouseEvent) => {
    if (!wasTap()) return
    const finger = inside({ x: event.clientX, y: event.clientY })
    const point = camera.ground(finger)
    const hex = nearest([...map.hexes.values()], (one) => Math.hypot(one.x - point.x, one.y - point.y))
    const free = !targets.length && !ghost
    const seen = pieces.filter((piece) => distance(at(piece.at), finger) <= NEAR)
    const piece = free ? nearest(seen, (one) => distance(at(one.at), finger)) : undefined
    // The game screen ends a question when the open sea is tapped. It cannot see what was tapped on a canvas.
    if (piece || hex?.sea === false) event.stopPropagation()
    // Only the 19 to 33 Tiles of land are something to ask about.
    const tile = hex?.sea === false ? [...map.hexes].find(([, one]) => one === hex)?.[0] : undefined
    if (free) onSelect?.(piece?.seat ?? null, piece?.at ?? tile)
  }
  const at = (id: string) => {
    const place = placeOf(map, id)
    return place ? camera.project(place.x, groundAt(map, id) + PIECE_HEIGHT * scale.piece, place.y) : null
  }

  // Whatever changes on the map changes the shadows.
  const shadows = useMemo(
    () => ({
      pieces,
      hexes,
      robber,
      pirate,
      merchant,
      focus,
      ghost,
      style,
      size: scale.piece,
      land: scale.land,
      scenery: scale.scenery,
    }),
    [pieces, hexes, robber, pirate, merchant, focus, ghost, style, scale.piece, scale.land, scale.scenery],
  )

  return (
    <div ref={root} className="solid" data-board="3d" role="presentation" {...handlers} onClick={tapped}>
      <Canvas flat shadows="percentage" dpr={[1, 2]} frameloop="demand">
        <color attach="background" args={[LOOKS[style].deep]} />
        <hemisphereLight args={['#fff3e0', '#a8875f', 1.8]} />
        <directionalLight
          position={[-7, 12, 5]}
          intensity={2.1}
          color="#fff0d6"
          castShadow
          shadow-mapSize={[2048, 2048]}
          shadow-normalBias={0.03}
          shadow-camera-left={-12}
          shadow-camera-right={12}
          shadow-camera-top={10}
          shadow-camera-bottom={-10}
          shadow-camera-near={1}
          shadow-camera-far={34}
        />
        <Water map={map} style={style} />
        {/* Shapes and materials are kept for the whole visit, so they are not thrown away with the board. */}
        <group dispose={null}>
          <Ground
            {...{ map, hexes, harbors, style }}
            robber={ghost?.kind === 'robber' ? ghost.at : (robber ?? null)}
            size={scale.sign}
            land={scale.land}
            scenery={scale.scenery}
            out={harborOut}
          />
          <Pieces
            {...{ map, style, pieces, robber, pirate, merchant, focus, ghost, colors }}
            size={scale.piece}
            bandit={banditScale(scale)}
          />
        </group>
        <Shadows of={shadows} />
        {test && <Cost />}
        <Rig
          camera={camera}
          root={root}
          free={free}
          onFit={() => setFitted(true)}
          onMove={onMove}
          onDrawn={onDrawn}
          onLost={onLost}
        />
      </Canvas>
      <svg ref={marks} className="marks">
        <title>{t('board.label')}</title>
        <Marks
          {...{
            map,
            hexes,
            harbors,
            pieces,
            targets,
            ghost,
            chosen,
            fresh,
            scale,
            spots,
            onPick,
            onSpot,
            lay,
            meant,
            wasTap,
          }}
          harborOut={harborOut}
          round
        />
      </svg>
      <div ref={free} className="free" />
      {content}
    </div>
  )
}

const distance = (a: Point | null, b: Point) => (a ? Math.hypot(a.x - b.x, a.y - b.y) : Infinity)
function nearest<T>(all: T[], far: (one: T) => number): T | undefined {
  let [best, least]: [T | undefined, number] = [undefined, Infinity]
  for (const one of all) {
    const now = far(one)
    if (now < least) [best, least] = [one, now]
  }
  return best
}

/** Undoes the tilt of the ground for a tap area: on the screen it is a circle, large enough for a finger. */
function upright(camera: MapCamera, { x, y }: Point, height: number, angle: number, radius: number): string {
  const [a, b, c, d] = camera.matrix(x, height, y)
  const size = Math.max(FINGER, radius * Math.hypot(a, b)) / radius
  const undone = size / (a * d - b * c)
  const numbers = [d * undone, -b * undone, -c * undone, a * undone].map((number) => number.toFixed(4))
  return `rotate(${-angle}) matrix(${numbers.join(' ')} 0 0)`
}

/** Draws the shadows again when `of` is a new object. */
function Shadows({ of }: { of: object }) {
  const gl = useThree((three) => three.gl)
  const invalidate = useThree((three) => three.invalidate)
  useEffect(() => stillShadows(gl), [gl])
  useEffect(() => {
    redrawShadows(gl)
    invalidate()
  }, [gl, invalidate, of])
  return null
}

declare global {
  interface Window {
    /** Only in test games: how long the device needs for one picture. With 0, only the number of the last picture. */
    boardCost?: (pictures?: number) => { median: number; calls: number; triangles: number; picture: number }
  }
}
function Cost() {
  const gl = useThree((three) => three.gl)
  const scene = useThree((three) => three.scene)
  const camera = useThree((three) => three.camera)
  useEffect(() => {
    window.boardCost = (pictures = 60) => {
      const context = gl.getContext()
      const pixel = new Uint8Array(4)
      const times = Array.from({ length: pictures }, () => {
        const start = performance.now()
        gl.render(scene, camera)
        context.readPixels(0, 0, 1, 1, context.RGBA, context.UNSIGNED_BYTE, pixel) // waits for the graphics card
        return performance.now() - start
      }).sort((a, b) => a - b)
      const { calls, triangles, frame } = gl.info.render
      return { median: times[pictures >> 1] ?? 0, calls, triangles, picture: frame }
    }
    return () => {
      delete window.boardCost
    }
  }, [gl, scene, camera])
  return null
}

type RigProps = {
  camera: MapCamera
  root: RefObject<HTMLDivElement | null>
  free: RefObject<HTMLDivElement | null>
  onFit: () => void
  onMove: () => void
  onDrawn: () => void
  onLost: () => void
}

/** Connects the camera with the canvas and with the space that no panel covers. */
function Rig({ camera, root, free, onFit, onMove, onDrawn, onLost }: RigProps) {
  const fitted = useRef(onFit)
  const set = useThree((three) => three.set)
  const invalidate = useThree((three) => three.invalidate)
  const canvas = useThree((three) => three.gl.domElement)
  useEffect(() => {
    // Closing the board ends its context, too. That is no accident, so nobody listens any more by then.
    canvas.addEventListener('webglcontextlost', onLost)
    return () => {
      canvas.removeEventListener('webglcontextlost', onLost)
      release()
    }
  }, [canvas, onLost])
  useEffect(() => {
    set({
      camera: camera.attach(() => {
        onMove()
        invalidate()
      }),
    })
  }, [camera, set, invalidate, onMove])

  useEffect(() => {
    const [outer, inner] = [root.current, free.current]
    if (!outer || !inner) return
    const measure = () => {
      const [a, b] = [outer.getBoundingClientRect(), inner.getBoundingClientRect()]
      return [
        { w: Math.max(1, a.width), h: Math.max(1, a.height) },
        { x: b.left - a.left, y: b.top - a.top, w: Math.max(1, b.width), h: Math.max(1, b.height) },
      ] as const
    }
    camera.fit(...measure())
    fitted.current()
    const watch = new ResizeObserver(() => camera.resize(...measure()))
    watch.observe(inner)
    return () => watch.disconnect()
  }, [camera, root, free])

  useEffect(() => {
    // Two pictures later, the first one is on the screen.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(onDrawn)
    })
    return () => cancelAnimationFrame(frame)
  }, [onDrawn])
  return null
}
