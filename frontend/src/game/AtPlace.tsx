// Small boxes that open on the map, right at the place they are about. The board puts them there.
import { useTranslation } from 'react-i18next'
import { run, send, setMode, useGame } from '../store/game'
import type { View } from '../api/types'
import type { Ghost } from '../board/FlatBoard'
import { cancel } from './AskBar'
import { IDLE } from './mode'
import { Price, PRICES } from './parts'
import type { Question } from './question'
import type { Offer } from './quick'

/** A place was chosen: is it the right one, or which of two things goes there? */
export function AskHere({ question, chosen }: { question: Question; chosen: string }) {
  const { t } = useTranslation()
  const choices = question.choices?.(chosen) ?? []
  const text = question.chosenText && (choices.length > 0 || !question.choices) ? t(question.chosenText) : ''
  return (
    <section className="ask here" aria-label={text || t(question.text, { ...question.values })}>
      {text && (
        <p>
          <b>{text}</b>
        </p>
      )}
      {choices.map((choice) => (
        <button key={choice.text} className="main" data-action="choice" onClick={() => run(choice.step)}>
          {t(choice.text, { ...choice.values })}
        </button>
      ))}
      {!choices.length && (
        <button className="main" data-action="confirm" onClick={() => run(question.pick(chosen))}>
          {t('ask.here')}
        </button>
      )}
      <button data-action="cancel" onClick={() => cancel(question)}>
        {t('ask.cancel')}
      </button>
    </section>
  )
}

type Props = { view: View; offers: Offer[]; onHint: (ghost: Ghost['kind'] | null) => void }

/** What can be built in a place that was tapped, with its price. */
export function BuildHere({ view, offers, onHint }: Props) {
  const { t } = useTranslation()
  const sending = useGame((state) => state.sending)
  return (
    <section className="ask here" aria-label={t('tab.build')} data-build-here>
      {offers.map(({ what, text, ghost, affordable, command }) => (
        <button
          key={what}
          className={affordable ? 'main' : ''}
          data-action={`here_${what}`}
          aria-disabled={!affordable}
          disabled={sending !== null}
          onPointerEnter={() => onHint(ghost)}
          onPointerLeave={() => onHint(null)}
          onClick={() => affordable && send(command)}
        >
          <b>{t(text)}</b>
          <Price cost={PRICES[what]} hand={view.me.hand} />
          {!affordable && <small className="why">{t('build.why_cards')}</small>}
        </button>
      ))}
      <button className="round" aria-label={t('ask.cancel')} onClick={() => setMode(IDLE)}>
        ✕
      </button>
    </section>
  )
}
