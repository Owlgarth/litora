// The explanations in the game: small question marks beside the things of the screen, and the window that they open. It
// has the same topics as the rulebook.
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import type { View } from '../api/types'
import { Glyph } from '../art/icons'
import type { BoardMap } from '../board/geometry'
import { NAMES, TOPICS, TopicBody, type TopicName } from '../rules/topics'
import { useSettings } from '../settings'
import { explain, useGame } from '../store/game'
import type { Mode } from './mode'
import { nameOf, WindowHead } from './parts'

/** Only while the setting is on. It stands beside something, never on it, so it takes no taps away. */
export function HelpMark({ topic }: { topic: TopicName }) {
  const { t } = useTranslation()
  const on = useSettings((settings) => settings.assistant)
  if (!on) return null
  const name = t('rules:explain', { topic: t(`rules:topic.${topic}.title`) })
  return (
    <button
      type="button"
      className="help-mark"
      data-help={topic}
      aria-label={name}
      title={name}
      onClick={(event) => {
        event.stopPropagation()
        explain(topic)
      }}
    >
      ?
    </button>
  )
}

const DECIDED: Record<string, TopicName> = {
  discard_cards: 'seven',
  choose_robber_or_pirate: 'seven',
  move_robber: 'seven',
  move_pirate: 'seven',
  choose_steal_victim: 'seven',
  choose_free_resource: 'improve',
  choose_gold_resources: 'islands',
  choose_pillaged_city: 'raiders',
  choose_progress_deck: 'raiders',
  relocate_displaced_knight: 'wardens',
  place_free_route: 'road',
}
/** All other decisions come from a progress card. */
export const topicOfDecision = (kind: string): TopicName => DECIDED[kind] ?? 'progress'

const BUILT: Record<string, TopicName> = {
  road: 'road',
  ship: 'ship',
  settlement: 'village',
  city: 'city',
  city_wall: 'rampart',
  knight: 'wardens',
  recruit: 'wardens',
}
export const topicOfPiece = (kind: string): TopicName => BUILT[kind] ?? 'costs'

/** What a question about the map belongs to. */
export function topicOfQuestion({ legal }: View, mode: Mode): TopicName {
  if (legal.decisions[0]) return topicOfDecision(legal.decisions[0].kind)
  if (legal.setup) return 'setup'
  if (mode.kind === 'build') return topicOfPiece(mode.what)
  if (mode.kind === 'move_ship') return 'ship'
  if (mode.kind === 'capital') return 'improve'
  return mode.kind === 'card' ? 'progress' : 'wardens'
}

/** What the player can do or waits for at this moment, and the topic that says more. */
function useNow({ meta, legal, pending, me }: View): { text: string; topic: TopicName } {
  if (meta.phase === 'GAME_OVER') return { text: 'over', topic: 'goal' }
  if (legal.decisions[0]) return { text: 'decide', topic: topicOfDecision(legal.decisions[0].kind) }
  if (pending.length) return { text: 'waiting', topic: 'turn' }
  if (meta.phase.startsWith('SETUP')) return { text: 'setup', topic: 'setup' }
  if (meta.active !== me.seat) return { text: 'others', topic: 'turn' }
  return legal.can_roll ? { text: 'roll', topic: 'dice' } : { text: 'act', topic: 'turn' }
}

const Topic = ({ name }: { name: TopicName }) => {
  const { t } = useTranslation()
  return (
    <button data-topic={name} onClick={() => explain(name)}>
      <Glyph name={TOPICS[name].symbol} size={22} />
      {t(`rules:topic.${name}.title`)}
    </button>
  )
}

/** One topic, or what is possible now and the list of all topics. */
export function HelpWindow({ view }: { view: View }) {
  const { t } = useTranslation()
  const topic = useGame((state) => state.topic)
  const { assistant, change } = useSettings()
  const now = useNow(view)
  return (
    <section
      key={topic}
      className="sheet help rules panel"
      aria-label={t('rules:title')}
      data-window="help"
      data-shown={topic ?? 'all'}
    >
      <WindowHead title={topic ? t(`rules:topic.${topic}.title`) : t('rules:title')} />
      {topic ? (
        <>
          <TopicBody topic={topic} />
          {'see' in TOPICS[topic] && (
            <>
              <h3>{t('rules:see')}</h3>
              <div className="topics">
                {(TOPICS[topic] as { see: TopicName[] }).see.map((name) => (
                  <Topic key={name} name={name} />
                ))}
              </div>
            </>
          )}
          <button data-topic="all" onClick={() => explain(null)}>
            {t('rules:back')}
          </button>
        </>
      ) : (
        <>
          <div className="right-now">
            <h3>{t('rules:now.title')}</h3>
            <p>{t(`rules:now.${now.text}`)}</p>
            <Topic name={now.topic} />
          </div>
          <div className="topics">
            {NAMES.map((name) => (
              <Topic key={name} name={name} />
            ))}
          </div>
          <label>
            <input
              type="checkbox"
              data-action="show_assistant"
              checked={assistant}
              onChange={(event) => change({ assistant: event.target.checked })}
            />
            {t('rules:assistant')}
          </label>
          {/* The game goes on in its own tab. */}
          <Link to="/rules" target="_blank">
            {t('rules:book')}
          </Link>
        </>
      )}
    </section>
  )
}

const ROLLS = 6 // of 36 for a 7. Each step away from it is 1 less

/** What stands at a place of the map that was tapped: its name, one sentence, and the way to more. */
export function WhatIsThis({ view, map, at }: { view: View; map: BoardMap; at: string }) {
  const { t } = useTranslation()
  const players = useGame((state) => state.players)
  const { hexes, buildings, knights, routes, robber } = view.board
  const tile = map.hexes.has(at) ? hexes.find(({ id }) => id === at) : undefined
  const piece =
    buildings.find(({ vertex }) => vertex === at) ??
    knights.find(({ vertex }) => vertex === at) ??
    routes.find(({ edge }) => edge === at)
  let title = ''
  let text = ''
  let topic: TopicName = 'map'
  if (tile) {
    const { terrain, number } = tile
    title = t(terrain ? `names:terrain.${terrain}` : 'names:board.undiscovered')
    if (number) title = t('rules:place.tile', { terrain: title, number })
    topic = terrain && terrain !== 'gold' ? 'harvest' : 'islands'
    if (!terrain) text = t('rules:place.hidden')
    else if (robber === at) text = t('rules:place.blocked')
    else if (number) text = t('rules:place.odds', { count: ROLLS - Math.abs(7 - number) })
    if (robber === at) topic = 'seven'
  } else if (piece) {
    const kind = 'level' in piece ? 'knight' : piece.kind
    const name = t(`names:piece.${'level' in piece ? `knight_${piece.level}` : kind}`)
    const mine = piece.owner === view.me.seat
    title = t(mine ? 'rules:place.mine' : 'rules:place.of', { piece: name, name: nameOf(players, piece.owner) })
    topic = topicOfPiece(kind)
    text = t(`help.${kind}`)
  }
  if (!title) return null
  return (
    <section className="ask here panel what" aria-label={title} data-what={topic}>
      <p>
        <b>{title}</b>
        {text && <small>{text}</small>}
      </p>
      <HelpMark topic={topic} />
    </section>
  )
}
