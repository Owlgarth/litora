// The flat board. It draws what it gets and reports taps by ID. It knows no rules, no modes and no commands.
import { memo, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import type { View } from '../api/types'
import type { GlyphName } from '../art/glyphs'
import { CARD_COLOR, FIGURE, GlyphAt, type Card } from '../art/icons'
import { LOOKS, usePictureUrl, type Style } from '../art/pictures'
import { placeOf, type BoardMap, type Point } from './geometry'
import { useGestures } from './gestures'
import { harborPlace, type Harbor } from './harbors'
import { hexPath, Marks, TILE, usePlaceBox, type BoardProps, type Hex } from './marks'
import { PieceShape, type Piece, type PieceKind } from './pieces'
import { PITCH } from './pitch'
import { banditScale, harborShift, scaleOf, TILE_ZOOM } from './sizes'
import { toShowFlat, useView, type Lens } from './view'

const TOKEN = { face: '#f6edd8', ring: '#241b12', plain: '#2b2520', hot: '#b3261e' }
const LAND = hexPath(1.09)
const CELL = hexPath(1)
const SHORE = hexPath(1.3)
const SHALLOW = hexPath(1.55)

export const HARBOR_OUT = 0.68 // how far out at sea the marker of a harbor lies
const pips = (number: number) => 6 - Math.abs(7 - number)
const at = (point: { x: number; y: number }) => `translate(${point.x} ${point.y})`

export const Tile = memo(function Tile({
  hex,
  x,
  y,
  style,
  blocked,
  sign,
  land,
}: {
  hex: Hex
  x: number
  y: number
  style: Style
  blocked: boolean
  /** How large the Number marker is drawn. */
  sign: number
  /** The part of its size that the landscape keeps, see `LAND_SIZE`. */
  land: number
}) {
  const { number } = hex
  const look = LOOKS[style]
  const token = look.token ?? TOKEN
  const color = number === 6 || number === 8 ? token.hot : token.plain
  const picture = usePictureUrl(style, (hex.terrain as 'hills' | null) ?? 'uncharted')
  return (
    <g transform={`translate(${x} ${y})`} data-id={hex.id} data-terrain={hex.terrain ?? 'uncharted'}>
      <g transform={`scale(${land})`}>
        <image href={picture} x="-1" y="-1" width="2" height="2" />
        <path d={TILE} fill="none" stroke={look.border} strokeWidth=".04" />
      </g>
      {!hex.terrain && (
        <text y=".2" fontSize=".62" fill="#f3eadb">
          ?
        </text>
      )}
      {blocked && <path d={TILE} fill="#1d1522" opacity=".5" transform={`scale(${land})`} />}
      {number && (
        <g transform={`translate(0 .19) scale(${0.86 * sign})`} opacity={blocked ? 0.6 : 1}>
          <circle cy=".025" r=".345" fill="#0003" />
          <circle
            r=".33"
            fill={token.face}
            stroke={token.ring}
            strokeOpacity={look.token ? 1 : 0.5}
            strokeWidth={look.token ? 0.03 : 0.018}
          />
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

/** The mown stripes and the chalk lines of a football pitch, on the sea around the islands. */
function Pitch({ box }: { box: BoardMap['box'] }) {
  const { x, y, w, h } = box
  const first = x - PITCH.stripe * 2 * Math.ceil(w / PITCH.stripe)
  const [left, right, top, bottom] = [x + PITCH.inset, x + w - PITCH.inset, y + PITCH.inset, y + h - PITCH.inset]
  const reach = Math.cos(PITCH.bow) * PITCH.arc
  const rise = Math.sin(PITCH.bow) * PITCH.arc
  return (
    <>
      <g fill="#ffffff12">
        {Array.from({ length: Math.ceil((w * 3) / PITCH.stripe) }, (_, i) => (
          <rect key={i} x={first + i * PITCH.stripe * 2} y={y - h} width={PITCH.stripe} height={h * 3} />
        ))}
      </g>
      <g fill="none" stroke="#fff" strokeOpacity=".7" strokeWidth=".05">
        <rect x={left} y={top} width={right - left} height={bottom - top} />
        <rect x={left} y={-PITCH.wide} width={PITCH.deep} height={PITCH.wide * 2} />
        <rect x={right - PITCH.deep} y={-PITCH.wide} width={PITCH.deep} height={PITCH.wide * 2} />
        <path d={`M${left + reach},${-rise}A${PITCH.arc},${PITCH.arc} 0 0 1 ${left + reach},${rise}`} />
        <path d={`M${right - reach},${-rise}A${PITCH.arc},${PITCH.arc} 0 0 0 ${right - reach},${rise}`} />
      </g>
    </>
  )
}

/** Sea, land and harbors: never changes during a game. */
type GroundProps = { map: BoardMap; harbors: Harbor[]; style: Style; sign: number; out: number }
export const Ground = memo(function Ground({ map, harbors, style, sign, out }: GroundProps) {
  const look = LOOKS[style]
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
      {layer(SHALLOW, look.shallow)}
      {layer(SHORE, look.shore)}
      {layer(LAND, look.sand)}
      <g fill="none" stroke={look.line} strokeOpacity=".6" strokeWidth=".02">
        {land.map(([id, hex]) => (
          <path key={id} d={CELL} transform={at(hex)} />
        ))}
      </g>
      <g stroke={look.lane} strokeOpacity=".22" strokeWidth=".03" strokeLinecap="round">
        {[...map.edges]
          .filter(([, edge]) => edge.hexes.every((hex) => map.hexes.get(hex)?.sea))
          .map(([id, { ends }]) => {
            const [a, b] = ends.map((end) => map.vertices.get(end))
            return a && b && <line key={id} x1={a.x} y1={a.y} x2={b.x} y2={b.y} />
          })}
      </g>
      {harbors.map(({ edge: id, type }) => {
        const [a, b] = map.edges.get(id)?.ends.map((end) => map.vertices.get(end)) ?? []
        const place = harborPlace(map, id, out)
        if (!place || !a || !b) return null
        const { x, y } = place
        const color = CARD_COLOR[type as Card] // undefined: a harbor for all cards
        return (
          <g key={id} data-harbor={type ?? 'hidden'}>
            <path
              d={`M${a.x},${a.y}L${x},${y}L${b.x},${b.y}`}
              stroke="#d9b264"
              strokeOpacity=".75"
              strokeWidth=".04"
              fill="none"
              strokeDasharray=".07 .045"
            />
            <g transform={`translate(${x} ${y}) scale(${sign}) translate(${-x} ${-y})`}>
              <circle cx={x} cy={y} r=".3" fill="#14222a" stroke="#d9b264" strokeWidth=".03" />
              <text x={x} y={y + (color ? -0.05 : 0.08)} fontSize=".22" fontWeight="700" fill="#f3e6c8">
                {type && (color ? '2:1' : '3:1')}
              </text>
              {color && <circle cx={x} cy={y + 0.11} r=".135" fill={color} />}
              <g fill="#f3e6c8">
                {color && <GlyphAt name={type as GlyphName} x={x} y={y + 0.11} size={0.19} />}
                {!type && <GlyphAt name="harbor" x={x} y={y} size={0.34} />}
              </g>
            </g>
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
  const { glow = [], fresh, focus = null, recenter = 0, place = null, spots, onPick, onSpot, onHover } = props
  const { sizes, onSelect } = props
  const scale = scaleOf(sizes)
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
  /** The part of the map that no panel covers, in units of the whole map. */
  const free = () => {
    const element = svg.current
    if (!element) return { w: box.w, h: box.h }
    const { width, height } = element.getBoundingClientRect()
    const style = getComputedStyle(element)
    const w = width - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
    const h = height - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom)
    const unit = Math.max(0.001, Math.min(w / box.w, h / box.h)) // pixels for one unit of the whole map
    return { w: w / unit, h: h / unit }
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
  const now = () => {
    const { x, y, zoom } = camera.current
    return { x: -x / zoom, y: -y / zoom, zoom }
  }
  const lens: Lens = {
    now,
    whole: () => ({ x: 0, y: 0, zoom: 1 }),
    show: ({ x, y, zoom }) => {
      camera.current = { x: -x * zoom, y: -y * zoom, zoom }
      apply()
    },
    toShow: (places) => {
      const points = places.flatMap(({ at, around }) => {
        const point = placeOf(map, at)
        return point ? [{ x: point.x, y: point.y, around }] : []
      })
      return toShowFlat(now(), points, free())
    },
  }
  const wanted = targets.map(({ id, look }) => ({ at: id, around: look === 'hex' ? 0.9 : 0.45 }))
  const zoomed = TILE_ZOOM[sizes?.tile ?? 'M']
  const taken = useView(lens, { map, hexes, zoom: zoomed, recenter, wanted, place, ready: true })
  const toView = ({ x, y }: Point) =>
    new DOMPoint(x, y).matrixTransform(svg.current?.getScreenCTM()?.inverse() ?? new DOMMatrix())
  const { handlers, wasTap } = useGestures(svg, {
    pan: (from, to) => {
      taken()
      const [a, b] = [toView(from), toView(to)]
      camera.current.x += b.x - a.x
      camera.current.y += b.y - a.y
      apply()
    },
    zoom: (factor, pixel) => {
      taken()
      const c = camera.current
      const point = toView(pixel)
      const zoom = Math.min(3, Math.max(0.6, c.zoom * factor))
      c.x = point.x - ((point.x - c.x) * zoom) / c.zoom
      c.y = point.y - ((point.y - c.y) * zoom) / c.zoom
      c.zoom = zoom
      apply()
    },
  })
  const figures = [
    { kind: 'bandit' as const, hex: ghost?.kind === 'robber' ? ghost.at : robber, up: 0.42, size: banditScale(scale) },
    { kind: 'corsair' as const, hex: ghost?.kind === 'pirate' ? ghost.at : pirate, up: 0, size: scale.piece },
  ]
  const harborOut = HARBOR_OUT + harborShift(scale)
  const { far, middle, deep, pitch } = LOOKS[style]

  return (
    <>
      <svg
        ref={svg}
        className="flat"
        data-board="flat"
        viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`}
        style={{ background: `radial-gradient(circle at 50% 42%, ${middle}, ${deep} 45%, ${far})` }}
        {...handlers}
        onClick={(event) => {
          if (targets.length || ghost || !wasTap()) return
          // A piece, or the Tile below it.
          const found = (event.target as Element).closest('[data-id]')
          const seat = found?.getAttribute('data-seat')
          onSelect?.(seat ? Number(seat) : null, found?.getAttribute('data-id') ?? undefined)
        }}
      >
        <title>{t('board.label')}</title>
        <g ref={world}>
          {pitch && <Pitch box={box} />}
          <Ground map={map} harbors={harbors} style={style} sign={scale.sign} out={harborOut} />
          {hexes.map((hex) => {
            const place = map.hexes.get(hex.id)
            if (!place || place.sea) return null
            const blocked = figures[0]?.hex === hex.id
            return (
              <Tile
                key={hex.id}
                {...{ hex, style, blocked }}
                x={place.x}
                y={place.y}
                sign={scale.sign}
                land={scale.land}
              />
            )
          })}
          {pieces.map((piece) => (
            <PieceShape
              key={piece.id ?? `${piece.kind}:${piece.at}`}
              map={map}
              piece={piece}
              style={style}
              size={scale.piece}
              dim={focus !== null && focus !== piece.seat}
              onHover={onHover}
            />
          ))}
          {glow.map((id) => {
            const place = map.hexes.get(id)
            const land = place && `${at(place)} scale(${scale.land})`
            return place && <path key={id} className="flat-glow" d={TILE} transform={land} />
          })}
          {figures.map(({ kind, hex, up: raised, size }) => {
            const place = hex && map.hexes.get(hex)
            return (
              place && (
                <g
                  key={kind}
                  className="flat-figure"
                  data-figure={kind}
                  style={{ transform: `translate(${place.x}px, ${place.y - raised}px)` }}
                >
                  <g transform={`scale(${size})`}>{FIGURE[kind]}</g>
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
                // Drawn smaller or larger around its own middle, so that it stays at its place beside the number.
                transform={`translate(.4 -.18) scale(${scale.piece}) translate(-.4 .18)`}
                d="M.4-.12V-.5M.4-.5.72-.4.4-.28ZM.28-.02h.24l.05.16H.23Z"
                fill={`var(--seat-${merchant.owner})`}
                stroke={`var(--edge-${merchant.owner})`}
                strokeWidth=".035"
                strokeLinejoin="round"
              />
            </g>
          )}
          {ghost && ORDER.includes(ghost.kind as PieceKind) && (
            <PieceShape
              map={map}
              piece={{ ...ghost, kind: ghost.kind as PieceKind, active: true }}
              style={style}
              size={scale.piece}
              ghost
            />
          )}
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
              wasTap,
            }}
            harborOut={harborOut}
          />
        </g>
      </svg>
      {content}
    </>
  )
}
