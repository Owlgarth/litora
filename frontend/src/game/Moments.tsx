import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { View } from '../api/types'
import { Art, type ArtName } from '../art/Art'
import { CardIcon, Die, EventIcon, type EventFace } from '../art/icons'
import { pace } from '../settings'
import { closeCard, closeMoment, diceLanded, useGame } from '../store/game'
import { AttackBox, AttackWaits } from './AttackBox'
import { isMine, type CardMoment, type DiceMoment, type NoteMoment } from './moment'
import { CardList, nameOf, total, useCardName, seatPaint } from './parts'
import { WholeCard } from './WholeCard'

const TUMBLE = 1050 // ms until all dice lie still
// Times for reading, in ms. They do not depend on the speed of the animations.
// A progress card: `card` to find it and see the picture, and `letter` for each letter of its name and its text.
const READ = { mine: 2800, others: 2000, trade: 1900, note: 2600, card: 3000, letter: 60 }

export function Moments({ view }: { view: View }) {
  return (
    <>
      <ProgressCards me={view.me.seat} />
      <NextMoment view={view} />
    </>
  )
}

/** The first of the moments that wait. If a tab is open, nothing may cover it: then the space above it is used. */
function NextMoment({ view }: { view: View }) {
  const { moments, drawer } = useGame()
  const beside = drawer !== null
  const moment = beside ? moments.find(({ kind }) => kind !== 'attack') : moments[0]
  if (!moment) return beside && moments.length ? <AttackWaits /> : null
  if (moment.kind === 'dice') return <DiceBox key={moment.id} moment={moment} view={view} beside={beside} />
  if (moment.kind === 'attack') return <AttackBox key={moment.id} moment={moment} />
  // Cards are never among the moments: they have their own place.
  if (moment.kind === 'card') return null
  return <Note key={moment.id} moment={moment} view={view} beside={beside} />
}

// --- Progress cards. They stay to be read, and nothing waits for them. ---

/** Two places: the cards that came to me near my things, and those that somebody plays or shows across the screen. */
function ProgressCards({ me }: { me: number }) {
  const cards = useGame((state) => state.cards)
  // Dice or an attack over the whole screen: nobody can read now, so the time stands still.
  const covered = useGame(
    ({ drawer, moments }) => drawer === null && moments.some(({ kind }) => kind === 'dice' || kind === 'attack'),
  )
  const place = (mine: boolean) => (
    <div className={mine ? 'received' : 'played'} role="status">
      {cards
        .filter((moment) => isMine(moment, me) === mine)
        .map((moment) => (
          <PlayedCard key={moment.id} moment={moment} covered={covered} mine={mine} />
        ))}
    </div>
  )
  return (
    <div className="announced">
      {place(false)}
      {place(true)}
    </div>
  )
}

/** A tap takes it away early. */
function PlayedCard({ moment, covered, mine }: { moment: CardMoment; covered: boolean; mine: boolean }) {
  const { t } = useTranslation()
  const { id, seat, card, how } = moment
  const letters = t(`names:card.${card}`).length + t(`cards:${card}`).length
  const left = useRef(READ.card + READ.letter * letters)
  useEffect(() => {
    if (covered) return
    const since = performance.now()
    const end = window.setTimeout(() => closeCard(id), left.current)
    return () => {
      window.clearTimeout(end)
      left.current -= performance.now() - since
    }
  }, [covered, id])
  return (
    // The frame of another player's card has their colour.
    <button data-moment="card" style={mine ? undefined : seatPaint(seat)} onClick={() => closeCard(id)}>
      <WholeCard type={card} seat={seat} how={how} />
    </button>
  )
}

// --- The dice ---

/** How to turn the cube so that this number is in front, and where each number sits on the cube. */
const TURN = [
  [0, 0],
  [0, -90],
  [-90, 0],
  [90, 0],
  [0, 90],
  [0, 180],
] as const
const FACE = ['rotateY(0)', 'rotateY(90deg)', 'rotateX(90deg)', 'rotateX(-90deg)', 'rotateY(-90deg)', 'rotateY(180deg)']
const EVENTS: EventFace[] = ['ship', 'ship', 'ship', 'science', 'trade', 'politics']
const THROW = [
  { from: -190, lean: -9, delay: 0 },
  { from: 60, lean: 6, delay: 90 },
  { from: 230, lean: 12, delay: 180 },
] as const

function Cube({ look, n, place }: { look: 'omen' | 'plain' | 'event'; n: number; place: 0 | 1 | 2 }) {
  const [x, y] = TURN[n - 1] ?? TURN[0]
  const { from, lean, delay } = THROW[place]
  const style = {
    '--x': `${x}deg`,
    '--y': `${y}deg`,
    '--from': `${from}px`,
    '--lean': `${lean}deg`,
    '--delay': `${delay}ms`,
  } as CSSProperties
  return (
    <div className="die" style={style}>
      <div className="shadow" />
      <div className="drop">
        <div className="tilt">
          <div className="cube">
            {EVENTS.map((event, i) => (
              <span key={FACE[i]} className={look} style={{ transform: `${FACE[i]} translateZ(calc(39 * var(--u)))` }}>
                {look === 'event' ? (
                  <EventIcon event={event} size={52} />
                ) : (
                  <Die n={i + 1} omen={look === 'omen'} size={70} bare />
                )}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

function DiceBox({ moment, view, beside }: { moment: DiceMoment; view: View; beside: boolean }) {
  const { t } = useTranslation()
  const players = useGame((state) => state.players)
  const [landed, setLanded] = useState(() => pace(TUMBLE) === 0)
  const { roll, id } = moment
  const mine = roll.seat === view.me.seat
  useEffect(() => {
    const next = landed
      ? window.setTimeout(() => closeMoment(id), mine ? READ.mine : READ.others)
      : window.setTimeout(land, pace(TUMBLE))
    return () => window.clearTimeout(next)
  }, [landed, mine, id])
  function land() {
    setLanded(true)
    diceLanded()
  }
  const next = landed ? () => closeMoment(id) : land
  const title = (
    <h2>
      <i style={seatPaint(roll.seat)} />
      {mine ? t('dice.you_roll') : t('dice.rolls', { name: nameOf(players, roll.seat) })}
    </h2>
  )
  if (beside) {
    return (
      <button className={`beside panel dicebox${landed ? ' landed' : ''}`} data-moment="dice" onClick={next}>
        <div>
          {title}
          <span className="small-dice">
            <Die n={landed ? roll.marked : 1} omen />
            <Die n={landed ? roll.plain : 1} />
            <EventIcon event={landed ? roll.event : 'ship'} size={30} />
          </span>
        </div>
        <div className="outcome" role="status">
          {landed && <Outcome moment={moment} view={view} />}
        </div>
      </button>
    )
  }
  return (
    <button className="veil" data-moment="dice" onClick={next}>
      <section className={`dicebox panel${landed ? ' landed' : ''}`}>
        {title}
        <div className="tray">
          <Cube look="omen" n={roll.marked} place={0} />
          <Cube look="plain" n={roll.plain} place={1} />
          <Cube look="event" n={EVENTS.indexOf(roll.event) + 1} place={2} />
        </div>
        <div className="outcome" role="status">
          {landed && <Outcome moment={moment} view={view} />}
        </div>
      </section>
    </button>
  )
}

function Outcome({ moment, view }: { moment: DiceMoment; view: View }) {
  const { t } = useTranslation()
  const { roll, gains, drawn, raiders } = moment
  const { attacks, length } = view.barbarians
  const sum = roll.marked + roll.plain
  const gate = roll.event === 'ship' ? null : t(`names:track.${roll.event}`)
  let brings: ReactNode = <p>{t('dice.nothing')}</p>
  if (total(gains))
    brings = (
      <p className="gains">
        <CardList cards={gains} size={24} />
      </p>
    )
  else if (sum === 7 && attacks) brings = <p>{t('dice.seven')}</p>
  let means = ''
  if (gate) means = t(drawn ? 'dice.gate_drawn' : 'dice.gate', { track: gate })
  else if (raiders !== null)
    means = raiders < length ? t('dice.raiders', { position: raiders, length }) : t('dice.raiders_attack')
  return (
    <>
      <strong>
        <b>{sum}</b>
      </strong>
      <div>
        {brings}
        <p className="omen">
          <EventIcon event={roll.event} />
          {means}
        </p>
      </div>
      {drawn && (
        <figure>
          <Art name={drawn as ArtName} />
          <figcaption>{t(`names:card.${drawn}`)}</figcaption>
        </figure>
      )}
    </>
  )
}

// --- Notes. They never stop a tap. ---

function Note({ moment, view, beside }: { moment: NoteMoment; view: View; beside: boolean }) {
  const { id } = moment
  const trade = moment.kind === 'trade'
  useEffect(() => {
    const end = window.setTimeout(() => closeMoment(id), trade ? READ.trade : READ.note)
    return () => window.clearTimeout(end)
  }, [trade, id])
  return (
    <div
      className={`trade-done panel${trade ? '' : ' notice'}${beside ? ' high' : ''}`}
      data-moment={moment.kind}
      role="status"
    >
      <NoteText moment={moment} me={view.me.seat} />
    </div>
  )
}

function NoteText({ moment, me }: { moment: NoteMoment; me: number }) {
  const { t } = useTranslation()
  const cardName = useCardName()
  const players = useGame((state) => state.players)
  switch (moment.kind) {
    case 'trade':
      return (
        <>
          <div>
            <small>{t('trade.give')}</small>
            <span className="deal-cards">
              <CardList cards={moment.gave} size={34} />
            </span>
          </div>
          <div>
            <em>⇄</em>
            <small>{moment.seat === null ? t('trade.bank') : nameOf(players, moment.seat)}</small>
          </div>
          <div>
            <small>{t('trade.get')}</small>
            <span className="deal-cards">
              <CardList cards={moment.got} size={34} />
            </span>
          </div>
        </>
      )
    case 'stolen': {
      const mine = moment.to === me
      const name = nameOf(players, mine ? moment.from : moment.to)
      return (
        <div>
          <small>{t(mine ? 'note.you_steal' : 'note.steals_from_you', { name })}</small>
          <span className="deal-cards">
            <CardIcon card={moment.card} size={40} />
          </span>
          <small>{cardName(moment.card)}</small>
        </div>
      )
    }
    case 'shortage':
      return (
        <>
          <CardIcon card={moment.card} size={40} />
          <small>{t('note.shortage', { card: cardName(moment.card) })}</small>
        </>
      )
  }
}
