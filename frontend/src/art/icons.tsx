// Small icons drawn in code, on a 24 x 24 grid.
import type { ReactNode } from 'react'

export type Card = 'brick' | 'lumber' | 'wool' | 'grain' | 'ore' | 'paper' | 'cloth' | 'coin'
export type EventFace = 'ship' | 'science' | 'trade' | 'politics'

const INK = '#38271a'
const svg = (body: ReactNode, size = 24) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    aria-hidden
    stroke={INK}
    strokeWidth="1.3"
    strokeLinejoin="round"
    strokeLinecap="round"
    fill="none"
  >
    {body}
  </svg>
)
const CARD: Record<Card, ReactNode> = {
  brick: (
    <>
      <path d="M3 13h8v6H3zM13 13h8v6h-8zM8 6h8v6H8z" fill="#cc5630" />
    </>
  ),
  lumber: (
    <>
      <path d="M6 8h13a3.5 3.5 0 0 1 0 8H6z" fill="#9a6a3c" />
      <ellipse cx="6" cy="12" rx="3" ry="4" fill="#e3bd86" />
      <path d="M6 10.6v2.8M12 10.5h5M11 13.5h4" />
    </>
  ),
  wool: (
    <path
      d="M7 18a4 4 0 0 1-2-7 4 4 0 0 1 5-5 4.5 4.5 0 0 1 7 2 4 4 0 0 1 1 8 4 4 0 0 1-5 2 5 5 0 0 1-6 0z"
      fill="#fffaf0"
    />
  ),
  grain: (
    <>
      <path d="M12 21V8" />
      <path
        d="M12 8c-2-2-2-4 0-6 2 2 2 4 0 6zM12 13c-3 0-5-1.5-5-4 3 0 5 1.5 5 4zM12 13c3 0 5-1.5 5-4-3 0-5 1.5-5 4zM12 18c-3 0-5-1.5-5-4 3 0 5 1.5 5 4zM12 18c3 0 5-1.5 5-4-3 0-5 1.5-5 4z"
        fill="#f2b21f"
      />
    </>
  ),
  ore: (
    <>
      <path d="M3 18 6 9h12l3 9z" fill="#8d8a97" />
      <path d="M6 9l2 4h8l2-4M8 13l-1 5M16 13l1 5" />
    </>
  ),
  paper: (
    <>
      <path d="M6 3h12v15a3 3 0 0 1-3 3H6z" fill="#f6e3b4" />
      <path d="M9 7.5h6M9 11h6M9 14.5h4" />
    </>
  ),
  cloth: (
    <>
      <path d="M4 7c4-3 6 2 9 0s5-1 7-1v11c-3 0-4-1-7 1s-5-2-9 0z" fill="#c58be0" />
      <path d="M4 12c4-3 6 2 9 0s5-1 7-1" />
    </>
  ),
  coin: (
    <>
      <circle cx="12" cy="12" r="8.5" fill="#ffd23f" />
      <circle cx="12" cy="12" r="5.5" />
      <path d="M12 9.5v5" />
    </>
  ),
}
export const CardBack = ({ size }: { size?: number }) =>
  svg(
    <>
      <rect x="5" y="2.5" width="14" height="19" rx="2.5" fill="#2a6673" />
      <path d="M8 12l4-5 4 5-4 5z" fill="#84bfb4" />
    </>,
    size,
  )
export const CardIcon = ({ card, size }: { card: Card; size?: number }) => svg(CARD[card], size)
const PIPS = [[], [4], [0, 8], [0, 4, 8], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8]]
export const Die = ({ n, omen, size = 34, bare }: { n: number; omen?: boolean; size?: number; bare?: boolean }) =>
  svg(
    <>
      {!bare && <rect x="1.5" y="1.5" width="21" height="21" rx="5" fill={omen ? '#7a2f8f' : '#fffaf0'} />}
      {PIPS[n]?.map((p) => (
        <circle
          key={p}
          cx={6.5 + (p % 3) * 5.5}
          cy={6.5 + Math.floor(p / 3) * 5.5}
          r="1.9"
          fill={omen ? '#fff' : INK}
          stroke="none"
        />
      ))}
    </>,
    size,
  )
const EVENT: Record<EventFace, ReactNode> = {
  ship: <path d="M4 16h16l-3 4H7zM12 15V4l7 9zM10.5 14V7L5 14z" fill="#4a4650" />,
  science: (
    <path d="M12 6c-2-2-5-2-8-1.5V18c3-.5 6-.5 8 1.5 2-2 5-2 8-1.5V4.5C17 4 14 4 12 6zM12 6v13" fill="#8fb7d8" />
  ),
  trade: <path d="M12 4v15M7 20h10M4 8h16M4 8l-2.5 6h5zM20 8l-2.5 6h5z" fill="#ffd23f" />,
  politics: <path d="M4 9l8-5 8 5zM5 19h14M7 9v10M12 9v10M17 9v10" fill="#e08a9a" />,
}
export const EventIcon = ({ event, size = 26 }: { event: EventFace; size?: number }) => svg(EVENT[event], size)
export const Shield = ({ size = 18 }: { size?: number }) =>
  svg(<path d="M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z" fill="#b9c7cf" />, size)
export const Bars = () => svg(<path d="M3 13h4.5v8H3zM9.75 4h4.5v17h-4.5zM16.5 9H21v12h-4.5z" fill="#f2b21f" />, 24)
/** A winding road: its length, not a single piece. */
export const Route = () =>
  svg(
    <>
      <path d="M4 19 10 13 7 8 13 4 20 8" strokeWidth="5.5" />
      <path d="M4 19 10 13 7 8 13 4 20 8" stroke="#f2b21f" strokeWidth="3" />
      <circle cx="4" cy="19" r="2.2" fill="#fffaf0" />
      <circle cx="20" cy="8" r="2.2" fill="#fffaf0" />
    </>,
    18,
  )
export const Hands = () => svg(<path d="M4 7l9-3 5 13-9 3zM13 4l6 1-1 12" fill="#fffaf0" />, 18)
export const Scroll = () => svg(<path d="M6 4h12v13a3 3 0 0 1-3 3H6z" fill="#f6e3b4" />, 18)
/** The Bandit and the Corsair, on the unit grid of the flat board (1 = side of a tile). */
export const FIGURE = {
  bandit: (
    <g stroke="#17121b" strokeWidth=".03" strokeLinejoin="round">
      <path
        d="M-.24.3C-.26.06-.17-.06-.13-.12-.2-.32-.08-.46 0-.48.08-.46.2-.32.13-.12.17-.06.26.06.24.3Z"
        fill="#4a4152"
      />
      <path d="M-.1-.2A.1.11 0 0 1 .1-.2.1.1 0 0 1-.1-.2Z" fill="#17121b" />
      <circle cx="-.04" cy="-.21" r=".018" fill="#ffd23f" stroke="none" />
      <circle cx=".04" cy="-.21" r=".018" fill="#ffd23f" stroke="none" />
      <path d="M-.14-.09Q0 .02.14-.09L.15 0Q0 .1-.15 0Z" fill="#c8392b" />
      <path d="M.05.03.12.17.02.15Z" fill="#c8392b" />
    </g>
  ),
  corsair: (
    <g stroke="#17121b" strokeWidth=".03" strokeLinejoin="round">
      <path d="M-.46.12H.46L.32.36H-.32Z" fill="#5a3a26" />
      <path d="M0 .12V-.58" fill="none" />
      <path d="M.03-.5Q.36-.3.38.05H.03Z" fill="#2b2430" />
      <path d="M-.03-.42Q-.3-.2-.32.05H-.03Z" fill="#2b2430" />
      <path d="M0-.58-.18-.52 0-.46Z" fill="#c8392b" />
      <circle cx=".16" cy="-.13" r=".07" fill="#f3eadb" stroke="none" />
      <path d="M.07-.01.25.05M.25-.01.07.05" stroke="#f3eadb" fill="none" />
    </g>
  ),
}
export const FigureIcon = ({ kind, size = 40 }: { kind: keyof typeof FIGURE; size?: number }) => (
  <svg width={size} height={size} viewBox="-.62 -.68 1.24 1.24" aria-hidden>
    {FIGURE[kind]}
  </svg>
)
export const Laurel = ({ size = 18 }: { size?: number }) =>
  svg(
    <path
      d="M12 21C5 20 3 14 5 7c2 1 3 3 3 5M12 21c7-1 9-7 7-14-2 1-3 3-3 5M6 13c2 0 4 2 4 4M18 13c-2 0-4 2-4 4"
      fill="#93c14e"
    />,
    size,
  )
// Buttons of the bottom bar
export const NAV = {
  cards: svg(
    <>
      <path d="M3 8l7-3 5 13-7 3z" fill="#8fb7d8" />
      <path d="M9 4h8v14H9z" fill="#f6e3b4" />
      <path d="M11 7.5h4M11 10.5h4" />
      <path d="M17 6l4 2-4 12-3-1" fill="#e08a9a" />
    </>,
    28,
  ),
  build: svg(
    <>
      <path d="M10.5 9.5 4 18l2.5 2.5 7.5-7.5z" fill="#b98a55" />
      <path d="M8 6l5-3 7 6-2 4-3-2-2 2-4-3 1-2z" fill="#96919c" />
    </>,
    28,
  ),
  wardens: svg(
    <>
      <path d="M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z" fill="#b9c7cf" />
      <path d="M12 3v18M4.5 11h15" />
    </>,
    28,
  ),
  improve: svg(
    <>
      <path d="M3 21v-5h5v5zM9.5 21V11h5v10zM16 21V6h5v15z" fill="#e6cf98" />
      <path d="M3 11l6-6M5 4.5h4.5V9" stroke="#0b7a6e" strokeWidth="2" />
    </>,
    28,
  ),
  trade: svg(
    <>
      <path d="M3 8h13V4l6 6-6 6v-4H3z" fill="#fbd05c" />
      <path d="M14 21H7v2.5L2.5 19 7 14.5V17h7z" fill="#93c14e" />
    </>,
    28,
  ),
  info: svg(
    <>
      <circle cx="12" cy="12" r="9" fill="#cfe3dc" />
      <path d="M12 11v6M12 7.2v.2" strokeWidth="2.4" />
    </>,
    28,
  ),
}
