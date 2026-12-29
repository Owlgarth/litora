// Small things that several parts of the game screen use.
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { LivePlayer } from '../api/types'
import { CardIcon, type Card } from '../art/icons'
import { SHAPE } from '../board/pieces'

export const RESOURCES: Card[] = ['brick', 'lumber', 'wool', 'grain', 'ore']
export const COMMODITIES: Card[] = ['paper', 'cloth', 'coin']
export const CARDS: Card[] = [...RESOURCES, ...COMMODITIES]
export const TRACKS = ['science', 'trade', 'politics'] as const

export type Pile = Partial<Record<Card, number>>
export const total = (pile: Record<string, number | undefined>) =>
  Object.values(pile).reduce<number>((sum, count) => sum + (count ?? 0), 0)

export const nameOf = (players: LivePlayer[], seat: number) =>
  players.find((player) => player.seat === seat)?.name ?? ''
export const seatColor = (seat: number) => `var(--seat-${seat})`

export function useCardName() {
  const { t } = useTranslation()
  return (card: Card) => t(`names:${COMMODITIES.includes(card) ? 'commodity' : 'resource'}.${card}`)
}

/** Some cards as numbers with icons, always in the same order. */
export function CardList({ cards, size = 18 }: { cards: Pile; size?: number }) {
  const cardName = useCardName()
  return CARDS.filter((card) => cards[card]).map((card) => (
    <b key={card} className="inline-flex items-center" title={cardName(card)}>
      {cards[card]}
      <CardIcon card={card} size={size} />
    </b>
  ))
}

/** Only to show them. Whether I can pay stands in view.legal. */
export const PRICES = {
  road: { brick: 1, lumber: 1 },
  ship: { lumber: 1, wool: 1 },
  settlement: { brick: 1, lumber: 1, wool: 1, grain: 1 },
  city: { grain: 2, ore: 3 },
  city_wall: { brick: 2 },
  recruit: { wool: 1, ore: 1 },
  activate: { grain: 1 },
  promote: { wool: 1, ore: 1 },
} satisfies Record<string, Pile>
export const TRACK_CARD = { science: 'paper', trade: 'cloth', politics: 'coin' } as const

export function Price({ cost, hand }: { cost: Pile; hand: Pile }) {
  const cardName = useCardName()
  return (
    <span className="price">
      {CARDS.filter((card) => cost[card]).map((card) => (
        <i
          key={card}
          className={`not-italic${(hand[card] ?? 0) < (cost[card] ?? 0) ? ' short' : ''}`}
          title={cardName(card)}
        >
          {cost[card]}
          <CardIcon card={card} size={20} />
        </i>
      ))}
    </span>
  )
}

type PickerProps = {
  cards: { card: Card; max: number; note?: ReactNode }[]
  value: Pile
  /** How many cards in total. Without it, as many as there are. */
  limit?: number
  onChange: (value: Pile) => void
}

/** Choose cards: the first tap takes 1, and then there are buttons for more and less. */
export function CardPicker({ cards, value, limit = Infinity, onChange }: PickerProps) {
  const { t } = useTranslation()
  const cardName = useCardName()
  const complete = total(value) >= limit
  const set = (card: Card, count: number) => {
    // If only one card can be chosen, another one takes its place.
    const next: Pile = { ...(limit === 1 ? {} : value), [card]: count }
    onChange(Object.fromEntries(Object.entries(next).filter(([, number]) => number)))
  }
  return (
    <div className="picks">
      {cards.map(({ card, max, note }) => {
        const count = value[card] ?? 0
        const name = cardName(card)
        if (!count) {
          return (
            <button
              key={card}
              className="pick"
              data-pick={card}
              disabled={!max || (complete && limit !== 1)}
              onClick={() => set(card, 1)}
            >
              <CardIcon card={card} size={32} />
              <small>{name}</small>
              {note}
            </button>
          )
        }
        return (
          <div key={card} className="pick on" data-pick={card}>
            <span>
              <CardIcon card={card} size={26} />
              <b>{count}</b>
              <small>{name}</small>
            </span>
            <button
              aria-label={t('game.one_more', { name })}
              disabled={complete || count >= max}
              onClick={() => set(card, count + 1)}
            >
              +
            </button>
            <button aria-label={t('game.one_less', { name })} onClick={() => set(card, count - 1)}>
              −
            </button>
          </div>
        )
      })}
    </div>
  )
}

/** A road or a ship as it looks on the flat map, in the colour of the player. */
export const PieceIcon = ({ piece, seat }: { piece: 'road' | 'ship'; seat: number }) => (
  <svg width="22" height="18" viewBox="-.4 -.4 .8 .66" aria-hidden fill={seatColor(seat)} stroke="#38271a">
    <g strokeWidth=".04" strokeLinejoin="round" transform={piece === 'road' ? 'translate(0 -.07) rotate(-28)' : ''}>
      {SHAPE[piece]}
    </g>
  </svg>
)
