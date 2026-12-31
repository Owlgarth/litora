// The rules, topic by topic. The rulebook shows all of them, and a question mark in the game shows one.
import type { ComponentType } from 'react'
import { useTranslation } from 'react-i18next'
import type { GlyphName } from '../art/glyphs'
import { PICTURES } from './pictures'
import { Rich } from './Rich'
import { AllCards, Costs, Draws, Hand, Harvest, Levels, Points, Tracks } from './tables'
import '../theme/rules.css'

type Entry = { symbol: GlyphName; Table?: ComponentType; see?: string[] }

/** In the order of the rulebook. `see`: what somebody who reads this probably wants to know next. */
export const TOPICS = {
  goal: { symbol: 'laurel', Table: Points, see: ['road', 'improve', 'raiders'] },
  map: { symbol: 'peak', see: ['harvest', 'village', 'islands'] },
  setup: { symbol: 'overview', see: ['map', 'harvest'] },
  turn: { symbol: 'hourglass', see: ['dice', 'costs', 'trade'] },
  dice: { symbol: 'set_dice', Table: Draws, see: ['harvest', 'raiders', 'progress'] },
  harvest: { symbol: 'grain', Table: Harvest, see: ['hand', 'seven'] },
  hand: { symbol: 'hand', Table: Hand, see: ['costs', 'improve', 'seven'] },
  costs: { symbol: 'costs', Table: Costs, see: ['improve', 'trade'] },
  road: { symbol: 'road', see: ['village', 'ship'] },
  village: { symbol: 'settlement', see: ['road', 'city'] },
  city: { symbol: 'city', see: ['improve', 'raiders'] },
  rampart: { symbol: 'rampart', see: ['seven'] },
  ship: { symbol: 'ship', see: ['islands', 'road'] },
  islands: { symbol: 'compass', see: ['ship', 'seven'] },
  trade: { symbol: 'exchange', see: ['hand', 'improve'] },
  improve: { symbol: 'levels', Table: Tracks, see: ['progress', 'dice', 'raiders'] },
  progress: { symbol: 'progress', see: ['improve', 'dice'] },
  wardens: { symbol: 'recruit', Table: Levels, see: ['raiders', 'seven'] },
  raiders: { symbol: 'raiders', see: ['wardens', 'city'] },
  seven: { symbol: 'bandit', see: ['rampart', 'wardens'] },
  player: { symbol: 'shield', see: ['goal', 'hand'] },
  cards: { symbol: 'progress', Table: AllCards },
} satisfies Record<string, Entry>

export type TopicName = keyof typeof TOPICS
export const NAMES = Object.keys(TOPICS) as TopicName[]
export const isTopic = (name: string): name is TopicName => name in TOPICS

/** Everything about one topic, without its title. */
export function TopicBody({ topic }: { topic: TopicName }) {
  const { t, i18n } = useTranslation()
  const { Table }: Entry = TOPICS[topic]
  const Picture = topic in PICTURES ? PICTURES[topic as keyof typeof PICTURES] : null
  const key = `rules:topic.${topic}`
  const points = i18n.exists(`${key}.points`)
    ? Object.values(t(`${key}.points`, { returnObjects: true }) as Record<string, string>)
    : []
  return (
    <>
      <div className="say">
        <p className="lead">
          <Rich text={t(`${key}.lead`)} />
        </p>
        {points.length > 0 && (
          <ul className="points">
            {points.map((point) => (
              <li key={point}>
                <Rich text={point} />
              </li>
            ))}
          </ul>
        )}
        {i18n.exists(`${key}.tip`) && (
          <p className="tip-text">
            <strong>{t('rules:tip')}</strong> <Rich text={t(`${key}.tip`)} />
          </p>
        )}
      </div>
      {(Picture || Table) && (
        <div className="show">
          {Picture && (
            <figure className="picture">
              <Picture />
            </figure>
          )}
          {Table && <Table />}
        </div>
      )}
    </>
  )
}
