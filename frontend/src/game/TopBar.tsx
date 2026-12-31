import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { View } from '../api/types'
import type { GlyphName } from '../art/glyphs'
import { Die, EventIcon, Glyph } from '../art/icons'
import { openDrawer, useGame } from '../store/game'
import { Clock, watchedSeat } from './Clock'
import { nameOf, total } from './parts'

const LONG = 5 // seconds, then the time is shown too
const NEAR = 1 // step before the coast
const LONG_TEXT = 18 // letters; more need smaller ones

/** What concerns everybody: whose turn it is, how much time is left, the last roll, and the Raiders. */
export function Top({ view }: { view: View }) {
  const { t } = useTranslation()
  const { online, problem, game } = useGame()
  const { meta, legal, me } = view
  const { text, busy } = useTask(view)
  const blocker = legal.end_turn_blockers[0]
  let why = ''
  if (!online) why = t('game.reconnecting')
  else if (problem) why = t(`errors:${problem.code}`)
  else if (blocker) why = t(`blocker.${blocker}`)
  const mine = meta.active === me.seat && meta.phase !== 'GAME_OVER'
  return (
    <header className={`panel${mine || legal.decisions.length ? ' mine' : ''}`}>
      <div className="task" role="status">
        <b data-task className={text.length > LONG_TEXT ? 'long' : ''}>
          {text}
          {busy && <Thinking key={meta.seq} />}
        </b>
        <small className={why && 'why'}>{why || t('game.turn', { turn: meta.turn })}</small>
      </div>
      <Clock seat={watchedSeat(view)} view={view} large />
      {meta.dice && (
        <div className="dice">
          <Die n={meta.dice.marked} omen size={36} />
          <Die n={meta.dice.plain} size={36} />
          <b title={t('stats.last')}>{total({ ...meta.dice, event: 0 })}</b>
          <i title={meta.dice.event ? t(`names:dice.${meta.dice.event}`) : ''}>
            {meta.dice.event && <EventIcon event={meta.dice.event} size={34} />}
          </i>
        </div>
      )}
      <Raiders view={view} />
      {game?.is_test && <b className="test-mark">{t('test.mark')}</b>}
    </header>
  )
}

/** The fleet of the Raiders on its way to the island, their strength before it and our defence behind it. */
function Raiders({ view }: { view: View }) {
  const { t } = useTranslation()
  const { position, length, strength, defence } = view.barbarians
  const steps = length - position
  const safe = defence >= strength
  const words = [
    t('raiders.steps', { count: steps }),
    t('raiders.theirs', { strength }),
    t('raiders.ours', { defence }),
    t(safe ? 'raiders.holding' : 'raiders.losing'),
  ]
  return (
    <section
      className={`raiders${steps <= NEAR ? ' near' : ''}`}
      role="img"
      title={words.join('\n')}
      aria-label={words.join('. ')}
      data-raiders
    >
      <b className="force" data-strength={strength}>
        <Glyph name="swords" size={24} />
        {strength}
      </b>
      <div className="way">
        {Array.from({ length: length + 1 }, (_, i) => (
          <i key={i} className={i < position ? 'done' : ''} style={{ left: `${(100 * i) / length}%` }} />
        ))}
        <span style={{ left: `${(100 * position) / length}%` }}>
          <Glyph name="raiders" size={36} />
        </span>
      </div>
      {/* A broken shield says it without color too: the Raiders would win. */}
      <b className={`force ${safe ? 'good' : 'bad'}`} data-defence={defence}>
        <Glyph name={safe ? 'shield' : 'breach'} size={24} />
        {defence}
      </b>
    </section>
  )
}

type ToolsProps = {
  /** What is open at the right side of the map. */
  side: Side | null
  /** How many lines are new since the log was closed. */
  news: number
  /** How many of the others' messages are new. They count more than events. */
  messages: number
  onMenu: () => void
  onSide: (side: Side) => void
  onWhole: () => void
  children: ReactNode
}
export type Side = 'log' | 'dice'

/** Small buttons for what is needed rarely. */
export function Tools({ side, news, messages, onMenu, onSide, onWhole, children }: ToolsProps) {
  const { t } = useTranslation()
  const drawer = useGame((state) => state.drawer)
  const overview = drawer !== null && drawer.tab !== 'trade' && drawer.tab !== 'cards'
  const tool = (symbol: GlyphName, label: string, onClick: () => void, more: object) => (
    <button aria-label={label} title={label} onClick={onClick} {...more}>
      <Glyph name={symbol} size={28} />
      {symbol === 'log' && (messages > 0 || news > 0) && (
        <sup className={messages ? 'spoken' : ''}>{messages || news}</sup>
      )}
    </button>
  )
  return (
    <div className="tools panel">
      {tool('overview', t('now.overview'), () => openDrawer(overview ? null : { tab: 'build' }), {
        'data-everything': true,
        'aria-pressed': overview,
      })}
      {tool('log', t('log.title'), () => onSide('log'), { 'data-log': true, 'aria-pressed': side === 'log' })}
      {tool('dice', t('stats.open'), () => onSide('dice'), { 'data-stats': true, 'aria-pressed': side === 'dice' })}
      {tool('whole', t('board.recenter'), onWhole, {})}
      {children}
      {tool('menu', t('menu.title'), onMenu, { 'data-menu': true })}
    </div>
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
