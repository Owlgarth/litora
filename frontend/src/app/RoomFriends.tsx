import { useMutation } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { api } from '../api/client'
import type { Game } from '../api/types'
import { useGame } from '../store/game'
import { useFriendship, useRelation, useSocial } from './account'
import { Panel, Problem } from './Page'

/** In the waiting room: add the people who are here, and ask friends to come. */
export function RoomFriends({ game }: { game: Game }) {
  const { t } = useTranslation()
  const social = useSocial()
  const relation = useRelation()
  const friendship = useFriendship()
  const asked = useGame((state) => state.lobbyInvites)
  // The answer comes over the live connection: the room says who has been asked.
  const invite = useMutation({ mutationFn: (userId: string) => api.invite(game.id, userId) })
  const people = game.seats.flatMap((seat) =>
    seat.controller === 'human' && !seat.you && seat.user_id ? [{ id: seat.user_id, name: seat.name ?? '' }] : [],
  )
  const friends = social.data?.friends ?? []
  const away = friends.filter((friend) => people.every((person) => person.id !== friend.user_id))
  const full = game.seats.every((seat) => seat.controller !== 'open')
  const change = (userId: string, what: 'ask' | 'accept' | 'remove') => friendship.mutate({ userId, what })
  const button = (action: string, text: string, run: () => void, className = '') => (
    <button
      className={className}
      data-action={action}
      disabled={friendship.isPending || invite.isPending}
      onClick={run}
    >
      {text}
    </button>
  )
  const line = 'flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1'
  return (
    <Panel title={t('friends.title')}>
      <h3 className="font-semibold text-muted">{t('friends.here')}</h3>
      {!people.length && <p className="text-muted">{t('friends.nobody_here')}</p>}
      <ul className="flex flex-col gap-2">
        {people.map(({ id, name }) => {
          const now = relation(id)
          return (
            <li key={id} data-person={name} className={line}>
              <span className="min-w-0 wrap-anywhere">
                {name} {now === 'asks' && <small>{t('friends.wants')}</small>}
              </span>
              <span className="ml-auto flex flex-wrap items-center justify-end gap-2">
                {now === 'friends' && <small>{t('friends.friend')}</small>}
                {now === 'asked' && <small>{t('friends.asked')}</small>}
                {now === 'none' && button('add_friend', t('friends.add'), () => change(id, 'ask'))}
                {now === 'asks' && button('accept_friend', t('friends.accept'), () => change(id, 'accept'), 'main')}
                {now === 'asks' && button('decline_friend', t('friends.decline'), () => change(id, 'remove'))}
              </span>
            </li>
          )
        })}
      </ul>
      {/* Nothing to offer when all my friends are here already. */}
      {(away.length > 0 || !friends.length) && (
        <h3 className="font-semibold text-muted">{t('friends.invite_title')}</h3>
      )}
      {social.data && !friends.length && <p className="text-muted">{t('friends.invite_none')}</p>}
      <ul className="flex max-h-[40vh] flex-col gap-2 overflow-y-auto">
        {away.map(({ user_id, nickname }) => {
          const one = asked.find((entry) => entry.user_id === user_id)
          return (
            <li key={user_id} data-friend={nickname} className={line}>
              <span className="min-w-0 wrap-anywhere">
                {nickname} {one?.declined && <small>{t('friends.declined')}</small>}
              </span>
              <span className="ml-auto flex items-center">
                {one && !one.declined ? (
                  <small data-invited>{t('friends.invited')}</small>
                ) : (
                  <button
                    className={one ? '' : 'main'}
                    data-action="invite"
                    disabled={full || invite.isPending}
                    onClick={() => invite.mutate(user_id)}
                  >
                    {t(one ? 'friends.invite_again' : 'friends.invite')}
                  </button>
                )}
              </span>
            </li>
          )
        })}
      </ul>
      {full && away.length > 0 && <small>{t(game.you_are_host ? 'friends.full_host' : 'friends.full_guest')}</small>}
      <Problem error={invite.error ?? friendship.error ?? social.error} />
    </Panel>
  )
}
