import { useTranslation } from 'react-i18next'
import type { Command, View } from '../api/types'
import type { BoardMap } from '../board/geometry'
import type { GlyphName } from '../art/glyphs'
import { Seal } from '../art/icons'
import { choose, run, send, setMode, useGame } from '../store/game'
import { HelpMark, topicOfQuestion } from './Help'
import { IDLE, type Mode } from './mode'
import { Price, PRICES, type Pile } from './parts'
import type { Choice, Question } from './question'

/** One step back: first the chosen place, then the whole question. */
export function cancel(question: Question | null) {
  const { chosen, mode } = useGame.getState()
  if (chosen) choose(null)
  else if (!question?.forced && mode !== IDLE) setMode(IDLE)
}

const BUILT = { knight: 'recruit', city_wall: 'rampart' } as const
const PLACED = { knight: 'recruit', robber: 'bandit', pirate: 'corsair', mark: 'compass' } as const
/** The symbol for what the question is about. */
function symbolOf({ ghost }: Question, mode: Mode): GlyphName {
  if (mode.kind === 'build') return mode.what in BUILT ? BUILT[mode.what as keyof typeof BUILT] : (mode.what as 'road')
  if (mode.kind === 'card') return mode.card.card_type as GlyphName
  if (mode.kind === 'capital') return mode.track
  return ghost in PLACED ? PLACED[ghost as keyof typeof PLACED] : (ghost as 'road')
}

/** The question about the map, with everything that can be answered without a place. The rest is asked at the place. */
export function AskBar({ question, view }: { question: Question; view: View }) {
  const { t } = useTranslation()
  const mode = useGame((state) => state.mode)
  const values = { ...question.values, track: question.track && t(`names:track.${question.track}`) }
  return (
    <section className="ask" aria-label={t('ask.label')}>
      <Seal name={symbolOf(question, mode)} color="#2c4a54" size={46} />
      <p>
        <b>{t(question.text, values)}</b>
        {mode.kind === 'build' && <small>{t(`help.${mode.what}`)}</small>}
      </p>
      {question.extra?.map((choice, i) => (
        <ChoiceButton key={i} choice={choice} />
      ))}
      <HelpMark topic={topicOfQuestion(view, mode)} />
    </section>
  )
}

function ChoiceButton({ choice }: { choice: Choice }) {
  const { t } = useTranslation()
  return (
    <button data-action="choice" onClick={() => run(choice.step)}>
      {t(choice.text, { ...choice.values })}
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
      <Seal name="recruit" color="#2c4a54" size={46} />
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
      <HelpMark topic="wardens" />
    </section>
  )
}
