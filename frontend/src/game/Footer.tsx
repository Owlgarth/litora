import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { View } from '../api/types'
import { CardIcon, Die, NAV, type Card } from '../art/icons'
import { openDrawer, send, useGame, type Tab } from '../store/game'
import { CARDS, useCardName } from './parts'
import { waitingOffers } from './Trade'

const TABS: Tab[] = ['cards', 'build', 'wardens', 'improve', 'trade', 'info']

export function Footer({ view, busy }: { view: View; busy: boolean }) {
  const { t } = useTranslation()
  const drawer = useGame((state) => state.drawer)
  const sending = useGame((state) => state.sending)
  const { hand } = view.me
  const { can_roll: canRoll, can_end_turn: canEnd } = view.legal
  const blocker = view.legal.end_turn_blockers[0]
  const { phase, active } = view.meta
  // Before the first turn and in the turns of others there is nothing to end. The space stays, so that nothing moves.
  const mine = active === view.me.seat && !['SETUP_R1', 'SETUP_R2', 'GAME_OVER'].includes(phase)
  const command = phase === 'TURN_START' ? 'roll_dice' : 'end_turn'
  return (
    <footer>
      <ul className="hand" aria-label={t('game.your_cards')}>
        {CARDS.map((card) => (
          <Slot key={card} card={card} count={hand[card] ?? 0} />
        ))}
      </ul>
      <nav aria-label={t('game.actions')}>
        {TABS.map((tab) => (
          <button
            key={tab}
            data-tab={tab}
            aria-expanded={drawer?.tab === tab}
            disabled={busy}
            onClick={() => openDrawer(drawer?.tab === tab ? null : { tab })}
          >
            {NAV[tab]}
            <small>{t(`tab.${tab}`)}</small>
            <Mark tab={tab} view={view} />
          </button>
        ))}
      </nav>
      {mine ? (
        <button
          className={`main end${canRoll && !busy ? ' call' : ''}`}
          data-action={command}
          title={blocker && t(`blocker.${blocker}`)}
          disabled={busy || sending !== null || !(canRoll || canEnd)}
          onClick={() => {
            openDrawer(null) // first, because bots wait as long as a trade table is open
            send({ kind: command })
          }}
        >
          {command === 'roll_dice' && (
            <span className="pair" aria-hidden>
              <Die n={5} omen size={30} />
              <Die n={3} size={30} />
            </span>
          )}
          {t(command === 'roll_dice' ? 'game.roll' : 'game.end_turn')}
        </button>
      ) : (
        <span className="end" />
      )}
    </footer>
  )
}

/** A dot: something can be done in this tab. */
function Mark({ tab, view }: { tab: Tab; view: View }) {
  const { t } = useTranslation()
  const waiting = tab === 'trade' ? waitingOffers(view) : 0
  if (waiting) return <sup>{waiting}</sup>
  return possible(tab, view) && <sup className="dot" title={t('game.possible')} />
}

type Places = { affordable: boolean } & ({ edges: string[] } | { vertices: string[] })
const anyPlace = (entries: Places[]) =>
  entries.some((entry) => entry.affordable && ('edges' in entry ? entry.edges : entry.vertices).length)

/** Whether the server offers something in this tab. */
function possible(tab: Tab, { legal }: View): boolean {
  const { build, knights, improve } = legal
  switch (tab) {
    case 'cards':
      return legal.playable_cards.length > 0
    case 'build':
      return Boolean(build) && anyPlace(Object.values(build ?? {}))
    case 'wardens': {
      if (!knights) return false
      const { recruit, activate, promote, move, displace, chase_robber, chase_pirate } = knights
      const acting = [...Object.keys(move), ...Object.keys(displace), ...chase_robber, ...chase_pirate]
      return acting.length > 0 || anyPlace([recruit, activate, promote])
    }
    case 'improve':
      return Object.values(improve ?? {}).some((entry) => entry.allowed && entry.affordable)
    default:
      return false
  }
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
    <li className={count ? '' : 'none'} data-slot={card} data-count={count}>
      <CardIcon card={card} />
      <b key={count}>{count}</b>
      <small>{cardName(card)}</small>
      {change && (
        <em className={change.by > 0 ? 'more' : 'less'}>{change.by > 0 ? `+${change.by}` : `−${-change.by}`}</em>
      )}
    </li>
  )
}
