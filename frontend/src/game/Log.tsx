import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { SeenEvent, View } from '../api/types'
import i18n from '../i18n'
import { useSettings } from '../settings'
import { reactionKey, useGame, type Note } from '../store/game'
import type { Track } from './mode'
import { CardList, nameOf, seatColor, useCardName, type Pile, seatPaint, WindowHead } from './parts'
import { Words } from './Words'
import { WholeCard } from './WholeCard'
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

/** The events that are about a progress card. `card_type` in other events is a resource. */
const CARD_EVENTS = [
  'ProgressCardPlayed',
  'VpCardRevealed',
  'ProgressCardDrawn',
  'ProgressCardDiscarded',
  'ProgressCardStolen',
]

/** Which progress card the event is about. Undefined: no card, or the server keeps it secret from me. */
function cardOf({ type, payload }: SeenEvent): string | undefined {
  const { card_type: card } = payload as Payload
  return CARD_EVENTS.includes(type) && card ? card : undefined
}

/** The card that was chosen in the log to be looked at: by which line, and whose it is, if that says something. */
type Looked = { seq: number; card: string; seat?: number; how?: 'played' | 'shown' | 'drawn' }

function lookedAt(event: SeenEvent, card: string): Looked {
  const how = ({ ProgressCardPlayed: 'played', VpCardRevealed: 'shown', ProgressCardDrawn: 'drawn' } as const)[
    event.type as 'ProgressCardPlayed'
  ]
  return { seq: event.seq, card, how, seat: how && seatOf(event) }
}

const LOOKED = 'looked-card'
/** The name of a card in a line, which shows the whole card. */
type Looking = { looked: number | null; onLook: (card: Looked) => void }

/** What the log shows. */
export const logged = (events: SeenEvent[]) => events.filter((event) => hasText(event.type) && !isEmpty(event))

type Props = { onShow: (place: string) => void }
/** For which line the emojis are open. */
type Picking = { picking: string | null; onPick: (key: string | null) => void }

/** The window of what has happened in the game, with the emojis on it. What people write is not in it. */
export function LogWindow({ view, onShow }: Props & { view: View }) {
  const { t } = useTranslation()
  const [looked, setLooked] = useState<Looked | null>(null)
  const beside = useRef<HTMLDivElement>(null)

  // The name keeps the focus, or gets it back from the card that goes away.
  const close = () => {
    if (beside.current?.contains(document.activeElement))
      document.querySelector<HTMLElement>(`[data-window="log"] [aria-expanded="true"][data-show-card]`)?.focus()
    setLooked(null)
  }
  const look = (card: Looked) => (card.seq === looked?.seq ? close() : setLooked(card))

  // Escape closes the card first, and only the next one the log. So it has to come before the game's own.
  useEffect(() => {
    if (!looked) return
    const key = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      close()
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  })

  return (
    <>
      <section className="table-talk panel" aria-label={t('log.title')} data-table data-window="log">
        <WindowHead title={t('log.title')} />
        <Log view={view} messages={false} onShow={onShow} looked={looked?.seq ?? null} onLook={look} />
      </section>
      {/* Always there, so that a screen reader says what appears in it. */}
      <div className="looked" id={LOOKED} role="status" ref={beside}>
        {looked && (
          <>
            {/* A tap on the card takes it away too. For the keyboard there are the ✕, Escape and the name. */}
            <div role="presentation" onClick={close}>
              <WholeCard type={looked.card} seat={looked.seat} how={looked.how} />
            </div>
            <button className="round" aria-label={t('game.close')} data-close-card onClick={close}>
              ✕
            </button>
          </>
        )}
      </div>
    </>
  )
}

/** The events of the game, or else only what people wrote. */
export function Log({
  view,
  messages,
  onShow,
  looked,
  onLook,
}: Props & { view: View; messages: boolean } & Partial<Looking>) {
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
          <NoteLine
            key={line.kind === 'talk' ? `talk ${line.id}` : `${line.kind} ${line.seat} ${line.seq}`}
            note={line}
            view={view}
            picking={picking}
            onPick={setPicking}
          />
        ) : (
          <Line
            key={line.seq}
            event={line}
            onShow={onShow}
            picking={picking}
            onPick={setPicking}
            looked={looked ?? null}
            onLook={onLook}
          />
        ),
      )}
    </ol>
  )
}

/** The messages, or the events and that an AI bot has gone away or come back between them. */
function useLines(events: SeenEvent[], messages: boolean): (SeenEvent | Note)[] {
  const notes = useGame((state) => state.notes)
  const talk = useSettings((settings) => settings.talk)
  const me = useGame((state) => state.seat)
  return useMemo(() => {
    if (messages) return notes.filter((note) => note.kind === 'talk' && (talk || note.seat === me))
    const first = events[0]?.seq ?? 0
    const between = notes.filter((note) => note.kind !== 'talk' && note.seq >= first)
    // Sorting keeps the order of lines with the same number: first the event, then what happened after it.
    return [...logged(events), ...between].sort((a, b) => a.seq - b.seq)
  }, [events, notes, talk, me, messages])
}

function NoteLine({ note, view, picking, onPick }: { note: Note; view: View } & Picking) {
  const { t } = useTranslation()
  const players = useGame((state) => state.players)
  const { me } = view
  if (note.kind !== 'talk')
    return (
      <li className="event" data-note={note.kind}>
        <b>{nameOf(players, note.seat)}:</b> {t(`ai.${note.kind}_log`)}
      </li>
    )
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

function Line({
  event,
  onShow,
  picking,
  onPick,
  looked,
  onLook,
}: { event: SeenEvent } & Props & Picking & { looked: number | null; onLook?: Looking['onLook'] }) {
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
  const card = onLook && cardOf(event)
  const cardButton =
    card &&
    ((cardName: string) => (
      <button
        className="card-name"
        data-show-card={card}
        aria-expanded={looked === event.seq}
        aria-controls={LOOKED}
        onClick={(click) => {
          click.stopPropagation()
          onLook(lookedAt(event, card))
        }}
      >
        {cardName}
      </button>
    ))
  const content = (
    <>
      {seat !== undefined && name(seat)} {text(event, cardButton || undefined)}
    </>
  )
  const place = placeOf(event)
  const key = reactionKey('event', event.seq)
  const pin = (
    <span className="pin" aria-hidden>
      ⌖
    </span>
  )
  return (
    <li className={`line${seat === undefined ? ' event' : ''}`} data-event={type}>
      {place && !cardButton && (
        <button data-place={place} onClick={() => onShow(place)}>
          {content}
          {pin}
        </button>
      )}
      {/* A button cannot stand in a button: the sign for the place gets one of its own then. */}
      {place && cardButton && (
        <span className="text" role="presentation" onClick={() => onShow(place)}>
          <span id={`line-${event.seq}`}>{content}</span>
          <button className="pin-only" data-place={place} aria-labelledby={`line-${event.seq}`}>
            {pin}
          </button>
        </span>
      )}
      {!place && <span className="text">{content}</span>}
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

const MARK = '\u0000' // where the name of a card stands in the sentence

/** `button` makes something of the name of a progress card, which then has to be in the sentence. */
function useText(): (event: SeenEvent, button?: (name: string) => ReactNode) => ReactNode {
  const { t } = useTranslation()
  const cardName = useCardName()
  const players = useGame((state) => state.players)
  return (event, button) => {
    const { type } = event
    const payload = payloadOf(event)
    const { with_seat, from_seat, target, card_type: card, track, terrain, give, receive, cards, resource } = payload
    const other = with_seat ?? target ?? from_seat
    let what = t('log:a_card') // people who are not involved do not learn which card was stolen
    if (card)
      what = type === 'CardStolen' || type === 'ShortageApplied' ? cardName(card as Card) : t(`names:card.${card}`)
    let sentence = t(`log:${type}`, {
      ...payload,
      card: button ? MARK : what,
      other: typeof other === 'number' ? nameOf(players, other) : '',
      track: track && t(`names:track.${track}`),
      terrain: terrain && t(`names:terrain.${terrain}`),
    })
    // What I draw, put back or lose has no name in its sentence, so it stands behind it.
    if (button && !sentence.includes(MARK)) sentence += t('log:card_named', { card: MARK })
    const [before = '', after] = sentence.split(MARK)
    // The quotation marks or the colon around the name go to the next line together with it.
    const [open = '', close = ''] = after === undefined ? [] : [/\S*$/.exec(before)?.[0], /^\S*/.exec(after)?.[0]]
    return (
      <>
        {before.slice(0, before.length - open.length)}
        {after !== undefined && (
          <span className="named">
            {open}
            {button?.(t(`names:card.${card}`))}
            {close}
          </span>
        )}
        {after?.slice(close.length)} {give && <Amount cards={give} />}
        {give && receive && '→ '}
        {receive && <Amount cards={receive} />}
        {cards && <Amount cards={cards} />}
        {type === 'FreeResourceChosen' && resource && <Amount cards={{ [resource]: 1 }} />}
      </>
    )
  }
}
