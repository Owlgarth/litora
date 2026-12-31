import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { SeenEvent, View } from '../api/types'
import i18n from '../i18n'
import { useSettings } from '../settings'
import { reactionKey, useGame, type Message } from '../store/game'
import type { Track } from './mode'
import { CardList, nameOf, seatColor, useCardName, type Pile, seatPaint, WindowHead } from './parts'
import { Words } from './Words'
import type { Card } from '../art/icons'
import { Reactions } from './Reactions'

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
/** For which line the emojis are open. */
type Picking = { picking: string | null; onPick: (key: string | null) => void }

/** The window of what has happened in the game, with the emojis on it. What people write is not in it. */
export function LogWindow({ view, onShow }: Props & { view: View }) {
  const { t } = useTranslation()
  return (
    <section className="table-talk panel" aria-label={t('log.title')} data-table data-window="log">
      <WindowHead title={t('log.title')} />
      <Log view={view} messages={false} onShow={onShow} />
    </section>
  )
}

/** The events of the game, or else only what people wrote. */
export function Log({ view, messages, onShow }: Props & { view: View; messages: boolean }) {
  const { t } = useTranslation()
  const events = useGame((state) => state.log)
  const lines = useLines(events, messages)
  const [picking, setPicking] = useState<string | null>(null)
  const list = useRef<HTMLOListElement>(null)
  const atEnd = useRef(true)
  // New lines stay visible, unless the person reads something further up.
  useLayoutEffect(() => {
    if (atEnd.current) list.current?.scrollTo({ top: list.current.scrollHeight })
  }, [lines])
  const scrolled = () => {
    const { scrollHeight = 0, scrollTop = 0, clientHeight = 0 } = list.current ?? {}
    atEnd.current = scrollHeight - scrollTop - clientHeight < 30
  }
  return (
    <ol className="log" ref={list} onScroll={scrolled} aria-label={t(messages ? 'table.messages' : 'log.title')}>
      {!lines.length && <li className="event">{t(messages ? 'table.nothing' : 'log.nothing')}</li>}
      {lines.map((line) =>
        'kind' in line ? (
          <NoteLine key={`talk ${line.id}`} note={line} view={view} picking={picking} onPick={setPicking} />
        ) : (
          <Line key={line.seq} event={line} onShow={onShow} picking={picking} onPick={setPicking} />
        ),
      )}
    </ol>
  )
}

/** The messages, or the events. */
function useLines(events: SeenEvent[], messages: boolean): (SeenEvent | Message)[] {
  const notes = useGame((state) => state.notes)
  const talk = useSettings((settings) => settings.talk)
  const me = useGame((state) => state.seat)
  return useMemo(() => {
    if (messages) return notes.filter((note) => talk || note.seat === me)
    return logged(events)
  }, [events, notes, talk, me, messages])
}

function NoteLine({ note, view, picking, onPick }: { note: Message; view: View } & Picking) {
  const { t } = useTranslation()
  const players = useGame((state) => state.players)
  const { me } = view
  const key = reactionKey('message', note.id)
  const mine = note.seat === me.seat
  return (
    <li className={`said${mine ? ' mine' : ''}`} data-note="talk" data-message={note.id}>
      <p style={{ ...seatPaint(note.seat), borderColor: seatColor(note.seat) }}>
        {!mine && <b>{nameOf(players, note.seat)}</b>}
        {note.to !== null && (
          <small>{note.to === me.seat ? t('table.to_you') : t('table.to', { name: nameOf(players, note.to) })}</small>
        )}{' '}
        <Words message={note} />
      </p>
      <Reactions target="message" id={note.id} open={picking === key} onOpen={(open) => onPick(open ? key : null)} />
    </li>
  )
}

function Line({ event, onShow, picking, onPick }: { event: SeenEvent } & Props & Picking) {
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
        <i style={seatPaint(seat ?? 0)} />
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
  const key = reactionKey('event', event.seq)
  return (
    <li className={`line${seat === undefined ? ' event' : ''}`} data-event={type}>
      {place ? (
        <button data-place={place} onClick={() => onShow(place)}>
          {content}
          <span className="pin" aria-hidden>
            ⌖
          </span>
        </button>
      ) : (
        <span className="text">{content}</span>
      )}
      <Reactions target="event" id={event.seq} open={picking === key} onOpen={(open) => onPick(open ? key : null)} />
    </li>
  )
}

const Amount = ({ cards }: { cards: Pile }) => (
  <span className="amount">
    <CardList cards={cards} size={16} />
  </span>
)

/** Who has done what, as one line. */
export function EventText({ event }: { event: SeenEvent }) {
  const players = useGame((state) => state.players)
  const text = useText()
  const seat = seatOf(event)
  return (
    <>
      {seat !== undefined && <b>{nameOf(players, seat)}</b>} {text(event)}
    </>
  )
}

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
