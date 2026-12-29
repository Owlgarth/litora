import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { OpenDecision, View } from '../api/types'
import type { Card } from '../art/icons'
import { answer, useGame } from '../store/game'
import { CardPicker, CARDS, nameOf, RESOURCES, seatColor, total, type Pile } from './parts'

/** Decisions that are answered with cards. All others are answered on the map. */
const SHEETS = ['discard_cards', 'choose_free_resource', 'choose_gold_resources']
export const sheetOf = (view: View) => view.legal.decisions.slice(0, 1).find(({ kind }) => SHEETS.includes(kind))

type Props = { decision: OpenDecision; view: View; hidden: boolean; onLook: () => void }

/** Give it the ID of the decision as `key`. While it is hidden, it stays there and keeps the choice. */
export function DecisionSheet({ decision, view, hidden, onLook }: Props) {
  const { t } = useTranslation()
  const { sending, players } = useGame()
  const [cards, setCards] = useState<Pile>({})
  const { kind, payload } = decision
  const { me } = view
  const count = Number(payload.count ?? 1)
  const chosen = total(cards)

  const discard = kind === 'discard_cards'
  const from: Pile = discard ? me.hand : view.bank.cards
  const shown = discard ? CARDS : RESOURCES
  const text = discard ? `decide.discard_${String(payload.reason)}` : `decide.${kind}`
  const values = { count, have: total(me.hand), limit: view.players[me.seat]?.hand_limit }

  const finish = () => {
    if (discard) answer({ cards })
    else if (kind === 'choose_gold_resources') answer({ resources: cards })
    else answer({ resource: (Object.keys(cards) as Card[])[0] ?? null })
  }
  const others = [...new Set(view.pending.map((entry) => entry.seat))].filter((seat) => seat !== me.seat)
  return (
    <section className="drawer" data-decision={kind} hidden={hidden}>
      <h2>{t(`task.${kind}`)}</h2>
      <div className="discard">
        <p>{t(text, values)}</p>
        <CardPicker
          cards={shown.map((card) => ({ card, max: from[card] ?? 0 }))}
          value={cards}
          limit={count}
          onChange={setCards}
        />
        <div className="row">
          <button onClick={onLook}>{t('decide.look')}</button>
          {kind === 'choose_free_resource' && (
            <button disabled={sending !== null} onClick={() => answer({ resource: null })}>
              {t('decide.nothing')}
            </button>
          )}
          <p>
            {others.map((seat) => (
              <span key={seat} className="chip">
                <i style={{ background: seatColor(seat) }} />
                {t('decide.is_choosing', { name: nameOf(players, seat) })}
              </span>
            ))}
          </p>
          <button
            className="main"
            data-action="resolve_decision"
            disabled={chosen !== count || sending !== null}
            onClick={finish}
          >
            {chosen === count ? t('decide.done') : t('decide.chosen', { chosen, count })}
          </button>
        </div>
      </div>
    </section>
  )
}

/** While I look at the map: the way back to the sheet. */
export function BackToSheet({ decision, onBack }: { decision: OpenDecision; onBack: () => void }) {
  const { t } = useTranslation()
  return (
    <section className="ask">
      <p>
        <b>{t(`task.${decision.kind}`)}</b>
      </p>
      <button className="main" onClick={onBack}>
        {t('game.go_on')}
      </button>
    </section>
  )
}
