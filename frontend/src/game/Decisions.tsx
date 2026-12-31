import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { OpenDecision, View } from '../api/types'
import { Art } from '../art/Art'
import type { Card } from '../art/icons'
import { answer, useGame } from '../store/game'
import { ProgressCard } from './CardsView'
import { HelpMark, topicOfDecision } from './Help'
import {
  CardPicker,
  CARDS,
  COMMODITIES,
  nameOf,
  RESOURCES,
  total,
  TRACKS,
  useCardName,
  type Pile,
  seatPaint,
} from './parts'

/** Decisions that are answered with cards. All others are answered on the map. */
const CARDS_SHEETS = [
  ...['discard_cards', 'choose_free_resource', 'choose_gold_resources'],
  ...['pick_cards_from_hand', 'give_commodity', 'give_cards'],
]
const SHEETS = [...CARDS_SHEETS, 'choose_progress_deck', 'discard_progress_cards', 'pick_progress_card']
export const sheetOf = (view: View) => view.legal.decisions.slice(0, 1).find(({ kind }) => SHEETS.includes(kind))

type Props = { decision: OpenDecision; view: View; hidden: boolean; onLook: () => void }

/** Give it the ID of the decision as `key`. While it is hidden, it stays there and keeps the choice. */
export function DecisionSheet({ decision, view, hidden, onLook }: Props) {
  const { t } = useTranslation()
  const { kind } = decision
  return (
    <section className="drawer panel" data-decision={kind} hidden={hidden}>
      <h2>
        {t(`task.${kind}`)} <HelpMark topic={topicOfDecision(kind)} />
      </h2>
      <div className="discard">
        {CARDS_SHEETS.includes(kind) && <ChooseCards decision={decision} view={view} onLook={onLook} />}
        {kind === 'pick_progress_card' && <PickProgressCard decision={decision} view={view} onLook={onLook} />}
        {kind === 'discard_progress_cards' && <PutBack decision={decision} view={view} onLook={onLook} />}
        {kind === 'choose_progress_deck' && <ChooseDeck decision={decision} view={view} onLook={onLook} />}
      </div>
    </section>
  )
}

type Inside = Omit<Props, 'hidden'>

/** The way to the map, and who else has to choose. */
function Others({ view, onLook }: { view: View; onLook: () => void }) {
  const { t } = useTranslation()
  const players = useGame((state) => state.players)
  const others = [...new Set(view.pending.map((entry) => entry.seat))].filter((seat) => seat !== view.me.seat)
  return (
    <>
      <button onClick={onLook}>{t('decide.look')}</button>
      <p>
        {others.map((seat) => (
          <span key={seat} className="chip">
            <i style={seatPaint(seat)} />
            {t('decide.is_choosing', { name: nameOf(players, seat) })}
          </span>
        ))}
      </p>
    </>
  )
}

/** I see the progress cards of somebody else, and may take one. */
function PickProgressCard({ decision, view, onLook }: Inside) {
  const { t } = useTranslation()
  const { players, sending } = useGame()
  const { target, revealed_cards: cards } = decision.payload as {
    target: number
    revealed_cards: { card_id: string; card_type: string }[]
  }
  return (
    <>
      <p>{t('decide.pick_progress_card', { name: nameOf(players, target) })}</p>
      <div className="tiles">
        {cards.map(({ card_id: id, card_type: type }) => (
          <ProgressCard key={id} type={type}>
            <button
              className="main"
              data-action="resolve_decision"
              disabled={sending !== null}
              onClick={() => answer({ card_id: id })}
            >
              {t('decide.take')}
            </button>
          </ProgressCard>
        ))}
      </div>
      <div className="row">
        <Others view={view} onLook={onLook} />
        <button disabled={sending !== null} onClick={() => answer({ card_id: null })}>
          {t('decide.nothing')}
        </button>
      </div>
    </>
  )
}

/** Too many progress cards: choose which ones go back. */
function PutBack({ decision, view, onLook }: Inside) {
  const { t } = useTranslation()
  const sending = useGame((state) => state.sending)
  const [chosen, setChosen] = useState<string[]>([])
  const count = Number(decision.payload.count)
  const complete = chosen.length === count
  return (
    <>
      <p>{t('decide.discard_progress_cards', { count })}</p>
      <div className="tiles">
        {view.me.progress.map(({ card_id: id, card_type: type }) => {
          const on = chosen.includes(id)
          return (
            <ProgressCard key={id} type={type}>
              <button
                data-choose={id}
                aria-pressed={on}
                disabled={complete && !on}
                onClick={() => setChosen(on ? chosen.filter((one) => one !== id) : [...chosen, id])}
              >
                {t('card.discard')}
              </button>
            </ProgressCard>
          )
        })}
      </div>
      <div className="row">
        <Others view={view} onLook={onLook} />
        <button
          className="main"
          data-action="resolve_decision"
          disabled={!complete || sending !== null}
          onClick={() => answer({ card_ids: chosen })}
        >
          {complete ? t('decide.done') : t('decide.chosen', { chosen: chosen.length, count })}
        </button>
      </div>
    </>
  )
}

function ChooseDeck({ decision, view, onLook }: Inside) {
  const { t } = useTranslation()
  const sending = useGame((state) => state.sending)
  const full = decision.payload.non_empty_decks as string[]
  return (
    <>
      <p>{t('decide.choose_progress_deck')}</p>
      <div className="tiles">
        {TRACKS.map((track) => (
          <button
            key={track}
            className="tile"
            data-action="resolve_decision"
            disabled={!full.includes(track) || sending !== null}
            onClick={() => answer({ track })}
          >
            <Art name={track} />
            <b>{t(`names:track.${track}`)}</b>
            <small>{t('decide.cards_left', { count: view.bank.decks[track] ?? 0 })}</small>
          </button>
        ))}
      </div>
      <div className="row">
        <Others view={view} onLook={onLook} />
      </div>
    </>
  )
}

function ChooseCards({ decision, view, onLook }: Inside) {
  const { t } = useTranslation()
  const cardName = useCardName()
  const { players, sending } = useGame()
  const [cards, setCards] = useState<Pile>({})
  const { kind, payload } = decision
  const { me } = view
  const count = Number(payload.count ?? 1)
  const chosen = total(cards)

  const text = kind === 'discard_cards' ? `decide.discard_${String(payload.reason)}` : `decide.${kind}`
  const other = Number(payload.target ?? payload.to ?? view.meta.active)
  const values = {
    count,
    have: total(me.hand),
    limit: view.players[me.seat]?.hand_limit,
    name: nameOf(players, other),
    card: payload.offered_resource ? cardName(payload.offered_resource as Card) : '',
  }
  /** Which card types there are to choose from, and how many of each. */
  const choice = (): [Card[], Pile] => {
    switch (kind) {
      case 'choose_free_resource':
      case 'choose_gold_resources':
        return [RESOURCES, view.bank.cards]
      case 'pick_cards_from_hand':
        return [CARDS, payload.revealed_hand as Pile]
      case 'give_commodity':
        return [COMMODITIES, me.hand]
      default:
        return [CARDS, me.hand]
    }
  }
  const [shown, from] = choice()
  const finish = () => {
    const only = (Object.keys(cards) as Card[])[0] ?? null
    if (kind === 'choose_free_resource') answer({ resource: only })
    else if (kind === 'choose_gold_resources') answer({ resources: cards })
    else if (kind === 'give_commodity') answer({ commodity: only })
    else answer({ cards })
  }
  return (
    <>
      <p>{t(text, values)}</p>
      <CardPicker
        cards={shown.map((card) => ({ card, max: from[card] ?? 0 }))}
        value={cards}
        limit={count}
        onChange={setCards}
      />
      <div className="row">
        <Others view={view} onLook={onLook} />
        {kind === 'choose_free_resource' && (
          <button disabled={sending !== null} onClick={() => answer({ resource: null })}>
            {t('decide.nothing')}
          </button>
        )}
        <button
          className="main"
          data-action="resolve_decision"
          disabled={chosen !== count || sending !== null}
          onClick={finish}
        >
          {chosen === count ? t('decide.done') : t('decide.chosen', { chosen, count })}
        </button>
      </div>
    </>
  )
}

/** While I look at the map: the way back to the sheet. */
export function BackToSheet({ decision, onBack }: { decision: OpenDecision; onBack: () => void }) {
  const { t } = useTranslation()
  return (
    <section className="ask panel">
      <p>
        <b>{t(`task.${decision.kind}`)}</b>
      </p>
      <button className="main" onClick={onBack}>
        {t('game.go_on')}
      </button>
    </section>
  )
}

/** The Bandit or the Corsair has moved. Now, in a window of its own: who loses a card? */
export function StealWindow({ decision, view }: { decision: OpenDecision; view: View }) {
  const { t } = useTranslation()
  const { players, sending } = useGame()
  const title = t('ask.choose_steal_victim')
  return (
    <div className="veil still">
      <section
        className="attack window panel"
        role="dialog"
        aria-modal
        aria-label={title}
        data-decision={decision.kind}
      >
        <h2>
          {title} <HelpMark topic="seven" />
        </h2>
        <div className="victims">
          {(decision.payload.candidates as number[]).map((seat) => (
            <button
              key={seat}
              className="main"
              data-action="resolve_decision"
              disabled={sending !== null}
              onClick={() => answer({ seat })}
            >
              <i className="dot-seat" style={seatPaint(seat)} />
              <b>{t('ask.steal_from', { name: nameOf(players, seat) })}</b>
              <small>{t('game.cards', { count: view.players[seat]?.hand_count ?? 0 })}</small>
            </button>
          ))}
        </div>
      </section>
    </div>
  )
}
