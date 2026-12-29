// The flat board. It draws what it gets and reports taps by ID. It knows no rules, no modes and no commands.
import {
  memo,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from 'react'
import { useTranslation } from 'react-i18next'
import type { View } from '../api/types'
import { FIGURE } from '../art/icons'
import { ART, pictureUrl, type Style } from '../art/pictures'
import { placeOf, type BoardMap } from './geometry'
import { PieceShape, pose, type Piece, type PieceKind } from './pieces'

const TAP_SLOP = 8 // px; a longer drag moves the map
const SEA = { deep: '#2a6673', shallow: '#3f8c94', shore: '#84bfb4' }
const BORDER = '#3f2817'
const hexPath = (radius: number) =>
  `M${[0, 1, 2, 3, 4, 5]
    .map((i) => {
      const angle = Math.PI / 6 + (i * Math.PI) / 3
      return `${(Math.cos(angle) * radius).toFixed(3)},${(Math.sin(angle) * radius).toFixed(3)}`
    })
    .join('L')}Z`
const LAND = hexPath(1.09)
const TILE = hexPath(ART)
const CELL = hexPath(1)
const SHORE = hexPath(1.3)
const SHALLOW = hexPath(1.55)

type Hex = View['board']['hexes'][number]
/** A place that can be tapped. `path`: a line, `spot`: a Crossing, `push`: a Crossing with a Warden, `hex`: a whole Tile. */
export type Target = { id: string; look: 'path' | 'spot' | 'push' | 'hex'; seats?: number[]; faint?: boolean }
export type Ghost = { kind: PieceKind | 'robber' | 'pirate' | 'mark'; at: string; seat: number; level?: number }

const pips = (number: number) => 6 - Math.abs(7 - number)
const at = (point: { x: number; y: number }) => `translate(${point.x} ${point.y})`

const Tile = memo(function Tile({
  hex,
  x,
  y,
  style,
  blocked,
}: {
  hex: Hex
  x: number
  y: number
  style: Style
  blocked: boolean
}) {
  const { number } = hex
  const color = number === 6 || number === 8 ? '#b3261e' : '#2b2520'
  return (
    <g transform={`translate(${x} ${y})`} data-id={hex.id} data-terrain={hex.terrain ?? 'uncharted'}>
      <image
        href={pictureUrl(style, (hex.terrain as 'hills' | null) ?? 'uncharted')}
        x="-1"
        y="-1"
        width="2"
        height="2"
      />
      <path d={TILE} fill="none" stroke={BORDER} strokeWidth=".04" />
      {!hex.terrain && (
        <text y=".2" fontSize=".62" fill="#f3eadb">
          ?
        </text>
      )}
      {blocked && <path d={TILE} fill="#1d1522" opacity=".5" />}
      {number && (
        <g transform="translate(0 .19) scale(.86)" opacity={blocked ? 0.6 : 1}>
          <circle cy=".025" r=".345" fill="#0003" />
          <circle r=".33" fill="#fffaf0" />
          <text y=".1" fontSize=".37" fontWeight="700" fill={color}>
            {number}
          </text>
          {Array.from({ length: pips(number) }, (_, i) => (
            <circle key={i} cx={(i - (pips(number) - 1) / 2) * 0.075} cy=".2" r=".026" fill={color} />
          ))}
        </g>
      )}
    </g>
  )
})

const HARBOR: Record<string, ReactNode> = {
  brick: (
    <path
      d="M-.22.01h.2v.12h-.2ZM.02.01h.2v.12h-.2ZM-.1-.14h.2v.12h-.2Z"
      fill="#ffc79a"
      stroke="#6e2410"
      strokeWidth=".025"
    />
  ),
  lumber: (
    <>
      <path d="M-.03.14h.06v.12h-.06Z" fill="#4a2f1e" />
      <path d="M0-.34.17-.04.09-.05.22.17H-.22L-.09-.05-.17-.04Z" fill="#79b35c" stroke="#16381f" strokeWidth=".025" />
    </>
  ),
  wool: (
    <>
      <path d="M-.08.07v.1M.07.07v.1" stroke="#3a2c22" strokeWidth=".035" />
      <ellipse rx=".17" ry=".115" fill="#fffaf0" stroke="#3a2c22" strokeWidth=".022" />
      <circle cx=".17" cy="-.04" r=".062" fill="#3a2c22" />
    </>
  ),
  grain: (
    <path
      d="M0 .22V-.2M0-.12l.1-.1M0-.12l-.1-.1M0 0l.1-.1M0 0l-.1-.1M0 .12l.1-.1M0 .12l-.1-.1"
      stroke="#8a4f08"
      strokeWidth=".055"
      strokeLinecap="round"
      fill="none"
    />
  ),
  ore: (
    <>
      <path d="M-.32.2 0-.34.32.2Z" fill="#4a4650" />
      <path d="M-.12-.14 0-.34.12-.14.04-.08-.04-.14Z" fill="#fff" />
    </>
  ),
}

/** Sea, land and harbors: never changes during a game. */
const Ground = memo(function Ground({
  map,
  harbors,
}: {
  map: BoardMap
  harbors: { edge: string; type: string | null }[]
}) {
  const land = [...map.hexes].filter(([, hex]) => !hex.sea)
  const layer = (shape: string, fill: string) => (
    <g fill={fill}>
      {land.map(([id, hex]) => (
        <path key={id} d={shape} transform={at(hex)} />
      ))}
    </g>
  )
  return (
    <>
      {layer(SHALLOW, SEA.shallow)}
      {layer(SHORE, SEA.shore)}
      {layer(LAND, '#f3dfb3')}
      <g fill="none" stroke="#d9bd87" strokeWidth=".025">
        {land.map(([id, hex]) => (
          <path key={id} d={CELL} transform={at(hex)} />
        ))}
      </g>
      <g stroke="#f3e6c8" strokeOpacity=".55" strokeWidth=".05" strokeLinecap="round">
        {[...map.edges]
          .filter(([, edge]) => edge.hexes.every((hex) => map.hexes.get(hex)?.sea))
          .map(([id, { ends }]) => {
            const [a, b] = ends.map((end) => map.vertices.get(end))
            return a && b && <line key={id} x1={a.x} y1={a.y} x2={b.x} y2={b.y} />
          })}
      </g>
      {harbors.map(({ edge: id, type }) => {
        const edge = map.edges.get(id)
        const sea = edge?.hexes.map((hex) => map.hexes.get(hex)).find((hex) => hex?.sea)
        const [a, b] = edge?.ends.map((end) => map.vertices.get(end)) ?? []
        if (!edge || !a || !b) return null
        const x = edge.x + ((sea?.x ?? edge.x) - edge.x) * 0.68
        const y = edge.y + ((sea?.y ?? edge.y) - edge.y) * 0.68
        const icon = type && HARBOR[type]
        return (
          <g key={id} data-harbor={type ?? 'hidden'}>
            <path
              d={`M${a.x},${a.y}L${x},${y}L${b.x},${b.y}`}
              stroke="#8a5a34"
              strokeWidth=".055"
              fill="none"
              strokeDasharray=".07 .045"
            />
            <circle cx={x} cy={y} r=".28" fill="#fffaf0" stroke="#8a5a34" strokeWidth=".035" />
            <text x={x} y={y + (icon ? -0.02 : 0.085)} fontSize=".23" fontWeight="700" fill="#5a3310">
              {type ? (icon ? '2:1' : '3:1') : '⚓'}
            </text>
            {icon && <g transform={`translate(${x} ${y + 0.12}) scale(.55)`}>{icon}</g>}
          </g>
        )
      })}
    </>
  )
})

const ORDER: PieceKind[] = ['road', 'ship', 'settlement', 'city', 'knight']
export function piecesOf(view: View): Piece[] {
  const { routes, buildings, knights } = view.board
  const all: Piece[] = [
    ...routes.map((route) => ({ kind: route.kind, at: route.edge, seat: route.owner })),
    ...buildings.map((b) => ({
      kind: b.kind,
      at: b.vertex,
      seat: b.owner,
      wall: b.wall,
      capital: b.metropolis,
      laidDown: b.laid_down,
    })),
    ...knights.map((k) => ({
      kind: 'knight' as const,
      at: k.vertex,
      seat: k.owner,
      level: k.level,
      active: k.active,
      canAct: k.owner === view.me.seat && k.can_act,
    })),
  ]
  return all.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind))
}

type Props = {
  map: BoardMap
  hexes: Hex[]
  harbors: { edge: string; type: string | null }[]
  style: Style
  pieces?: Piece[]
  robber?: string | null
  pirate?: string | null
  merchant?: { hex: string; owner: number } | null
  targets?: Target[]
  ghost?: Ghost | null
  /** A ring around the piece that was chosen. */
  chosen?: string | null
  /** Hexes that light up, and places where something new was built. */
  glow?: string[]
  fresh?: string[]
  /** Only the pieces of this player keep their full colour. */
  focus?: number | null
  /** Change it to show the whole map again. */
  recenter?: number
  /** Places that can be tapped although nothing was asked. They are visible only under the mouse. */
  spots?: string[]
  /** A box that belongs to a place. It stays there while the map moves. */
  box?: { at: string; content: ReactNode } | null
  onPick?: (id: string) => void
  onSpot?: (id: string) => void
  onHover?: (seat: number | null) => void
  onSelect?: (seat: number | null, at?: string) => void
}

export function FlatBoard(props: Props) {
  const { map, hexes, harbors, style, pieces = [], robber, pirate, merchant, targets = [], ghost, chosen } = props
  const { glow = [], fresh = [], focus = null, recenter = 0, spots = [], onPick, onSpot, onHover, onSelect } = props
  const { t } = useTranslation()
  const svg = useRef<SVGSVGElement>(null)
  const world = useRef<SVGGElement>(null)
  const popup = useRef<HTMLDivElement>(null)
  const camera = useRef({ x: 0, y: 0, zoom: 1 })
  const touches = useRef(new Map<number, { x: number; y: number }>())
  const moved = useRef(0)
  const { box } = map
  const popupAt = props.box?.at

  /** Put the box above its place, or below it if there is no space. It never leaves the free part of the map. */
  const layPopup = () => {
    const place = popupAt && placeOf(map, popupAt)
    const matrix = world.current?.getScreenCTM()
    if (!place || !matrix || !svg.current || !popup.current) return
    const frame = svg.current.getBoundingClientRect()
    const free = getComputedStyle(svg.current)
    const { offsetWidth: w, offsetHeight: h } = popup.current
    const point = new DOMPoint(place.x, place.y).matrixTransform(matrix)
    const [x, y] = [point.x - frame.left, point.y - frame.top]
    const gap = matrix.a * (map.hexes.has(popupAt ?? '') ? 0.95 : 0.5) + 6
    const within = (value: number, low: number, high: number) => Math.max(low, Math.min(value, high))
    const left = within(x - w / 2, parseFloat(free.paddingLeft), frame.width - w - parseFloat(free.paddingRight))
    const top = y - gap - h >= 8 ? y - gap - h : within(y + gap, 8, frame.height - h - 8)
    popup.current.style.transform = `translate(${left}px, ${top}px)`
  }

  const apply = () => {
    const c = camera.current
    c.zoom = Math.min(3, Math.max(0.6, c.zoom))
    const limit = { x: (box.w / 2) * c.zoom, y: (box.h / 2) * c.zoom }
    c.x = Math.min(limit.x, Math.max(-limit.x, c.x))
    c.y = Math.min(limit.y, Math.max(-limit.y, c.y))
    world.current?.setAttribute('transform', `translate(${c.x} ${c.y}) scale(${c.zoom})`)
    layPopup()
  }
  useLayoutEffect(() => {
    layPopup()
    window.addEventListener('resize', layPopup)
    return () => window.removeEventListener('resize', layPopup)
  })
  const toView = (x: number, y: number) =>
    new DOMPoint(x, y).matrixTransform(svg.current?.getScreenCTM()?.inverse() ?? new DOMMatrix())
  const zoomAt = (factor: number, x: number, y: number) => {
    const c = camera.current
    const point = toView(x, y)
    const zoom = Math.min(3, Math.max(0.6, c.zoom * factor))
    c.x = point.x - ((point.x - c.x) * zoom) / c.zoom
    c.y = point.y - ((point.y - c.y) * zoom) / c.zoom
    c.zoom = zoom
    apply()
  }
  useEffect(() => {
    camera.current = { x: 0, y: 0, zoom: 1 }
    world.current?.removeAttribute('transform')
  }, [recenter, map])
  useEffect(() => {
    // React listens to `wheel` in a way that cannot stop the page from zooming, so it is added here.
    const element = svg.current
    const wheel = (event: WheelEvent) => {
      event.preventDefault()
      zoomAt(Math.exp(-event.deltaY * 0.0015), event.clientX, event.clientY)
    }
    element?.addEventListener('wheel', wheel, { passive: false })
    return () => element?.removeEventListener('wheel', wheel)
  })

  const down = (event: PointerEvent) => {
    if (!touches.current.size) moved.current = 0
    touches.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
  }
  const move = (event: PointerEvent) => {
    const all = touches.current
    const old = all.get(event.pointerId)
    if (!old) return
    const before = [...all.values()]
    all.set(event.pointerId, { x: event.clientX, y: event.clientY })
    const after = [...all.values()]
    moved.current += Math.hypot(event.clientX - old.x, event.clientY - old.y)
    if (moved.current <= TAP_SLOP) return
    const middle = (list: { x: number; y: number }[]) => ({
      x: list.reduce((sum, point) => sum + point.x, 0) / list.length,
      y: list.reduce((sum, point) => sum + point.y, 0) / list.length,
    })
    const [from, to] = [middle(before), middle(after)]
    const [a, b] = [toView(from.x, from.y), toView(to.x, to.y)]
    camera.current.x += b.x - a.x
    camera.current.y += b.y - a.y
    const span = ([p, q]: { x: number; y: number }[]) => (p && q ? Math.hypot(p.x - q.x, p.y - q.y) : 1)
    if (after.length === 2) zoomAt(span(after) / Math.max(1, span(before)), to.x, to.y)
    else apply()
  }
  const up = (event: PointerEvent) => touches.current.delete(event.pointerId)
  const press = (action?: () => void) => ({
    role: 'button',
    tabIndex: 0,
    onClick: (event: MouseEvent) => {
      event.stopPropagation()
      if (moved.current <= TAP_SLOP) action?.()
    },
    onKeyDown: (event: KeyboardEvent) => {
      if (event.key !== 'Enter' && event.key !== ' ') return
      event.preventDefault()
      action?.()
    },
  })

  const byId = useMemo(() => new Map(hexes.map((hex) => [hex.id, hex])), [hexes])
  const label = (id: string) => {
    const names = (map.hexes.has(id) ? [id] : ((map.vertices.get(id) ?? map.edges.get(id))?.hexes ?? []))
      .map((name) => byId.get(name))
      .map((hex) => (hex?.terrain ? `${t(`names:terrain.${hex.terrain}`)} ${hex.number ?? ''}`.trim() : ''))
      .filter(Boolean)
    const kind = map.hexes.has(id) ? 'hex' : map.vertices.has(id) ? 'vertex' : 'edge'
    return `${t(`names:board.${kind}`)}: ${names.join(', ') || t('names:terrain.sea')}`
  }
  const ghostAt =
    ghost &&
    (map.edges.has(ghost.at) ? pose(map, ghost.kind === 'road' ? 'road' : 'ship', ghost.at) : placeOf(map, ghost.at))
  const figures = [
    { kind: 'bandit' as const, hex: ghost?.kind === 'robber' ? ghost.at : robber, up: 0.42 },
    { kind: 'corsair' as const, hex: ghost?.kind === 'pirate' ? ghost.at : pirate, up: 0 },
  ]

  return (
    <>
      <svg
        ref={svg}
        className="flat"
        viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`}
        style={{ background: SEA.deep }}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onPointerLeave={up}
        onClick={(event) => {
          if (targets.length || ghost || moved.current > TAP_SLOP) return
          const piece = (event.target as Element).closest('[data-seat]')
          const seat = piece?.getAttribute('data-seat')
          onSelect?.(seat ? Number(seat) : null, piece?.getAttribute('data-id') ?? undefined)
        }}
      >
        <title>{t('board.label')}</title>
        <g ref={world}>
          <Ground map={map} harbors={harbors} />
          {hexes.map((hex) => {
            const place = map.hexes.get(hex.id)
            if (!place || place.sea) return null
            const blocked = figures[0]?.hex === hex.id
            return <Tile key={hex.id} hex={hex} x={place.x} y={place.y} style={style} blocked={blocked} />
          })}
          {pieces.map((piece) => (
            <PieceShape
              key={`${piece.kind}:${piece.at}`}
              map={map}
              piece={piece}
              dim={focus !== null && focus !== piece.seat}
              onHover={onHover}
            />
          ))}
          {glow.map((id) => {
            const place = map.hexes.get(id)
            return place && <path key={id} className="flat-glow" d={TILE} transform={at(place)} />
          })}
          {fresh.map((id) => {
            const place = placeOf(map, id)
            return (
              place && (
                <g key={id} transform={at(place)}>
                  <circle className="flat-fresh" r=".5" />
                </g>
              )
            )
          })}
          {figures.map(({ kind, hex, up: raised }) => {
            const place = hex && map.hexes.get(hex)
            return (
              place && (
                <g
                  key={kind}
                  className="flat-figure"
                  data-figure={kind}
                  style={{ transform: `translate(${place.x}px, ${place.y - raised}px)` }}
                >
                  {FIGURE[kind]}
                </g>
              )
            )
          })}
          {merchant && (
            <g
              className="flat-figure"
              data-figure="merchant"
              transform={at(map.hexes.get(merchant.hex) ?? { x: 0, y: 0 })}
            >
              <path
                d="M.4-.12V-.5M.4-.5.72-.4.4-.28ZM.28-.02h.24l.05.16H.23Z"
                fill={`var(--seat-${merchant.owner})`}
                stroke="#17121b"
                strokeWidth=".035"
                strokeLinejoin="round"
              />
            </g>
          )}
          {chosen && !ghost && (
            <circle className="flat-chosen" r=".34" transform={at(placeOf(map, chosen) ?? { x: 0, y: 0 })} />
          )}
          {spots.map((id) => {
            const path = map.edges.has(id)
            const place = path ? pose(map, 'road', id) : placeOf(map, id)
            if (!place) return null
            return (
              <g
                key={id}
                className="flat-spot"
                data-spot={id}
                transform={at(place) + (path ? ` rotate(${pose(map, 'road', id).angle})` : '')}
                aria-label={label(id)}
                {...press(() => onSpot?.(id))}
                tabIndex={-1} // the drawer offers the same to the keyboard
              >
                {path ? (
                  <rect className="hit" x="-.3" y="-.17" width=".6" height=".34" rx=".1" />
                ) : (
                  <circle className="hit" r=".24" />
                )}
                {path ? (
                  <rect className="hint" x="-.27" y="-.075" width=".54" height=".15" rx=".05" />
                ) : (
                  <circle className={pieces.some((piece) => piece.at === id) ? 'hint around' : 'hint'} r=".19" />
                )}
              </g>
            )
          })}
          {!ghost &&
            targets.map(({ id, look, seats = [], faint }) => {
              const place = look === 'path' ? pose(map, 'road', id) : placeOf(map, id)
              if (!place) return null
              const turned = look === 'path' ? ` rotate(${pose(map, 'road', id).angle})` : ''
              return (
                <g
                  key={id}
                  className={`flat-target ${look}${faint ? ' faint' : ''}`}
                  data-target={id}
                  transform={at(place) + turned}
                  aria-label={label(id)}
                  {...press(() => onPick?.(id))}
                >
                  {look === 'hex' ? <path d={TILE} /> : <circle className="hit" r=".34" />}
                  {look === 'path' && <rect x="-.27" y="-.075" width=".54" height=".15" rx=".05" />}
                  {look === 'spot' && <circle className="ring" r=".19" />}
                  {look === 'push' && <circle className="ring" r=".36" />}
                  {seats.map((seat, i) => (
                    <circle
                      key={seat}
                      className="seat"
                      cx={(i - (seats.length - 1) / 2) * 0.33}
                      cy="-.42"
                      r=".14"
                      style={{ fill: `var(--seat-${seat})` }}
                    />
                  ))}
                </g>
              )
            })}
          {ghost && ORDER.includes(ghost.kind as PieceKind) && (
            <PieceShape map={map} piece={{ ...ghost, kind: ghost.kind as PieceKind, active: true }} ghost />
          )}
          {ghost?.kind === 'mark' && ghostAt && <circle className="flat-chosen" r=".42" transform={at(ghostAt)} />}
        </g>
      </svg>
      {props.box && (
        <div ref={popup} className="at-place" role="presentation" onClick={(event) => event.stopPropagation()}>
          {props.box.content}
        </div>
      )}
    </>
  )
}
