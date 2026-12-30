import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { SeenEvent } from '../api/types'
import i18n from '../i18n'
import { useGame } from '../store/game'
import type { Track } from './mode'
import { CardList, nameOf, seatColor, useCardName, type Pile } from './parts'
import type { Card } from '../art/icons'

/** Everything that an event can contain and that the log uses. */
type Payload = {
  seat?: number
  to_seat?: number
  from_seat?: number | null
  with_seat?: number
  target?: number
  holder?: number | null
  winner?: number | string | null
  turn?: number
  gains?: Record<string, Pile>
  cards?: Pile
  give?: Pile
  receive?: Pile
  resource?: Card | null
  card_type?: string
  track?: Track
  terrain?: string
} & Record<string, unknown>

const payloadOf = (event: SeenEvent) => event.payload as Payload
const hasText = (type: string) => type === 'ResourcesProduced' || i18n.exists(`log:${type}`)

/** Whom the event is about. Undefined: nobody in particular. */
function seatOf({ type, payload }: SeenEvent): number | undefined {
  const { seat, to_seat: to, holder, winner } = payload as Payload
  if (type === 'GameWon') return typeof winner === 'number' ? winner : undefined
  return seat ?? to ?? holder ?? undefined
}

/** Where it happened: the first of these that the event has. */
const PLACES = ['to_edge', 'to_vertex', 'to_hex', 'edge', 'vertex', 'hex', 'at']
function placeOf({ payload }: SeenEvent): string | undefined {
  const found = PLACES.find((name) => typeof payload[name] === 'string')
  return found && String(payload[found])
}

/** Events that say nothing, although they have a text: nobody has the Great Road, or no resource was taken. */
function isEmpty({ type, payload }: SeenEvent): boolean {
  const { holder, winner, resource } = payload as Payload
  if (type === 'LongestRouteChanged') return holder === null
  if (type === 'GameWon') return typeof winner !== 'number'
  return type === 'FreeResourceChosen' && !resource
}

/** What the log shows. */
export const logged = (events: SeenEvent[]) => events.filter((event) => hasText(event.type) && !isEmpty(event))

type Props = { onShow: (place: string) => void }

export function Log({ onShow }: Props) {
  const { t } = useTranslation()
  const events = useGame((state) => state.log)
  const list = useRef<HTMLOListElement>(null)
  const atEnd = useRef(true)
  // New lines stay visible, unless the person reads something further up.
  useLayoutEffect(() => {
    if (atEnd.current) list.current?.scrollTo({ top: list.current.scrollHeight })
  }, [events])
  const scrolled = () => {
    const { scrollHeight = 0, scrollTop = 0, clientHeight = 0 } = list.current ?? {}
    atEnd.current = scrollHeight - scrollTop - clientHeight < 30
  }
  return (
    <ol className="log panel" ref={list} onScroll={scrolled} aria-label={t('log.title')}>
      {logged(events).map((event) => (
        <Line key={event.seq} event={event} onShow={onShow} />
      ))}
    </ol>
  )
}

function Line({ event, onShow }: { event: SeenEvent } & Props) {
  const { t } = useTranslation()
  const players = useGame((state) => state.players)
  const text = useText()
  const { type } = event
  const payload = payloadOf(event)
  const seat = seatOf(event)
  const name = (who: number) => <b>{nameOf(players, who)}</b>

  if (type === 'TurnStarted') {
    return (
      <li className="turn">
        <i style={{ background: seatColor(seat ?? 0) }} />
        {t('log:TurnStarted', { turn: payload.turn, name: nameOf(players, seat ?? 0) })}
      </li>
    )
  }
  if (type === 'ResourcesProduced') {
    return Object.entries(payload.gains ?? {})
      .filter(([, cards]) => Object.keys(cards).length)
      .map(([who, cards]) => (
        <li key={who}>
          {name(Number(who))} <Amount cards={cards} />
        </li>
      ))
  }
  const content = (
    <>
      {seat !== undefined && name(seat)} {text(event)}
    </>
  )
  const place = placeOf(event)
  return (
    <li className={seat === undefined ? 'event' : ''}>
      {place ? (
        <button data-place={place} onClick={() => onShow(place)}>
          {content}
          <span className="pin" aria-hidden>
            ⌖
          </span>
        </button>
      ) : (
        content
      )}
    </li>
  )
}

const Amount = ({ cards }: { cards: Pile }) => (
  <span className="amount">
    <CardList cards={cards} size={16} />
  </span>
)

function useText(): (event: SeenEvent) => ReactNode {
  const { t } = useTranslation()
  const cardName = useCardName()
  const players = useGame((state) => state.players)
  return (event) => {
    const { type } = event
    const payload = payloadOf(event)
    const { with_seat, from_seat, target, card_type: card, track, terrain, give, receive, cards, resource } = payload
    const other = with_seat ?? target ?? from_seat
    let what = t('log:a_card') // people who are not involved do not learn which card was stolen
    if (card)
      what = type === 'CardStolen' || type === 'ShortageApplied' ? cardName(card as Card) : t(`names:card.${card}`)
    const sentence = t(`log:${type}`, {
      ...payload,
      card: what,
      other: typeof other === 'number' ? nameOf(players, other) : '',
      track: track && t(`names:track.${track}`),
      terrain: terrain && t(`names:terrain.${terrain}`),
    })
    return (
      <>
        {sentence} {give && <Amount cards={give} />}
        {give && receive && '→ '}
        {receive && <Amount cards={receive} />}
        {cards && <Amount cards={cards} />}
        {type === 'FreeResourceChosen' && resource && <Amount cards={{ [resource]: 1 }} />}
      </>
    )
  }
}
