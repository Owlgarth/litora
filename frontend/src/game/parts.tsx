// Small things that several parts of the game screen use.
import type { CSSProperties, ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { LivePlayer, PlayerPublic, View } from '../api/types'
import { CardIcon, type Card } from '../art/icons'
import { openSide, useGame } from '../store/game'

/** The order in which players see cards, in every row of them. The order in the engine is another one. */
export const RESOURCES: Card[] = ['lumber', 'brick', 'wool', 'grain', 'ore']
export const COMMODITIES: Card[] = ['paper', 'cloth', 'coin']
export const CARDS: Card[] = [...RESOURCES, ...COMMODITIES]
export const TRACKS = ['science', 'trade', 'politics'] as const

export type Pile = Partial<Record<Card, number>>
export const total = (pile: Record<string, number | undefined>) =>
  Object.values(pile).reduce<number>((sum, count) => sum + (count ?? 0), 0)

/** The AI bots know the players only as P0 to P3. People read their names. */
export const withNames = (players: LivePlayer[], text: string) =>
  text.replace(/\bP([0-3])\b/g, (code, seat) => players[Number(seat)]?.name ?? code)

export const nameOf = (players: LivePlayer[], seat: number) =>
  players.find((player) => player.seat === seat)?.name ?? ''
export const seatColor = (seat: number) => `var(--seat-${seat})`
/** For the styles that paint a mark of a player: the colour and the line around it. */
export const seatPaint = (seat: number) =>
  ({ '--seat': seatColor(seat), '--edge': `var(--edge-${seat})` }) as CSSProperties

export function useCardName() {
  const { t } = useTranslation()
  return (card: Card) => t(`names:${COMMODITIES.includes(card) ? 'commodity' : 'resource'}.${card}`)
}

/** Some cards as numbers with icons, always in the same order. `each`: one icon for each card, and no numbers. */
export function CardList({ cards, size = 18, each }: { cards: Pile; size?: number; each?: boolean }) {
  const cardName = useCardName()
  if (each) {
    return CARDS.flatMap((card) =>
      Array.from({ length: cards[card] ?? 0 }, (_, i) => <CardIcon key={`${card}${i}`} card={card} size={size} />),
    )
  }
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

/** `have`: also say how many of them I have. */
export function Price({ cost, hand, have }: { cost: Pile; hand: Pile; have?: boolean }) {
  const { t } = useTranslation()
  const cardName = useCardName()
  return (
    <span className="price">
      {CARDS.filter((card) => cost[card]).map((card) => (
        <i
          key={card}
          className={`not-italic${(hand[card] ?? 0) < (cost[card] ?? 0) ? ' short' : ''}`}
          title={cardName(card)}
        >
          {!have && cost[card]}
          <CardIcon card={card} size={have ? 26 : 22} />
          {have && t('player.of', { count: Math.min(hand[card] ?? 0, cost[card] ?? 0), all: cost[card] })}
        </i>
      ))}
    </span>
  )
}

/** How many pieces of one kind I still have. It stands at the same place whether I can build now or not. */
export function Stock({ piece, count, named }: { piece: string; count: number; named?: boolean }) {
  const { t } = useTranslation()
  return (
    <small className={`stock${count ? '' : ' none'}`} data-stock={piece} data-count={count}>
      {named ? t('build.left_of', { name: t(`names:piece.${piece}`), count }) : t('build.left', { count })}
    </small>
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

/** The head of a window at the right side: its title, what belongs to it, and the ✕. */
export function WindowHead({ title, children }: { title: string; children?: ReactNode }) {
  const { t } = useTranslation()
  return (
    <h2 className="window-head">
      <span>{title}</span>
      {children}
      <button className="round" aria-label={t('game.close')} data-close onClick={() => openSide(null)}>
        ✕
      </button>
    </h2>
  )
}

/**
 * The players from the one who started the game on (SET-01): the order stays the same until the game ends. The server
 * does not say who started. It follows from who is active now, and in the setup from who has built already.
 */
export function inPlayingOrder({ meta, board, players }: View): PlayerPublic[] {
  const { active, turn, phase } = meta
  const built = (kind?: 'city') =>
    new Set(board.buildings.filter((b) => b.owner !== active && (!kind || b.kind === kind)).map((b) => b.owner)).size
  let first = active - (turn - 1)
  if (phase === 'SETUP_R1') first = active - built()
  // The second round of the setup runs backwards (SET-04).
  if (phase === 'SETUP_R2') first = active + 1 + built('city')
  const count = players.length
  const place = (seat: number) => (((seat - first) % count) + count) % count
  return [...players].sort((a, b) => place(a.seat) - place(b.seat))
}

/** What stands beside the name of a player: "You", what kind of bot it is, or that the person is away. */
export function useRole({ me }: View) {
  const { t } = useTranslation()
  const players = useGame((state) => state.players)
  return ({ seat, controller, difficulty }: PlayerPublic) => {
    const live = players.find((entry) => entry.seat === seat)
    if (seat === me.seat) return t('game.you')
    if (controller !== 'bot') return live?.online ? '' : t('game.offline')
    // Without a level, a bot plays for a person. A level without a text is no reason to show its key.
    const level = difficulty && t(`level.${difficulty}`, { defaultValue: '' })
    const state = level ? t('game.bot_level', { level }) : t('game.bot')
    return live?.away ? t('ai.away', { state }) : state
  }
}
