import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { api } from '../api/client'
import { Problem } from '../app/Page'
import { useGame } from '../store/game'
import { nameOf, seatPaint, withNames } from './parts'

/** Why the AI bots have made their moves. The server tells it only when the game is over. */
export function Comments({ gameId, onClose }: { gameId: string; onClose: () => void }) {
  const { t } = useTranslation()
  const players = useGame((state) => state.players)
  const comments = useQuery({ queryKey: ['comments', gameId], queryFn: () => api.comments(gameId) })
  return (
    <div className="veil still" data-comments>
      <section className="attack comments panel" role="dialog" aria-modal aria-label={t('comments.title')}>
        <h2>
          {t('comments.title')}
          <button className="round" aria-label={t('game.close')} onClick={onClose}>
            ✕
          </button>
        </h2>
        <Problem error={comments.error} />
        {comments.data?.length === 0 && <p>{t('comments.none')}</p>}
        <ol>
          {comments.data?.map(({ seat, turn, text }, i) => (
            <li key={i} data-comment={seat}>
              <small>
                <i className="dot-seat" style={seatPaint(seat)} />
                {nameOf(players, seat)} · {turn ? t('game.turn', { turn }) : t('game.setup')}
              </small>
              <p>{withNames(players, text)}</p>
            </li>
          ))}
        </ol>
      </section>
    </div>
  )
}
