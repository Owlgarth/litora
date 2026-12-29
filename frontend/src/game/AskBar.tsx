import { useTranslation } from 'react-i18next'
import type { View } from '../api/types'
import { choose, run, setMode, useGame } from '../store/game'
import { IDLE } from './mode'
import { nameOf, seatColor } from './parts'
import type { Choice, Question } from './question'

/** One step back: first the chosen place, then the whole question. */
export function cancel(question: Question | null) {
  if (useGame.getState().chosen) choose(null)
  else if (question && !question.forced) setMode(IDLE)
}

/** The question over the map, with everything that can be answered without a place. */
export function AskBar({ question, view }: { question: Question; view: View }) {
  const { t } = useTranslation()
  const chosen = useGame((state) => state.chosen)
  const choices = chosen ? (question.choices?.(chosen) ?? []) : []
  return (
    <section className="ask" aria-label={t('ask.label')}>
      <p>
        <b>{t((choices.length && question.chosenText) || question.text, { ...question.values })}</b>
      </p>
      {choices.map((choice) => (
        <ChoiceButton key={choice.seat ?? choice.text} choice={choice} view={view} main />
      ))}
      {chosen && !choices.length && (
        <button className="main" data-action="confirm" onClick={() => run(question.pick(chosen))}>
          {t('ask.here')}
        </button>
      )}
      {!chosen &&
        question.extra?.map((choice) => <ChoiceButton key={choice.seat ?? choice.text} choice={choice} view={view} />)}
      {(chosen || !question.forced) && (
        <button data-action="cancel" onClick={() => cancel(question)}>
          {t('ask.cancel')}
        </button>
      )}
    </section>
  )
}

function ChoiceButton({ choice, view, main }: { choice: Choice; view: View; main?: boolean }) {
  const { t } = useTranslation()
  const players = useGame((state) => state.players)
  const { seat } = choice
  const name = seat === undefined ? undefined : nameOf(players, seat)
  return (
    <button className={main ? 'main' : ''} data-action="choice" onClick={() => run(choice.step)}>
      {seat !== undefined && <i className="dot-seat" style={{ background: seatColor(seat) }} />}
      {t(choice.text, { name, ...choice.values })}
      {seat !== undefined && <small>{t('game.cards', { count: view.players[seat]?.hand_count ?? 0 })}</small>}
    </button>
  )
}
