import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { api } from '../api/client'
import type { Game, View } from '../api/types'
import { WindowHead } from './parts'

const NUMBERS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
/** Two dice have 36 results, and this many of them make the number. */
const waysTo = (number: number) => 6 - Math.abs(7 - number)

/** How often each number was rolled in this game, next to how often it comes on average. */
export function DiceStats({ game, view }: { game: Game; view: View }) {
  const { t } = useTranslation()
  const { turn, dice } = view.meta
  const { data } = useQuery({
    queryKey: ['dice', game.id, turn, dice !== null], // each roll makes the old answer outdated
    queryFn: () => api.dice(game.id),
    placeholderData: keepPreviousData,
  })
  const counts = NUMBERS.map((number) => data?.counts[number] ?? 0)
  const all = counts.reduce((sum, count) => sum + count, 0)
  const usual = (number: number) => (all * waysTo(number)) / 36
  const longest = Math.max(1, usual(7), ...counts)
  const last = dice && dice.marked + dice.plain
  return (
    <section className="dice-stats panel" aria-label={t('stats.title')} data-dice-stats data-window="dice">
      <WindowHead title={t('stats.title')} />
      <p>{t('stats.rolls', { count: all })}</p>
      <ol>
        {NUMBERS.map((number, i) => {
          const count = counts[i] ?? 0
          return (
            <li key={number} data-number={number} data-count={count} className={last === number ? 'last' : ''}>
              <b className={waysTo(number) === 5 ? 'bad' : ''}>{number}</b>
              <span className="bar">
                <s style={{ width: `${(100 * count) / longest}%` }} />
                {all > 0 && <u style={{ left: `${(100 * usual(number)) / longest}%` }} />}
              </span>
              <b>{count}</b>
            </li>
          )
        })}
      </ol>
      {all > 0 && <small>{t('stats.usual')}</small>}
    </section>
  )
}
