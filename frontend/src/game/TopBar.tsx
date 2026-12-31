import { useTranslation } from 'react-i18next'
import type { View } from '../api/types'
import type { GlyphName } from '../art/glyphs'
import { Die, EventIcon, Glyph } from '../art/icons'
import { openSide, useGame, type Side } from '../store/game'
import { HelpMark } from './Help'
import { HintButton } from './Hint'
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
          <HelpMark topic="dice" />
        </div>
        <Raiders view={view} />
        <HelpMark topic="raiders" />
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
  /** How many of the others' messages are new since their window was closed. */
  messages: number
}

/** The small buttons at the top right. Each opens a window at the right side, and always stands at the same place. */
export function Tools({ side, news, messages }: ToolsProps) {
  const { t } = useTranslation()
  const tool = (opens: Side, symbol: GlyphName | null, name: string, more: object, count = 0) => (
    <HintButton
      name={name}
      aria-pressed={side === opens}
      onClick={() => openSide(side === opens ? null : opens)}
      {...more}
    >
      {symbol ? <Glyph name={symbol} size={28} /> : <b className="question">?</b>}
      {/* What people write counts more than what happens: gold. */}
      {count > 0 && <sup className={opens === 'talk' ? 'spoken' : ''}>{count}</sup>}
    </HintButton>
  )
  return (
    <nav className="tools panel">
      {tool('log', 'log', t('log.title'), { 'data-log': true }, news)}
      {tool(
        'talk',
        'talk',
        t('table.messages'),
        { 'data-messages': true, about: messages > 0 && t('lobby:talk.new', { count: messages }) },
        messages,
      )}
      {tool('dice', 'dice', t('stats.title'), { 'data-stats': true, about: t('stats.open') })}
      {tool('info', 'info', t('about.title'), { 'data-info': true })}
      {tool('help', null, t('rules:title'), { 'data-rules': true })}
      {tool('menu', 'menu', t('menu.title'), { 'data-menu': true })}
    </nav>
  )
}

/** What the game is at. `shown`: it asks more of me than to roll or to act, so it has to be read. */
function useTask({ meta, legal, pending, me }: View): { text: string; shown: boolean } {
  const { t } = useTranslation()
  const players = useGame((state) => state.players)
  const mine = legal.decisions[0]
  const thinking = players.find((player) => player.thinking)
  const others = [...new Set(pending.map((entry) => entry.seat))].filter((seat) => seat !== me.seat)
  if (meta.phase === 'GAME_OVER') return { text: t('task.game_over'), shown: true }
  if (mine) return { text: t(`task.${mine.kind}`), shown: true }
  // Whose turn it is stands on the cards of the players. Here it is only for screen readers.
  if (meta.active !== me.seat) {
    const name = thinking?.name ?? nameOf(players, meta.active)
    return { text: t(thinking ? 'task.thinks' : 'task.others_turn', { name }), shown: false }
  }
  if (others.length) {
    const names = others.map((seat) => nameOf(players, seat)).join(', ')
    return { text: t('task.waiting_for', { names }), shown: true }
  }
  if (legal.setup) return { text: t('task.setup'), shown: true }
  return { text: t(legal.can_roll ? 'task.roll' : 'task.act'), shown: false }
}
