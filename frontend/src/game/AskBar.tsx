import { useTranslation } from 'react-i18next'
import type { Command, View } from '../api/types'
import type { BoardMap } from '../board/geometry'
import { choose, run, send, setMode, useGame } from '../store/game'
import { IDLE, type Mode } from './mode'
import { nameOf, Price, PRICES, seatColor, type Pile } from './parts'
import type { Choice, Question } from './question'

/** One step back: first the chosen place, then the whole question. */
export function cancel(question: Question | null) {
  const { chosen, mode } = useGame.getState()
  if (chosen) choose(null)
  else if (!question?.forced && mode !== IDLE) setMode(IDLE)
}

/** The question over the map, with everything that can be answered without a place. */
export function AskBar({ question, view }: { question: Question; view: View }) {
  const { t } = useTranslation()
  const chosen = useGame((state) => state.chosen)
  const values = { ...question.values, track: question.track && t(`names:track.${question.track}`) }
  const choices = chosen ? (question.choices?.(chosen) ?? []) : []
  return (
    <section className="ask" aria-label={t('ask.label')}>
      <p>
        <b>{t((choices.length && question.chosenText) || question.text, values)}</b>
      </p>
      {choices.map((choice) => (
        <ChoiceButton key={choice.seat ?? choice.text} choice={choice} view={view} main />
      ))}
      {chosen && !choices.length && (
        <button className="main" data-action="confirm" onClick={() => run(question.pick(chosen))}>
          {t('ask.here')}
        </button>
      )}
      {!chosen && question.extra?.map((choice, i) => <ChoiceButton key={i} choice={choice} view={view} />)}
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

type Act = { name: string; text: string; why: string | null; mode?: Mode; command?: Command; price?: Pile }

/** What the chosen Warden can do. A button that does nothing now says why. */
export function WardenBar({ view, map, at }: { view: View; map: BoardMap; at: string }) {
  const { t } = useTranslation()
  const sending = useGame((state) => state.sending)
  const warden = view.board.knights.find((knight) => knight.vertex === at)
  if (!warden) return null
  const { knights } = view.legal
  const { active, level, can_act: canAct } = warden
  const near = map.vertices.get(at)?.hexes ?? []

  const pay = (what: 'activate' | 'promote'): string | null => {
    if (!knights) return 'warden.not_your_turn'
    if (!knights[what].vertices.includes(at)) return `warden.why_${what}`
    return knights[what].affordable ? null : 'warden.too_expensive'
  }
  const act = (possible: boolean): string | null => {
    if (!knights) return 'warden.not_your_turn'
    if (!active) return 'warden.why_rests'
    if (!canAct) return 'warden.why_fresh'
    return possible ? null : 'warden.why_nowhere'
  }
  const chases = (['robber', 'pirate'] as const).flatMap((what): Act[] => {
    const hex = view.board[what]
    if (!hex || !near.includes(hex)) return []
    const why = act(knights?.[`chase_${what}`].includes(at) ?? false)
    return [{ name: `chase_${what}`, text: `warden.chase_${what}`, why, mode: { kind: 'chase', at, what } }]
  })
  const acts: Act[] = [
    ...(active
      ? []
      : [
          {
            name: 'activate',
            text: 'warden.activate',
            why: pay('activate'),
            command: { kind: 'activate_knight', vertex: at },
            price: PRICES.activate,
          },
        ]),
    {
      name: 'move',
      text: 'warden.move',
      why: act(Boolean(knights?.move[at]?.length || knights?.displace[at]?.length)),
      mode: { kind: 'warden_move', at },
    },
    ...chases,
    ...(level < 3
      ? [
          {
            name: 'promote',
            text: 'warden.promote',
            why: pay('promote'),
            command: { kind: 'promote_knight', vertex: at },
            price: PRICES.promote,
          },
        ]
      : []),
  ]
  return (
    <section className="ask" aria-label={t(`names:piece.knight_${level}`)}>
      <p>
        <b>{t(`names:piece.knight_${level}`)}</b>
        <small>{t(active ? 'warden.active' : 'warden.resting')}</small>
      </p>
      <div className="acts">
        {acts.map(({ name, text, why, mode, command, price }) => (
          <button
            key={name}
            data-action={`warden_${name}`}
            aria-disabled={why !== null}
            disabled={sending !== null}
            onClick={() => {
              if (why) return
              if (mode) setMode(mode)
              if (command) send(command)
            }}
          >
            <b>{t(text)}</b>
            {why && <small className="why">{t(why)}</small>}
            {price && !why && <Price cost={price} hand={view.me.hand} />}
          </button>
        ))}
      </div>
      <button data-action="cancel" onClick={() => setMode(IDLE)}>
        {t('ask.cancel')}
      </button>
    </section>
  )
}
