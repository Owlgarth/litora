import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { View } from '../api/types'
import { CardIcon, NAV, type Card } from '../art/icons'
import { openDrawer, send, useGame, type Tab } from '../store/game'
import { CARDS, useCardName } from './parts'
import { waitingOffers } from './Trade'

const TABS: Tab[] = ['build', 'trade', 'info']

export function Footer({ view, busy }: { view: View; busy: boolean }) {
  const { t } = useTranslation()
  const drawer = useGame((state) => state.drawer)
  const sending = useGame((state) => state.sending)
  const { hand } = view.me
  const { can_roll: canRoll, can_end_turn: canEnd } = view.legal
  const command = view.meta.phase === 'TURN_START' && view.meta.active === view.me.seat ? 'roll_dice' : 'end_turn'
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
      <button
        className={`main end${canRoll && !busy ? ' call' : ''}`}
        data-action={command}
        disabled={busy || sending !== null || !(canRoll || canEnd)}
        onClick={() => {
          openDrawer(null) // first, because bots wait as long as a trade table is open
          send({ kind: command })
        }}
      >
        {t(command === 'roll_dice' ? 'game.roll' : 'game.end_turn')}
      </button>
    </footer>
  )
}

/** A dot: something can be done in this tab. */
function Mark({ tab, view }: { tab: Tab; view: View }) {
  const { t } = useTranslation()
  const { build } = view.legal
  const waiting = tab === 'trade' ? waitingOffers(view) : 0
  if (waiting) return <sup>{waiting}</sup>
  const places = build ? Object.values(build).filter((entry) => entry.affordable) : []
  const possible = places.some((entry) => ('edges' in entry ? entry.edges : entry.vertices).length)
  return tab === 'build' && possible && <sup className="dot" title={t('game.possible')} />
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
