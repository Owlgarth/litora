// Everything that is mine, in one block at the bottom: my progress cards, what I can buy, my hand, and the button that
// goes on.
import { Children, useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { View } from '../api/types'
import { Art, type ArtName } from '../art/Art'
import { CardIcon, Die, Glyph, type Card } from '../art/icons'
import { openDrawer, refuseOffers, send, useGame, type Tab } from '../store/game'
import { deckOf } from './CardsView'
import { Commands } from './Commands'
import { possibleNow, type Now } from './now'
import { CARDS, nameOf, RESOURCES, total, useCardName } from './parts'

type Props = {
  view: View
  /** Something else has to be answered first. */
  busy: boolean
  /** A question about the map. It takes the place of the bar, so that it never covers the map. */
  children: ReactNode
  /** Ends the question, if that is allowed. */
  onCancel?: () => void
}

export function Bottom({ view, busy, children, onCancel }: Props) {
  const now = busy ? [] : possibleNow(view)
  const asks = Children.toArray(children).length > 0
  return (
    <footer>
      <Fan view={view} busy={busy} />
      <div className="desk">
        {asks ? <div className="bar panel asks">{children}</div> : <Commands view={view} now={now} busy={busy} />}
        <Hand view={view} />
      </div>
      <GoOn view={view} busy={busy} now={now} asks={asks} onCancel={onCancel} />
    </footer>
  )
}

/** My progress cards. A tap opens them with their text. */
function Fan({ view, busy }: { view: View; busy: boolean }) {
  const { t } = useTranslation()
  const open = useGame((state) => state.drawer?.tab === 'cards')
  const { progress } = view.me
  const press = () => openDrawer(open ? null : { tab: 'cards' })
  const playable = new Set(view.legal.playable_cards.map((card) => card.card_id))
  return (
    <div className="fan">
      {progress.map(({ card_id: id, card_type: type }) => (
        <button
          key={id}
          className={`mini ${deckOf(type)}${playable.has(id) ? ' on' : ''}`}
          data-tab="cards"
          aria-expanded={open}
          disabled={busy}
          title={t(`names:card.${type}`)}
          onClick={press}
        >
          <Art name={type as ArtName} />
          <b>{t(`names:card.${type}`)}</b>
        </button>
      ))}
      {!progress.length && (
        <button className="mini none" data-tab="cards" aria-expanded={open} disabled={busy} onClick={press}>
          <Glyph name="progress" size={40} />
          <b>{t('now.progress')}</b>
        </button>
      )}
    </div>
  )
}

function Hand({ view }: { view: View }) {
  const { t } = useTranslation()
  const { hand, seat } = view.me
  const limit = view.players[seat]?.hand_limit ?? 0
  const count = total(hand)
  return (
    <div className="hand panel">
      <ul aria-label={t('game.your_cards')}>
        {CARDS.map((card) => (
          <Slot key={card} card={card} count={hand[card] ?? 0} />
        ))}
      </ul>
      <p className={count > limit ? 'over' : ''}>
        <b>{t('game.cards', { count })}</b>
        <small>{t('now.safe', { limit })}</small>
      </p>
    </div>
  )
}

type GoOnProps = { view: View; busy: boolean; now: Now[]; asks: boolean; onCancel?: () => void }
/** What can be done without a button in the bar. It is easy to forget, so it stands right above "End turn". */
const REMINDERS = ['activate_knight', 'promote_knight', 'move_ship']

function GoOn({ view, busy, now, asks, onCancel }: GoOnProps) {
  const { t } = useTranslation()
  const { sending, players, refusing } = useGame()
  const { phase, active } = view.meta
  const { can_roll: canRoll, can_end_turn: canEnd, end_turn_blockers: blockers } = view.legal
  const setup = phase.startsWith('SETUP')
  const mine = active === view.me.seat && !setup && phase !== 'GAME_OVER'
  const command = phase === 'TURN_START' ? 'roll_dice' : 'end_turn'
  let quiet = t('now.others', { name: nameOf(players, active) })
  if (phase === 'GAME_OVER') quiet = t('task.game_over')
  else if (active === view.me.seat) quiet = t('now.setup')
  const playing = !setup && phase !== 'GAME_OVER'
  return (
    <div className="go">
      {/* In my own turn, people can make offers too. But then there is little space, so it is only there if it is on. */}
      {playing && !asks && (refusing || !mine) && (
        <button className="reminder panel" data-refuse aria-pressed={refusing} onClick={() => refuseOffers(!refusing)}>
          <Glyph name="trade" size={24} />
          {t(refusing ? 'now.refusing' : 'now.refuse')}
        </button>
      )}
      {!asks &&
        now
          .filter(({ id }) => REMINDERS.includes(id))
          .map(({ id, art, text, run, command: sent }) => (
            <button key={id} className="reminder panel" data-now={sent} disabled={sending !== null} onClick={run}>
              <Glyph name={art} size={24} />
              {t(text)}
            </button>
          ))}
      {asks && onCancel && (
        <button className="end calm" data-action="cancel" onClick={onCancel}>
          {t('ask.cancel')}
        </button>
      )}
      {mine && !(asks && onCancel) && (
        <button
          className={`main end${canRoll && !busy ? ' call' : ''}`}
          data-action={command}
          title={blockers[0] && t(`blocker.${blockers[0]}`)}
          disabled={busy || sending !== null || !(canRoll || canEnd)}
          onClick={() => {
            openDrawer(null) // first, because bots wait as long as a trade table is open
            send({ kind: command })
          }}
        >
          {command === 'roll_dice' && (
            <span className="pair" aria-hidden>
              <Die n={5} omen size={36} />
              <Die n={3} size={36} />
            </span>
          )}
          {t(command === 'roll_dice' ? 'game.roll' : 'game.end_turn')}
          {command === 'end_turn' && now.length > 0 && <small>{t('now.still', { count: now.length })}</small>}
        </button>
      )}
      {!mine && !(asks && onCancel) && (
        <p className="end calm">
          {quiet}
          {active !== view.me.seat && view.legal.trade && <small>{t('now.others_trade')}</small>}
        </p>
      )}
    </div>
  )
}

/** What "Overview" shows. Trade and my progress cards have buttons of their own. */
const TABS: { tab: Tab; symbol: ArtName }[] = [
  { tab: 'build', symbol: 'overview' },
  { tab: 'wardens', symbol: 'shield' },
  { tab: 'improve', symbol: 'levels' },
  { tab: 'info', symbol: 'costs' },
]

/** The parts of the overview, at the top of its window. */
export function Tabs({ tab }: { tab: Tab }) {
  const { t } = useTranslation()
  return (
    <nav aria-label={t('now.overview')}>
      {TABS.map(({ tab: name, symbol }) => (
        <button key={name} data-tab={name} aria-pressed={tab === name} onClick={() => openDrawer({ tab: name })}>
          <Glyph name={symbol} size={22} />
          {t(`tab.${name}`)}
        </button>
      ))}
    </nav>
  )
}

/** One card type of my hand. A change stays visible for a moment. */
function Slot({ card, count }: { card: Card; count: number }) {
  const cardName = useCardName()
  const [before, setBefore] = useState(count)
  const [change, setChange] = useState<{ by: number } | null>(null)
  if (count !== before) {
    setBefore(count)
    setChange({ by: count - before })
  }
  useEffect(() => {
    if (!change) return
    const end = window.setTimeout(() => setChange(null), 1500)
    return () => window.clearTimeout(end)
  }, [change])
  return (
    <li
      className={`${count ? '' : 'none'}${RESOURCES.includes(card) ? '' : ' goods'}`}
      data-slot={card}
      data-count={count}
    >
      <CardIcon card={card} size={38} />
      <b key={count}>{count}</b>
      <small>{cardName(card)}</small>
      {change && (
        <em className={change.by > 0 ? 'more' : 'less'}>{change.by > 0 ? `+${change.by}` : `−${-change.by}`}</em>
      )}
    </li>
  )
}
