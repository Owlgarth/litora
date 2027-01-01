import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { api } from '../api/client'
import type { Played } from '../api/types'
import { useFriendship, useRelation } from './account'
import { Panel, Problem } from './Page'

/** The games that have come to an end. */
export function PlayedGames() {
  const { t } = useTranslation()
  const games = useQuery({ queryKey: ['history'], queryFn: api.history })
  const friendship = useFriendship()
  return (
    <Panel title={t('history.title')}>
      {games.data?.length === 0 && <p className="text-muted">{t('history.none')}</p>}
      {games.data && games.data.length > 0 && (
        <ul className="flex max-h-[60vh] flex-col gap-2 overflow-y-auto">
          {games.data.map((game) => (
            <PlayedGame key={game.id} game={game} friendship={friendship} />
          ))}
        </ul>
      )}
      <Problem error={games.error ?? friendship.error} />
    </Panel>
  )
}

function PlayedGame({ game, friendship }: { game: Played; friendship: ReturnType<typeof useFriendship> }) {
  const { t, i18n } = useTranslation()
  const relation = useRelation()
  const mine = game.players.find((player) => player.you)
  const others = game.players.filter((player) => !player.you)
  const date = new Intl.DateTimeFormat(i18n.language, { day: 'numeric', month: 'short', year: 'numeric' })
  const points = (count: number) => t('history.points', { count })
  return (
    <li data-played={game.id} className="flex flex-col gap-1 rounded-lg bg-sand px-3 py-2">
      <span className="flex flex-wrap justify-between gap-x-3">
        <b>
          {date.format(new Date(game.finished_at))} ·{' '}
          {game.is_test ? t('test.mark') : t(`names:map.${game.scenario_id}.name`)}
        </b>
        {mine && (
          <span>
            {game.winner ? (
              <b className={mine.place === 1 ? 'text-gold' : ''}>{t('history.place', { place: mine.place })}</b>
            ) : (
              t('history.no_winner')
            )}{' '}
            · {points(mine.points)}
          </span>
        )}
      </span>
      <small className="wrap-anywhere">
        {others
          .map((player) => {
            const name = player.user_id ? player.name : t('history.bot', { name: player.name })
            return `${name} ${player.points}`
          })
          .join(' · ')}
      </small>
      <span className="flex flex-wrap items-center gap-2">
        {others.map((player) => {
          const id = player.user_id
          if (!id) return null
          const now = relation(id)
          if (now === 'friends') return null
          if (now === 'asked') return <small key={id}>{t('friends.asked_name', { name: player.name })}</small>
          return (
            <button
              key={id}
              className="bg-sand-deep"
              data-action="add_friend"
              disabled={friendship.isPending}
              onClick={() => friendship.mutate({ userId: id, what: now === 'asks' ? 'accept' : 'ask' })}
            >
              {t(now === 'asks' ? 'friends.accept_name' : 'friends.add_name', { name: player.name })}
            </button>
          )
        })}
        <Link
          to={`/game/${game.id}`}
          data-action="open_summary"
          className="ml-auto flex min-h-11 items-center rounded-md bg-sand-deep px-3 font-bold"
        >
          {t('history.summary')}
        </Link>
      </span>
    </li>
  )
}
