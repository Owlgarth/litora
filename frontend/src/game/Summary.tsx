import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Game, View } from '../api/types'
import { useGame } from '../store/game'
import { Comments } from './Comments'
import { nameOf, seatPaint } from './parts'

/** Who won, and where all points come from. */
export function Summary({ view, game, onClose }: { view: View; game: Game | null; onClose: () => void }) {
  const { t } = useTranslation()
  const players = useGame((state) => state.players)
  const [comments, setComments] = useState(false)
  const { winner } = view.meta
  const ai = view.players.some((player) => player.difficulty === 'ai')
  const lines = [...view.players].sort((a, b) => Number(b.seat === winner) - Number(a.seat === winner) || b.vp - a.vp)
  const parts = Object.keys(lines[0]?.vp_parts ?? {})
  let title = t('summary.nobody')
  if (winner === view.me.seat) title = t('summary.you_win')
  else if (winner !== null) title = t('summary.wins', { name: nameOf(players, winner) })
  if (comments && game) return <Comments gameId={game.id} onClose={() => setComments(false)} />
  return (
    <div className="veil still" data-summary>
      <section className="attack summary panel" role="dialog" aria-modal aria-label={t('summary.title')}>
        <h2>
          {title}
          <button className="round" aria-label={t('game.close')} onClick={onClose}>
            ✕
          </button>
        </h2>
        <table>
          <thead>
            <tr>
              <th scope="col">{t('summary.player')}</th>
              {parts.map((part) => (
                <th key={part} scope="col">
                  {t(`points.${part}`)}
                </th>
              ))}
              <th scope="col">{t('summary.total')}</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((player) => (
              <tr key={player.seat} data-line={player.seat}>
                <th scope="row">
                  <i className="dot-seat" style={seatPaint(player.seat)} />
                  {nameOf(players, player.seat)}
                </th>
                {parts.map((part) => (
                  <td key={part}>{player.vp_parts[part] || ''}</td>
                ))}
                <td>
                  <b>{player.vp}</b>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {ai && (
          <button className="mt-4" data-action="comments" onClick={() => setComments(true)}>
            {t('comments.title')}
          </button>
        )}
      </section>
    </div>
  )
}
