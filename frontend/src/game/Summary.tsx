import { useTranslation } from 'react-i18next'
import type { View } from '../api/types'
import { useGame } from '../store/game'
import { nameOf, seatColor } from './parts'

/** Who won, and where all points come from. */
export function Summary({ view, onClose }: { view: View; onClose: () => void }) {
  const { t } = useTranslation()
  const players = useGame((state) => state.players)
  const { winner } = view.meta
  const lines = [...view.players].sort((a, b) => Number(b.seat === winner) - Number(a.seat === winner) || b.vp - a.vp)
  const parts = Object.keys(lines[0]?.vp_parts ?? {})
  let title = t('summary.nobody')
  if (winner === view.me.seat) title = t('summary.you_win')
  else if (winner !== null) title = t('summary.wins', { name: nameOf(players, winner) })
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
                  <i className="dot-seat" style={{ background: seatColor(player.seat) }} />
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
      </section>
    </div>
  )
}
