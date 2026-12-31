import { useMutation } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { api, ApiError } from '../api/client'
import { Problem } from './Page'

/** Starts a new tutorial. It is a real game, so it needs a player: without a name, the start page asks for one first. */
export function TutorialButton({ main }: { main?: boolean }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const start = useMutation({
    mutationFn: api.startTutorial,
    onSuccess: (game) => navigate(`/game/${game.id}`),
    onError: (error) => error instanceof ApiError && error.status === 401 && navigate('/'),
  })
  return (
    <>
      <button
        className={main ? 'main' : ''}
        data-action="start_tutorial"
        disabled={start.isPending}
        onClick={() => start.mutate()}
      >
        {t('rules:play')}
      </button>
      <Problem error={start.error} />
    </>
  )
}
