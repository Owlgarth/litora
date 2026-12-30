// Symbols in the colours of the game. All sizes are in units of the screen, see `--u` in the styles.
import type { ReactNode } from 'react'
import { GLYPHS, SIDE, type GlyphName } from './glyphs'

export type Card = 'brick' | 'lumber' | 'wool' | 'grain' | 'ore' | 'paper' | 'cloth' | 'coin'
export type EventFace = 'ship' | 'science' | 'trade' | 'politics'

/** The colour of a seal. The maps use the same ones. */
export const CARD_COLOR: Record<Card, string> = {
  brick: '#a4502f',
  lumber: '#3f6b3c',
  wool: '#76923f',
  grain: '#b98a24',
  ore: '#5d6678',
  paper: '#3b6ea5',
  cloth: '#8a4f9e',
  coin: '#a8791b',
}
export const EVENT_COLOR: Record<EventFace, string> = {
  ship: '#3a3140',
  science: '#3b6ea5',
  trade: '#9a7114',
  politics: '#8a3547',
}
const EVENT: Record<EventFace, GlyphName> = {
  ship: 'raiders',
  science: 'science',
  trade: 'trade',
  politics: 'politics',
}
const units = (size: number) => ({ width: `calc(${size} * var(--u))`, height: `calc(${size} * var(--u))` })

/** One symbol in the colour of the text around it. */
export const Glyph = ({ name, size = 24 }: { name: GlyphName; size?: number }) => (
  <svg className="glyph" viewBox={`0 0 ${SIDE} ${SIDE}`} style={units(size)} fill="currentColor" aria-hidden>
    <path d={GLYPHS[name]} />
  </svg>
)

const EDGE = 130 // around the symbol, so that it fits into a circle
/** A white symbol on a round seal. */
export const Seal = ({ name, color, size = 24 }: { name: GlyphName; color: string; size?: number }) => (
  <svg
    className="seal"
    viewBox={`${-EDGE} ${-EDGE} ${SIDE + 2 * EDGE} ${SIDE + 2 * EDGE}`}
    style={{ ...units(size), '--seal': color } as React.CSSProperties}
    fill="#fff"
    aria-hidden
    data-icon={name}
  >
    <path d={GLYPHS[name]} />
  </svg>
)
export const CardIcon = ({ card, size }: { card: Card; size?: number }) => (
  <Seal name={card} color={CARD_COLOR[card]} size={size} />
)
export const EventIcon = ({ event, size = 26 }: { event: EventFace; size?: number }) => (
  <Seal name={EVENT[event]} color={EVENT_COLOR[event]} size={size} />
)

const PIPS = [[], [4], [0, 8], [0, 4, 8], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8]]
export const Die = ({ n, omen, size = 34, bare }: { n: number; omen?: boolean; size?: number; bare?: boolean }) => (
  <svg viewBox="0 0 24 24" style={units(size)} aria-hidden>
    {!bare && <rect x="1" y="1" width="22" height="22" rx="4.5" fill={omen ? '#5f3f8f' : '#f1e6cc'} />}
    {PIPS[n]?.map((p) => (
      <circle
        key={p}
        cx={6.5 + (p % 3) * 5.5}
        cy={6.5 + Math.floor(p / 3) * 5.5}
        r="1.9"
        fill={omen ? '#fff' : '#2b2318'}
      />
    ))}
  </svg>
)

/** A symbol inside of a drawing with units of its own: in the middle of (x, y), and as wide as `size`. */
export const GlyphAt = ({ name, x = 0, y = 0, size }: { name: GlyphName; x?: number; y?: number; size: number }) => (
  <path d={GLYPHS[name]} transform={`translate(${x - size / 2} ${y - size / 2}) scale(${size / SIDE})`} stroke="none" />
)

/** The Bandit and the Corsair as dark tokens, on the unit grid of the flat board (1 = side of a tile). */
const token = (name: GlyphName, radius: number): ReactNode => (
  <g>
    <circle cy=".04" r={radius + 0.03} fill="#0006" />
    <circle r={radius} fill="#191720" stroke="#d9b264" strokeWidth=".035" />
    <g fill="#f3e6c8">
      <GlyphAt name={name} size={radius * 1.36} />
    </g>
  </g>
)
export const FIGURE = { bandit: token('bandit', 0.31), corsair: token('corsair', 0.42) }
