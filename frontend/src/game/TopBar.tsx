import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { View } from '../api/types'
import { Bars, Die, EventIcon } from '../art/icons'
import { useGame } from '../store/game'
import { Clock, watchedSeat } from './Clock'
import { nameOf } from './parts'

const LONG = 5 // seconds, then the time is shown too
const NEAR = 1 // step before the coast

type Props = {
  view: View
  onMenu: () => void
  /** What is open at the right side of the map. */
  side: Side | null
  /** How many lines are new since the log was closed. */
  news: number
  onSide: (side: Side) => void
}
export type Side = 'log' | 'dice'

export function TopBar({ view, onMenu, side, news, onSide }: Props) {
  const { t } = useTranslation()
  const { online, problem, game } = useGame()
  const { meta, legal, barbarians } = view
  const { text, busy } = useTask(view)
  const { position, length, strength, defence } = barbarians
  const blocker = legal.end_turn_blockers[0]
  let why = ''
  if (!online) why = t('game.reconnecting')
  else if (problem) why = t(`errors:${problem.code}`)
  else if (blocker) why = t(`blocker.${blocker}`)
  return (
    <header>
      <button className="round" data-menu aria-label={t('menu.title')} title={t('menu.title')} onClick={onMenu}>
        ☰
      </button>
      <div className="task" role="status">
        <b data-task>
          {text}
          {busy && <Thinking key={meta.seq} />}
        </b>
        <small className={why && 'why'}>{why || t('game.turn', { turn: meta.turn })}</small>
      </div>
      <Clock seat={watchedSeat(view)} view={view} large />
      {game?.is_test && <b className="test-mark">{t('test.mark')}</b>}
      {meta.dice && (
        <div className="dice">
          <Die n={meta.dice.marked} omen />
          <Die n={meta.dice.plain} />
          <i title={meta.dice.event ? t(`names:dice.${meta.dice.event}`) : ''}>
            {meta.dice.event && <EventIcon event={meta.dice.event} />}
          </i>
        </div>
      )}
      <div
        className={`raiders${length - position <= NEAR ? ' near' : ''}`}
        role="img"
        aria-label={t('raiders.position', { position, length })}
        title={t('raiders.explain')}
      >
        <span>
          {Array.from({ length }, (_, i) => (
            <i key={i} className={i < position ? 'on' : ''} />
          ))}
        </span>
        <small>
          {t('raiders.strength')} <b>{strength}</b> {t('raiders.defence')}{' '}
          <b className={defence >= strength ? 'good' : 'bad'}>{defence}</b>
        </small>
      </div>
      <button
        className="round"
        data-stats
        aria-pressed={side === 'dice'}
        aria-label={t('stats.open')}
        title={t('stats.open')}
        onClick={() => onSide('dice')}
      >
        <Bars />
      </button>
      <button data-log aria-pressed={side === 'log'} onClick={() => onSide('log')}>
        {t('log.title')}
        {news > 0 && <sup>{news}</sup>}
      </button>
    </header>
  )
}

/** What I can do now, and whether the game waits for somebody else. */
function useTask({ meta, legal, pending, me }: View): { text: string; busy: boolean } {
  const { t } = useTranslation()
  const players = useGame((state) => state.players)
  const mine = legal.decisions[0]
  const others = [...new Set(pending.map((entry) => entry.seat))].filter((seat) => seat !== me.seat)
  if (meta.phase === 'GAME_OVER') return { text: t('task.game_over'), busy: false }
  if (mine) return { text: t(`task.${mine.kind}`), busy: false }
  if (others.length) {
    const names = others.map((seat) => nameOf(players, seat)).join(', ')
    return { text: t('task.waiting_for', { names }), busy: true }
  }
  if (meta.active !== me.seat)
    return { text: t('task.others_turn', { name: nameOf(players, meta.active) }), busy: true }
  if (legal.setup) return { text: t('task.setup'), busy: false }
  return { text: t(legal.can_roll ? 'task.roll' : 'task.act'), busy: false }
}

function Thinking() {
  const { t } = useTranslation()
  const [count, setCount] = useState(0)
  useEffect(() => {
    const clock = window.setInterval(() => setCount((seconds) => seconds + 1), 1000)
    return () => window.clearInterval(clock)
  }, [])
  return (
    <span className="thinking" role="img" aria-label={t('game.thinking')}>
      <i />
      <i />
      <i />
      {count >= LONG && <small>{t('game.seconds', { count })}</small>}
    </span>
  )
}
