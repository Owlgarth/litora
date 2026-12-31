// Everything that is mine, at the bottom: my progress cards at the left, one row with my cards in the middle, then the
// trade, and at the right the button that goes on.
import { Children, useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { View } from '../api/types'
import { Art, type ArtName } from '../art/Art'
import { CardIcon, Die, Glyph, type Card } from '../art/icons'
import type { GlyphName } from '../art/glyphs'
import { useSettings } from '../settings'
import { openDrawer, refuseOffers, send, toggleTrade, useGame, type Tab } from '../store/game'
import { deckOf } from './CardsView'
import { HintButton } from './Hint'
import { useKeys } from './keys'
import { possibleNow, type Now } from './now'
import { useOffers } from './offers'
import { CARDS, nameOf, Price, RESOURCES, total, useCardName } from './parts'
import { Shortcuts } from './Shortcuts'

type Props = {
  view: View
  /** Something else has to be answered first. */
  busy: boolean
  /** A question about the map. It lies above my cards, so that they never move. */
  children: ReactNode
  /** Ends the question, if that is allowed. */
  onCancel?: () => void
}

export function Bottom({ view, busy, children, onCancel }: Props) {
  const now = busy ? [] : possibleNow(view)
  const asks = Children.toArray(children).length > 0
  useKeys(now, busy, asks)
  return (
    <footer>
      <div className="corner">
        <Fan view={view} busy={busy} />
        <Shortcuts view={view} now={now} />
      </div>
      <div className="desk">
        {asks && <div className="asks panel">{children}</div>}
        <Hand view={view} />
      </div>
      <div className="side">
        <Deals view={view} busy={busy} />
        <GoOn view={view} busy={busy} now={now} asks={asks} onCancel={onCancel} />
      </div>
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

/** The trade, and the two switches that say No to offers for me. */
function Deals({ view, busy }: { view: View; busy: boolean }) {
  const { t } = useTranslation()
  const { drawer, side, refusing } = useGame()
  const { refuseUnpayable, change } = useSettings()
  const { seat } = view.me
  const waiting = useOffers(view).filter((offer) => offer.seat !== seat && !offer.accepted.includes(seat)).length
  const open = drawer?.tab === 'trade' && !side // under a window at the side, it is not to be seen
  return (
    <div className="deals">
      <HintButton
        className="trade-button panel"
        name={t('tab.trade')}
        about={
          <>
            {t('help.trade')}
            {waiting > 0 && <b>{t('now.waiting', { count: waiting })}</b>}
            <small>{t('now.key', { key: 'T' })}</small>
          </>
        }
        data-tab="trade"
        aria-keyshortcuts="t"
        aria-expanded={open}
        disabled={busy}
        onClick={toggleTrade}
      >
        <Glyph name="exchange" size={30} />
        <b>{t('tab.trade')}</b>
        {waiting > 0 && <sup>{waiting}</sup>}
      </HintButton>
      <Switch
        on={refusing}
        symbol="no_offers"
        name={t('now.refuse')}
        about={t('now.refuse_about')}
        onClick={() => refuseOffers(!refusing)}
        data-refuse="all"
      />
      <Switch
        on={refuseUnpayable}
        symbol="no_cards"
        name={t('now.refuse_poor')}
        about={t('now.refuse_poor_about')}
        onClick={() => change({ refuseUnpayable: !refuseUnpayable })}
        data-refuse="poor"
      />
    </div>
  )
}

type SwitchProps = {
  on: boolean
  symbol: GlyphName
  name: string
  about: string
  onClick: () => void
  'data-refuse': string
}

/** A small button that stays on. A tick at its corner says so, not only its colour. */
function Switch({ on, symbol, name, about, ...button }: SwitchProps) {
  const { t } = useTranslation()
  return (
    <HintButton
      className="switch panel"
      name={name}
      about={
        <>
          {about}
          <b>{t(on ? 'now.on' : 'now.off')}</b>
        </>
      }
      aria-pressed={on}
      {...button}
    >
      <Glyph name={symbol} size={30} />
      {on && <i aria-hidden>✓</i>}
    </HintButton>
  )
}

type GoOnProps = { view: View; busy: boolean; now: Now[]; asks: boolean; onCancel?: () => void }
/** What is easy to forget. Each one has its own place above "End turn". */
const REMINDERS = ['activate_knight', 'promote_knight', 'move_ship']

function GoOn({ view, busy, now, asks, onCancel }: GoOnProps) {
  const { t } = useTranslation()
  const { sending, players } = useGame()
  const { phase, active } = view.meta
  const { can_roll: canRoll, can_end_turn: canEnd, end_turn_blockers: blockers } = view.legal
  const setup = phase.startsWith('SETUP')
  const mine = active === view.me.seat && !setup && phase !== 'GAME_OVER'
  const command = phase === 'TURN_START' ? 'roll_dice' : 'end_turn'
  // Whose turn it is stands on the cards of the players, so here a symbol is enough. The words are in its box.
  let quiet: { symbol: GlyphName; name: string } = {
    symbol: 'hourglass',
    name: t('now.others', { name: nameOf(players, active) }),
  }
  if (phase === 'GAME_OVER') quiet = { symbol: 'laurel', name: t('task.game_over') }
  else if (active === view.me.seat) quiet = { symbol: 'settlement', name: t('now.setup') }
  return (
    <div className="go">
      {!asks && (
        <div className="reminders">
          {now
            .filter(({ id }) => REMINDERS.includes(id))
            .map(({ id, art, text, price, run, command: sent }) => (
              <HintButton
                key={id}
                className={`reminder panel ${id}`}
                name={t(text)}
                about={price ? <Price cost={price} hand={view.me.hand} have /> : t('build.free')}
                data-now={sent}
                disabled={sending !== null}
                onClick={run}
              >
                <Glyph name={art} size={32} />
              </HintButton>
            ))}
        </div>
      )}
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
        </button>
      )}
      {!mine && !(asks && onCancel) && (
        <HintButton
          className="end calm"
          name={quiet.name}
          about={active !== view.me.seat && view.legal.trade ? t('now.others_trade') : undefined}
          aria-disabled
        >
          <Glyph name={quiet.symbol} size={46} />
        </HintButton>
      )}
    </div>
  )
}

/** What the window of everything shows. Trade and my progress cards have windows of their own. */
const TABS: { tab: Tab; symbol: ArtName }[] = [
  { tab: 'build', symbol: 'overview' },
  { tab: 'wardens', symbol: 'shield' },
  { tab: 'improve', symbol: 'levels' },
  { tab: 'info', symbol: 'costs' },
]

/** The parts of that window, at its top. */
export function Tabs({ tab }: { tab: Tab }) {
  const { t } = useTranslation()
  return (
    <nav aria-label={t('now.window')}>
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
