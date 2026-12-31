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
  /** How large it is drawn, in units of the map. */
  size: number
  ghost?: boolean
  dim?: boolean
  onHover?: (seat: number | null) => void
}
export function PieceShape({ map, piece, size, ghost, dim, onHover }: Props) {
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
      stroke={`var(--edge-${piece.seat})`}
      strokeWidth=".032"
      strokeLinejoin="round"
      opacity={ghost ? 0.65 : 1}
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
