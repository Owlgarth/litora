import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { View } from '../api/types'
import type { GlyphName } from '../art/glyphs'
import { Die, EventIcon, Glyph } from '../art/icons'
import { openDrawer, useGame } from '../store/game'
import { nameOf, total } from './parts'

const NEAR = 1 // step before the coast

/** What concerns everybody: the last roll and the Raiders. Below it, what I have to do or to know, if anything. */
export function Top({ view }: { view: View }) {
  const { t } = useTranslation()
  const { online, problem, game } = useGame()
  const { meta, legal } = view
  const { text, shown } = useTask(view)
  const blocker = legal.end_turn_blockers[0]
  let why = ''
  if (!online) why = t('game.reconnecting')
  else if (problem) why = t(`errors:${problem.code}`)
  else if (blocker) why = t(`blocker.${blocker}`)
  return (
    <>
      <header className="panel">
        <div className="dice">
          {meta.dice ? (
            <>
              <Die n={meta.dice.marked} omen size={36} />
              <Die n={meta.dice.plain} size={36} />
              <b title={t('stats.last')}>{total({ ...meta.dice, event: 0 })}</b>
              <i title={meta.dice.event ? t(`names:dice.${meta.dice.event}`) : ''}>
                {meta.dice.event && <EventIcon event={meta.dice.event} size={34} />}
              </i>
            </>
          ) : (
            // Nothing is rolled yet: the dice keep their place, so that nothing beside them moves.
            <>
              <s />
              <s />
              <b />
              <i />
            </>
          )}
        </div>
        <Raiders view={view} />
        {game?.is_test && <b className="test-mark">{t('test.mark')}</b>}
      </header>
      {/* Always there, so that screen readers hear what changes. Without anything to see, it takes no room. */}
      <div className={`notice${shown || why ? ' panel' : ''}`} role="status">
        <b data-task className={shown ? '' : 'sr-only'}>
          {text}
        </b>
        {why && <small>{why}</small>}
      </div>
    </>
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

/** What the game is at. `shown`: it asks more of me than to roll or to act, so it has to be read. */
function useTask({ meta, legal, pending, me }: View): { text: string; shown: boolean } {
  const { t } = useTranslation()
  const players = useGame((state) => state.players)
  const mine = legal.decisions[0]
  const others = [...new Set(pending.map((entry) => entry.seat))].filter((seat) => seat !== me.seat)
  if (meta.phase === 'GAME_OVER') return { text: t('task.game_over'), shown: true }
  if (mine) return { text: t(`task.${mine.kind}`), shown: true }
  // Whose turn it is stands on the cards of the players. Here it is only for screen readers.
  if (meta.active !== me.seat) {
    const name = nameOf(players, meta.active)
    return { text: t('task.others_turn', { name }), shown: false }
  }
  if (others.length) {
    const names = others.map((seat) => nameOf(players, seat)).join(', ')
    return { text: t('task.waiting_for', { names }), shown: true }
  }
  if (legal.setup) return { text: t('task.setup'), shown: true }
  return { text: t(legal.can_roll ? 'task.roll' : 'task.act'), shown: false }
}
