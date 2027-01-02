// The pieces of the flat board, drawn in code. One unit is the side of a hex. "Drawn" has flat shapes; every other
// style draws its models into pictures.
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { Style } from '../art/pictures'
import type { BoardMap } from './geometry'
import type { ModelStyle } from './models/looks'
import { compose, type Wanted } from './models/piece'
import { shield, type Shield } from './models/shield'
import { sprite, type Box, type Sprite } from './models/sprite'

export type PieceKind = 'road' | 'ship' | 'settlement' | 'city' | 'knight'
export type Piece = {
  /** Wardens keep it when they move. */
  id?: string
  kind: PieceKind
  at: string
  seat: number
  level?: number
  active?: boolean
  canAct?: boolean
  wall?: boolean
  capital?: 'science' | 'trade' | 'politics' | null
  laidDown?: boolean
}

// Small enough that Tiles, borders and harbors stay visible on a full board. Tap areas do not shrink with them.
const SCALE: Record<Exclude<PieceKind, 'road'>, number> = { ship: 0.84, settlement: 1, city: 0.94, knight: 0.9 }
// The parts with `light` or `shade` lie over the colour of the player and give the piece its form.
const SHAPE: Record<PieceKind, ReactNode> = {
  road: null, // see Road
  ship: (
    <>
      <path d="M-.3.05H.3Q.27.2.15.2H-.17Q-.28.2-.3.05Z" />
      <path d="M-.01.02V-.38Q.25-.24.24.02Z" />
      <path d="M-.06.02V-.3Q-.24-.17-.23.02Z" />
      <path d="M-.28.115H.27Q.22.2.15.2H-.17Q-.25.2-.28.115Z" className="shade" />
    </>
  ),
  settlement: (
    <>
      <path d="M-.17.2V-.03H.17V.2Z" />
      <path d="M-.17.2V-.03H.17V.03H-.17M-.04.2V.09H.05V.2Z" className="shade" />
      <path d="M-.235-.015 0-.24.235-.015Z" />
      <path d="M-.15-.06 0-.2" className="light" />
    </>
  ),
  city: (
    <>
      <path d="M-.3.23V-.25h.065v.05h.055v-.05h.055v.05h.055v-.05H-.005V-.04H.27V.23Z" />
      <path d="M-.02-.03.13-.19.31-.03Z" />
      <path d="M-.005-.04V.23M-.005-.04H.27V.02H-.005M.09.23V.1h.09V.23ZM-.185.0h.06V.09h-.06Z" className="shade" />
      <path d="M-.265-.13V.18" className="light" />
    </>
  ),
  knight: null, // see Warden
}
/**
 * How long a road is, in units of the map. It ends as far before its Crossings as the pieces there reach, so that a line
 * of roads looks connected whatever the sizes are.
 */
export const roadLength = (size: number) => 1 - 0.37 * size

const Road = ({ size }: { size: number }) => {
  const [half, width] = [roadLength(size) / 2, 0.153 * size]
  return (
    <g strokeWidth={0.029 * size}>
      <rect x={-half} y={-width / 2} width={2 * half} height={width} rx={0.032 * size} />
      <path d={`M${-half + 0.036 * size} ${-0.26 * width}H${half - 0.036 * size}`} className="light" />
    </g>
  )
}
const CROWN = { science: '#6fa3d6', trade: '#e9c14c', politics: '#d0647c' }

const SHIELD = 'M-.21-.21Q0-.29.21-.21V.02Q.2.19 0 .29-.2.19-.21.02Z'
/** One chevron for each level. Active: filled with the player's colour. Resting: only a ring in that colour. */
const Warden = ({ level = 1, active }: { level?: number; active?: boolean }) => (
  <>
    <path d={SHIELD} />
    {!active && <path d={SHIELD} transform="translate(0 -.005) scale(.68)" fill="#e9dcbc" stroke="none" />}
    <g
      stroke={active ? 'var(--mark)' : '#2b1f18'}
      strokeWidth={active ? 0.05 : 0.04}
      fill="none"
      strokeLinecap="round"
      transform={active ? 'translate(0 -.03)' : 'translate(0 -.03) scale(.66)'}
    >
      {Array.from({ length: level }, (_, i) => (
        <path key={i} d="M-.1.05 0-.05.1.05" transform={`translate(0 ${(i - (level - 1) / 2) * 0.1})`} />
      ))}
    </g>
  </>
)

/** Where a piece stands. Roads lie along their Path, ships stay upright a little out at sea. */
export function pose(map: BoardMap, kind: PieceKind, id: string) {
  const edge = map.edges.get(id)
  if (!edge) {
    const { x, y } = map.vertices.get(id) ?? { x: 0, y: 0 }
    return { x, y, angle: 0 }
  }
  if (kind === 'road') return { x: edge.x, y: edge.y, angle: edge.angle }
  const beside = edge.hexes.map((hex) => map.hexes.get(hex))
  const sea = beside.some((hex) => hex && !hex.sea) ? beside.find((hex) => hex?.sea) : undefined
  return { x: edge.x + ((sea?.x ?? edge.x) - edge.x) * 0.2, y: edge.y + ((sea?.y ?? edge.y) - edge.y) * 0.2, angle: 0 }
}

type Props = {
  map: BoardMap
  piece: Piece
  style: Style
  /** How large it is drawn, in units of the map. */
  size: number
  ghost?: boolean
  dim?: boolean
  onHover?: (seat: number | null) => void
}
export function PieceShape(props: Props) {
  const { style } = props
  return style === 'Drawn' ? <DrawnShape {...props} /> : <ModelShape {...props} style={style} />
}

/** What every piece carries, however it looks: where a tap and the test robot find it, and whose it is. */
const standing = ({ piece, ghost, dim, onHover }: Props) => ({
  'data-id': ghost ? undefined : piece.at,
  'data-seat': piece.seat,
  'data-piece': piece.kind,
  className: `flat-piece${piece.kind === 'knight' ? ' glide' : ''}${dim ? ' dim' : ''}`,
  opacity: ghost ? 0.65 : 1,
  onPointerEnter: (event: React.PointerEvent) => event.pointerType === 'mouse' && onHover?.(piece.seat),
  onPointerLeave: (event: React.PointerEvent) => event.pointerType === 'mouse' && onHover?.(null),
})

function DrawnShape(props: Props) {
  const { map, piece, size } = props
  const { x, y, angle } = pose(map, piece.kind, piece.at)
  const color = `var(--seat-${piece.seat})`
  return (
    <g
      {...standing(props)}
      style={{ transform: `translate(${x}px, ${y}px) rotate(${angle}deg)` }}
      fill={color}
      stroke={`var(--edge-${piece.seat})`}
      strokeWidth=".032"
      strokeLinejoin="round"
    >
      <circle r=".22" fill="transparent" stroke="none" />
      {piece.kind !== 'road' && (
        <ellipse cy={0.22 * size} rx={0.3 * size} ry={0.09 * size} fill="#0b0a08" opacity=".32" stroke="none" />
      )}
      <g
        // A road is drawn in its size: its length follows the Path, its width the size of the pieces.
        transform={piece.kind === 'road' ? undefined : `scale(${size * SCALE[piece.kind]})`}
        style={
          { '--mark': `var(--mark-${piece.seat})`, '--shade': `var(--shade-${piece.seat})` } as React.CSSProperties
        }
      >
        {piece.wall && (
          <path
            d="M-.4.3V-.02h.09v.06h.1v-.06h.09v.06h.24v-.06h.09v.06h.1v-.06H.4V.3Z"
            fill="#9a978f"
            stroke="#25231f"
            strokeWidth=".03"
          />
        )}
        {piece.kind === 'road' ? (
          <Road size={size} />
        ) : piece.kind === 'knight' ? (
          <Warden level={piece.level} active={piece.active} />
        ) : (
          SHAPE[piece.kind]
        )}
        {piece.laidDown && <path d="M-.26.27H.26" stroke="#2b1f18" strokeWidth=".06" strokeDasharray=".09 .06" />}
        {piece.capital && (
          <path
            // A larger City would lift its crown into the Number marker above it, so the crown sits lower.
            transform={`translate(0 ${0.68 * (1 - 1 / Math.max(1, size))})`}
            d="M-.2-.36-.24-.62-.1-.5 0-.68.1-.5.24-.62.2-.36Z"
            fill={CROWN[piece.capital]}
            stroke="#38271a"
            strokeWidth=".035"
          />
        )}
        {piece.canAct && <circle cx=".18" cy="-.18" r=".075" fill="#1c9a57" stroke="#fffaf0" />}
      </g>
    </g>
  )
}

// ---- The styles with models ----
const LARGE: Record<PieceKind, number> = { road: 1, ship: 1, settlement: 1.14, city: 1.05, knight: 1.08 }

// A picture takes a moment to draw, and most pieces of a map look alike: each one is drawn once.
const sprites = new Map<string, Sprite>()
function spriteOf(style: ModelStyle, wanted: Wanted, team: string, edge: string): Sprite {
  const key = JSON.stringify([style, wanted, team, edge])
  const known = sprites.get(key) ?? sprite(style, compose(style, wanted), { team, edge })
  sprites.set(key, known)
  return known
}
const shields = new Map<string, string>()
function shieldOf(style: ModelStyle, sign: Shield): string {
  const key = JSON.stringify([style, sign])
  const known = shields.get(key) ?? shield(style, sign).toDataURL()
  shields.set(key, known)
  return known
}

type Colors = { team: string; edge: string; mark: string }
/** The colours of a player as the page holds them. A picture needs their values, not the names of the variables. */
function useColors(seat: number) {
  const element = useRef<SVGGElement>(null)
  const [colors, setColors] = useState<Colors | null>(null)
  useLayoutEffect(() => {
    if (!element.current) return
    const css = getComputedStyle(element.current)
    const read = (name: string, otherwise: string) => css.getPropertyValue(`--${name}-${seat}`).trim() || otherwise
    setColors({ team: read('seat', '#888888'), edge: read('edge', '#201b26'), mark: read('mark', '#201b26') })
  }, [seat])
  return [element, colors] as const
}

const scaled = ({ x, y, width, height }: Box, by: number): Box => ({
  x: x * by,
  y: y * by,
  width: width * by,
  height: height * by,
})
const around = (a: Box, b: Box): Box => {
  const [x, y] = [Math.min(a.x, b.x), Math.min(a.y, b.y)]
  return {
    x,
    y,
    width: Math.max(a.x + a.width, b.x + b.width) - x,
    height: Math.max(a.y + a.height, b.y + b.height) - y,
  }
}
/** The sign of a Warden: on the ground while they rest, in front of them while they are active. */
function signPlace(active: boolean, size: number): Box {
  const wide = (active ? 0.4 : 0.42) * size
  const [x, y] = active ? [0.075 * size, 0.08 * size] : [0, -0.05 * size]
  return { x: x - wide / 2, y: y - wide / 2, width: wide, height: wide }
}

function ModelShape(props: Props & { style: ModelStyle }) {
  const { map, piece, size, style } = props
  const { x, y, angle } = pose(map, piece.kind, piece.at)
  const [element, colors] = useColors(piece.seat)
  const road = piece.kind === 'road'
  const active = Boolean(piece.active)
  const large = size * LARGE[piece.kind]

  const wanted: Wanted = {
    kind: piece.kind,
    active,
    wall: piece.wall,
    capital: piece.capital,
    // A road is drawn in its size: its length follows the Path, its width the size of the pieces.
    ...(road ? { length: roadLength(size) / size, angle: (-angle * Math.PI) / 180 } : {}),
    ...(piece.capital ? { size: Math.round(size * 100) / 100 } : {}),
  }
  const drawn = colors && spriteOf(style, wanted, colors.team, colors.edge)
  const sign =
    colors && piece.kind === 'knight'
      ? shieldOf(style, {
          color: colors.team,
          mark: colors.mark,
          edge: colors.edge,
          level: piece.level ?? 1,
          active,
        })
      : null
  const picture = drawn && scaled(drawn.image, large)
  const signed = signPlace(active, size)
  let body = drawn ? scaled(drawn.body, large) : { x: -0.22, y: -0.22, width: 0.44, height: 0.44 }
  if (sign) body = around(body, signed)
  // The pictures take no taps: they are larger than what can be seen of a piece, and would cover its neighbours.
  const half = roadLength(size) / 2

  return (
    <g ref={element} {...standing(props)} style={{ transform: `translate(${x}px, ${y}px)` }}>
      {road ? (
        <rect
          x={-half}
          y={-0.11 * size}
          width={2 * half}
          height={0.22 * size}
          transform={`rotate(${angle})`}
          fill="transparent"
        />
      ) : (
        <ellipse
          cx={body.x + body.width / 2}
          cy={body.y + body.height / 2}
          rx={body.width / 2}
          ry={body.height / 2}
          fill="transparent"
        />
      )}
      <g>
        {drawn && picture && (
          <image
            href={drawn.href}
            {...picture}
            pointerEvents="none"
            // "Blocks" shows its squares.
            style={style === 'Blocks' ? { imageRendering: 'pixelated' } : undefined}
          />
        )}
        {sign && <image href={sign} {...signed} pointerEvents="none" />}
        {piece.laidDown && (
          <path
            d={`M${-0.26 * large} ${body.y + body.height + 0.03 * size}H${0.26 * large}`}
            stroke="#2b1f18"
            strokeWidth={0.06 * size}
            strokeDasharray=".09 .06"
          />
        )}
        {piece.canAct && (
          <circle
            cx={0.2 * size}
            cy={-0.24 * size}
            r={0.075 * size}
            fill="#1c9a57"
            stroke="#fffaf0"
            strokeWidth=".03"
          />
        )}
      </g>
    </g>
  )
}
