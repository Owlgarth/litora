// The flat board. It draws what it gets and reports taps by ID. It knows no rules, no modes and no commands.
import { memo, useEffect, useRef, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { View } from '../api/types'
import { FIGURE } from '../art/icons'
import { pictureUrl, type Style } from '../art/pictures'
import { placeOf, type BoardMap, type Point } from './geometry'
import { useGestures } from './gestures'
import { hexPath, Marks, TILE, usePlaceBox, type BoardProps, type Hex } from './marks'
import { PieceShape, type Piece, type PieceKind } from './pieces'

const SEA = { deep: '#2a6673', shallow: '#3f8c94', shore: '#84bfb4' }
const BORDER = '#3f2817'
const LAND = hexPath(1.09)
const CELL = hexPath(1)
const SHORE = hexPath(1.3)
const SHALLOW = hexPath(1.55)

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
    ...routes.map((route) => ({
      kind: route.kind,
      at: route.edge,
      seat: route.owner,
      canAct: route.owner === view.me.seat && Boolean(view.legal.move_ship?.[route.edge]),
    })),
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
      id: k.id,
      at: k.vertex,
      seat: k.owner,
      level: k.level,
      active: k.active,
      canAct: k.owner === view.me.seat && k.can_act,
    })),
  ]
  return all.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind))
}

const lay = ({ x, y }: Point, angle: number) => `translate(${x} ${y})${angle ? ` rotate(${angle})` : ''}`

export function FlatBoard(props: BoardProps) {
  const { map, hexes, harbors, style, pieces = [], robber, pirate, merchant, targets = [], ghost, chosen } = props
  const { glow = [], fresh, focus = null, recenter = 0, spots, onPick, onSpot, onHover, onSelect } = props
  const { t } = useTranslation()
  const svg = useRef<SVGSVGElement>(null)
  const world = useRef<SVGGElement>(null)
  const camera = useRef({ x: 0, y: 0, zoom: 1 })
  const { box } = map

  const where = (at: string) => {
    const place = placeOf(map, at)
    const matrix = world.current?.getScreenCTM()
    if (!place || !matrix || !svg.current) return null
    const frame = svg.current.getBoundingClientRect()
    const point = new DOMPoint(place.x, place.y).matrixTransform(matrix)
    return { x: point.x - frame.left, y: point.y - frame.top, gap: matrix.a * (map.hexes.has(at) ? 0.95 : 0.5) + 6 }
  }
  const room = () => {
    if (!svg.current) return null
    const { width, height } = svg.current.getBoundingClientRect()
    const { paddingLeft, paddingRight } = getComputedStyle(svg.current)
    return { width, height, left: parseFloat(paddingLeft), right: parseFloat(paddingRight) }
  }
  const { layBox, content } = usePlaceBox(props.box, where, room)

  const apply = () => {
    const c = camera.current
    c.zoom = Math.min(3, Math.max(0.6, c.zoom))
    const limit = { x: (box.w / 2) * c.zoom, y: (box.h / 2) * c.zoom }
    c.x = Math.min(limit.x, Math.max(-limit.x, c.x))
    c.y = Math.min(limit.y, Math.max(-limit.y, c.y))
    world.current?.setAttribute('transform', `translate(${c.x} ${c.y}) scale(${c.zoom})`)
    layBox()
  }
  const toView = ({ x, y }: Point) =>
    new DOMPoint(x, y).matrixTransform(svg.current?.getScreenCTM()?.inverse() ?? new DOMMatrix())
  const { handlers, wasTap } = useGestures(svg, {
    pan: (from, to) => {
      const [a, b] = [toView(from), toView(to)]
      camera.current.x += b.x - a.x
      camera.current.y += b.y - a.y
      apply()
    },
    zoom: (factor, pixel) => {
      const c = camera.current
      const point = toView(pixel)
      const zoom = Math.min(3, Math.max(0.6, c.zoom * factor))
      c.x = point.x - ((point.x - c.x) * zoom) / c.zoom
      c.y = point.y - ((point.y - c.y) * zoom) / c.zoom
      c.zoom = zoom
      apply()
    },
  })
  useEffect(() => {
    camera.current = { x: 0, y: 0, zoom: 1 }
    world.current?.removeAttribute('transform')
  }, [recenter, map])

  const figures = [
    { kind: 'bandit' as const, hex: ghost?.kind === 'robber' ? ghost.at : robber, up: 0.42 },
    { kind: 'corsair' as const, hex: ghost?.kind === 'pirate' ? ghost.at : pirate, up: 0 },
  ]

  return (
    <>
      <svg
        ref={svg}
        className="flat"
        data-board="flat"
        viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`}
        style={{ background: SEA.deep }}
        {...handlers}
        onClick={(event) => {
          if (targets.length || ghost || !wasTap()) return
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
              key={piece.id ?? `${piece.kind}:${piece.at}`}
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
          {ghost && ORDER.includes(ghost.kind as PieceKind) && (
            <PieceShape map={map} piece={{ ...ghost, kind: ghost.kind as PieceKind, active: true }} ghost />
          )}
          <Marks {...{ map, hexes, pieces, targets, ghost, chosen, fresh, spots, onPick, onSpot, lay, wasTap }} />
        </g>
      </svg>
      {content}
    </>
  )
}
