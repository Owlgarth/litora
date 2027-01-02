// Small pieces of a map for the rules, drawn with the Tiles and the pieces of the real one.
import type { CSSProperties, ReactNode } from 'react'
import { Ground, HARBOR_OUT, Tile } from '../board/FlatBoard'
import { boardMap, type BoardMap } from '../board/geometry'
import type { Harbor } from '../board/harbors'
import { PieceShape, type Piece } from '../board/pieces'
import { LAND_SIZE } from '../board/sizes'
import { FIGURE } from '../art/icons'
import { seatColors } from '../game/colors'
import { useSettings } from '../settings'

type Corner = 'N' | 'NE' | 'SE' | 'S' | 'SW' | 'NW'
type Side = 'NE' | 'E' | 'SE' | 'SW' | 'W' | 'NW'
/** The ID of a corner or a side, as the server builds it (BRD-04). */
const CORNERS: Record<Corner, [q: number, r: number, end: string]> = {
  N: [0, 0, 'N'],
  NE: [1, -1, 'S'],
  SE: [0, 1, 'N'],
  S: [0, 0, 'S'],
  SW: [-1, 1, 'N'],
  NW: [0, -1, 'S'],
}
const SIDES: Record<Side, [q: number, r: number, end: string, from: Corner, to: Corner]> = {
  NE: [0, 0, 'NE', 'N', 'NE'],
  E: [1, 0, 'W', 'NE', 'SE'],
  SE: [0, 1, 'NW', 'SE', 'S'],
  SW: [-1, 1, 'NE', 'S', 'SW'],
  W: [0, 0, 'W', 'SW', 'NW'],
  NW: [0, 0, 'NW', 'NW', 'N'],
}
export const hex = (q: number, r: number) => `h:${q}:${r}`
export const corner = (q: number, r: number, at: Corner) => {
  const [dq, dr, end] = CORNERS[at]
  return `v:${q + dq}:${r + dr}:${end}`
}
export const side = (q: number, r: number, at: Side) => {
  const [dq, dr, end] = SIDES[at]
  return `e:${q + dq}:${r + dr}:${end}`
}

/** `land`: `sea`, a kind of land, or null for an Uncharted Tile. */
export type Spot = [q: number, r: number, land: string | null, number?: number]

function mapOf(spots: Spot[]): BoardMap {
  const corners = Object.keys(CORNERS) as Corner[]
  const edges = new Map<string, string[]>()
  for (const [q, r] of spots)
    for (const at of Object.keys(SIDES) as Side[])
      edges.set(side(q, r, at), [corner(q, r, SIDES[at][3]), corner(q, r, SIDES[at][4])])
  return boardMap({
    hexes: spots.map(([q, r, land]) => ({
      id: hex(q, r),
      q,
      r,
      sea: land === 'sea',
      vertices: corners.map((at) => corner(q, r, at)),
    })),
    edges: [...edges].map(([id, vertices]) => ({ id, vertices })),
  } as Parameters<typeof boardMap>[0])
}

/** Always the same three players, whatever colours a game has: 0 is the one that the text calls "you". */
export const COLORS: CSSProperties = seatColors(
  (['yellow', 'violet', 'magenta'] as const).map((color_key, seat) => ({ seat, color_key })),
  0,
)

type Props = {
  spots: Spot[]
  pieces?: Piece[]
  harbors?: Harbor[]
  robber?: string
  pirate?: string
  merchant?: string
  /** Places with a tick, and places with a cross. */
  good?: string[]
  bad?: string[]
  arrow?: [from: string, to: string]
  /** How much of the sea around the land is shown, in sides of a Tile. */
  around?: number
  /** Anything else on the map, in its units. */
  children?: (map: BoardMap) => ReactNode
}

export function MiniMap({
  spots,
  pieces = [],
  harbors = [],
  good = [],
  bad = [],
  arrow,
  around = 0.45,
  ...more
}: Props) {
  const style = useSettings((settings) => settings.style)
  const landSize = useSettings((settings) => LAND_SIZE[settings.padding])
  const { robber, pirate, merchant, children } = more
  const map = mapOf(spots)
  const land = [...map.hexes.values()].filter(({ sea }) => !sea)
  const [xs, ys] = [land.map(({ x }) => x), land.map(({ y }) => y)]
  const left = Math.min(...xs) - 0.87 - around
  const top = Math.min(...ys) - 1 - around
  const width = Math.max(...xs) + 0.87 + around - left
  const height = Math.max(...ys) + 1 + around - top
  const where = (id: string) => map.hexes.get(id) ?? map.vertices.get(id) ?? map.edges.get(id) ?? { x: 0, y: 0 }
  const at = (id: string) => `translate(${where(id).x} ${where(id).y})`
  return (
    <svg
      className="mini-map"
      viewBox={`${left} ${top} ${width} ${height}`}
      style={{ ...COLORS, '--wide': width, '--high': height } as CSSProperties}
      aria-hidden
    >
      <Ground map={map} harbors={harbors} style={style} sign={1} out={HARBOR_OUT} />
      {spots.map(([q, r, terrain, number = null]) => {
        const id = hex(q, r)
        const { x, y } = where(id)
        if (terrain === 'sea') return null
        const tile = { id, terrain, number, island: null } as Parameters<typeof Tile>[0]['hex']
        return <Tile key={id} hex={tile} x={x} y={y} style={style} blocked={robber === id} sign={1} land={landSize} />
      })}
      {pieces.map((piece) => (
        <PieceShape key={`${piece.kind}${piece.at}`} map={map} piece={piece} style={style} size={1} />
      ))}
      {robber && <g transform={`translate(${where(robber).x} ${where(robber).y - 0.42})`}>{FIGURE.bandit}</g>}
      {pirate && <g transform={at(pirate)}>{FIGURE.corsair}</g>}
      {merchant && (
        <path
          transform={at(merchant)}
          d="M.4-.12V-.5M.4-.5.72-.4.4-.28ZM.28-.02h.24l.05.16H.23Z"
          fill="var(--seat-0)"
          stroke="var(--edge-0)"
          strokeWidth=".035"
          strokeLinejoin="round"
        />
      )}
      {good.map((id) => (
        <g key={id} transform={at(id)}>
          <circle r=".21" fill="#2f8f4e" stroke="#f6edd8" strokeWidth=".045" />
          <path d="M-.1.01-.02.09.11-.08" fill="none" stroke="#fff" strokeWidth=".06" strokeLinecap="round" />
        </g>
      ))}
      {bad.map((id) => (
        <g key={id} transform={at(id)}>
          <circle r=".21" fill="#b3261e" stroke="#f6edd8" strokeWidth=".045" />
          <path d="M-.08-.08.08.08M.08-.08-.08.08" stroke="#fff" strokeWidth=".06" strokeLinecap="round" />
        </g>
      ))}
      {arrow && <Arrow from={where(arrow[0])} to={where(arrow[1])} />}
      {children?.(map)}
    </svg>
  )
}

type Point = { x: number; y: number }
/** A bent arrow from the middle of one Tile to the middle of another one. */
function Arrow({ from, to }: { from: Point; to: Point }) {
  const [dx, dy] = [to.x - from.x, to.y - from.y]
  const bend = { x: (from.x + to.x) / 2 + dy * 0.22, y: (from.y + to.y) / 2 - dx * 0.22 }
  const angle = (Math.atan2(to.y - bend.y, to.x - bend.x) * 180) / Math.PI
  return (
    <g fill="none" stroke="#ffd778" strokeWidth=".1" strokeLinecap="round" strokeLinejoin="round">
      <path d={`M${from.x} ${from.y}Q${bend.x} ${bend.y} ${to.x} ${to.y}`} strokeDasharray=".16 .15" />
      <path d="M-.24-.17 0 0-.24.17" transform={`translate(${to.x} ${to.y}) rotate(${angle})`} />
    </g>
  )
}

const NOWHERE: BoardMap = {
  hexes: new Map(),
  vertices: new Map([['here', { x: 0, y: 0, hexes: [] }]]),
  edges: new Map(),
  box: { x: 0, y: 0, w: 1, h: 1 },
}
/** One piece alone. */
export function OnePiece(piece: Omit<Piece, 'at' | 'seat'> & { seat?: number }) {
  const style = useSettings((settings) => settings.style)
  // The models are taller than the shapes of "Drawn", and their shadows fall to the right.
  const [name, viewBox] =
    style !== 'Drawn'
      ? ['modelled', '-.5 -.82 1.12 1.2']
      : piece.capital
        ? ['high', '-.44 -.72 .88 1.08']
        : ['', '-.44 -.36 .88 .72']
  return (
    <svg className={`one-piece ${name}`} viewBox={viewBox} style={COLORS} aria-hidden>
      <PieceShape map={NOWHERE} piece={{ seat: 0, ...piece, at: 'here' }} style={style} size={1} />
    </svg>
  )
}
