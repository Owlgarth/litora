import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { api } from '../api/client'
import type { Invite } from '../api/types'
import { useSocial } from './account'
import { Problem } from './Page'

/** Invitations lie over the corner of every page outside of a game. Nothing on the page moves when one arrives. */
export function InviteCard() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const queries = useQueryClient()
  const invite = useSocial().data?.invites[0]
  const askAgain = () => queries.invalidateQueries({ queryKey: ['social'] })
  const accept = useMutation({
    mutationFn: (game: string) => api.acceptInvite(game),
    onSuccess: (game) => navigate(`/game/${game.id}`),
    onSettled: askAgain,
  })
  const decline = useMutation({ mutationFn: (game: string) => api.declineInvite(game), onSettled: askAgain })
  const error = accept.error ?? decline.error
  if (!invite && !error) return null
  const busy = accept.isPending || decline.isPending
  return (
    <aside
      aria-live="polite"
      data-invite-card
      className="fixed right-4 bottom-4 z-20 flex w-[min(23rem,calc(100vw-2rem))] flex-col gap-2 panel rounded-lg border-2 border-gold p-4 print:hidden"
    >
      {invite && <Asked invite={invite} />}
      {invite && (
        <div className="flex gap-2">
          <button
            className="main flex-1"
            data-action="accept_invite"
            disabled={busy}
            onClick={() => accept.mutate(invite.game_id)}
          >
            {t('invite.join')}
          </button>
          <button data-action="decline_invite" disabled={busy} onClick={() => decline.mutate(invite.game_id)}>
            {t('invite.decline')}
          </button>
        </div>
      )}
      <Problem error={error} />
      {error && (
        <button
          onClick={() => {
            accept.reset()
            decline.reset()
          }}
        >
          {t('invite.close')}
        </button>
      )}
    </aside>
  )
}

function Asked({ invite }: { invite: Invite }) {
  const { t } = useTranslation()
  return (
    <p className="flex flex-col">
      <b className="wrap-anywhere">{t('invite.from', { name: invite.from_name })}</b>
      <small>
        {t(`names:map.${invite.scenario_id}.name`)} · {t('invite.target', { count: invite.vp_target })} ·{' '}
        {t('invite.seats', { count: invite.open_seats })}
      </small>
    </p>
  )
}
