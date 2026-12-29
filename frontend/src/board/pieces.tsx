// The pieces of the flat board, drawn in code. One unit is the side of a hex.
import type { ReactNode } from 'react'
import type { BoardMap } from './geometry'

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
const SCALE: Record<PieceKind, number> = { road: 0.9, ship: 0.84, settlement: 1, city: 0.94, knight: 0.9 }
export const SHAPE: Record<PieceKind, ReactNode> = {
  road: <rect x="-.34" y="-.085" width=".68" height=".17" rx=".05" />,
  ship: (
    <>
      <path d="M-.3.04H.3L.2.19H-.2Z" />
      <path d="M-.03 0V-.36L.22-.03ZM-.08-.02V-.28L-.24-.02Z" />
    </>
  ),
  settlement: <path d="M-.19.19V-.05L0-.23.19-.05V.19Z" />,
  city: <path d="M-.3.22V-.06H-.08V-.2L.09-.36.27-.2V.22Z" />,
  knight: null, // see Warden
}
const CROWN = { science: '#8fb7d8', trade: '#ffd23f', politics: '#e08a9a' }

/** One chevron for each level. Active: filled with the player's colour. Resting: only a ring in that colour. */
const Warden = ({ level = 1, active }: { level?: number; active?: boolean }) => (
  <>
    <circle r=".235" />
    {!active && <circle r=".15" fill="#f3dfb3" />}
    <g
      stroke={active ? 'var(--mark)' : '#2b1f18'}
      strokeWidth={active ? 0.05 : 0.04}
      fill="none"
      strokeLinecap="round"
      transform={active ? undefined : 'scale(.72)'}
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
  ghost?: boolean
  dim?: boolean
  onHover?: (seat: number | null) => void
}
export function PieceShape({ map, piece, ghost, dim, onHover }: Props) {
  const { x, y, angle } = pose(map, piece.kind, piece.at)
  const color = `var(--seat-${piece.seat})`
  return (
    <g
      data-id={ghost ? undefined : piece.at}
      data-seat={piece.seat}
      data-piece={piece.kind}
      className={`flat-piece${piece.kind === 'knight' ? ' glide' : ''}${dim ? ' dim' : ''}`}
      style={{ transform: `translate(${x}px, ${y}px) rotate(${angle}deg)` }}
      onPointerEnter={(event) => event.pointerType === 'mouse' && onHover?.(piece.seat)}
      onPointerLeave={(event) => event.pointerType === 'mouse' && onHover?.(null)}
      fill={color}
      stroke={`color-mix(in srgb, ${color} 65%, #000)`}
      strokeWidth=".035"
      strokeLinejoin="round"
      opacity={ghost ? 0.65 : 1}
    >
      <circle r=".22" fill="transparent" stroke="none" />
      <g
        transform={`scale(${SCALE[piece.kind]})`}
        style={{ '--mark': `var(--mark-${piece.seat})` } as React.CSSProperties}
      >
        {piece.wall && (
          <path
            d="M-.4.3V-.02h.09v.06h.1v-.06h.09v.06h.24v-.06h.09v.06h.1v-.06H.4V.3Z"
            fill="#a9a3ab"
            stroke="#3b3540"
            strokeWidth=".03"
          />
        )}
        {piece.kind === 'knight' ? <Warden level={piece.level} active={piece.active} /> : SHAPE[piece.kind]}
        {piece.laidDown && <path d="M-.26.27H.26" stroke="#2b1f18" strokeWidth=".06" strokeDasharray=".09 .06" />}
        {piece.capital && (
          <path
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
