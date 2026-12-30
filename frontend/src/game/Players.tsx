import { useTranslation } from 'react-i18next'
import type { PlayerPublic, View } from '../api/types'
import { Glyph } from '../art/icons'
import { useGame } from '../store/game'
import { Clock } from './Clock'
import { nameOf, seatColor, TRACKS } from './parts'
import { Talks } from './Talk'

type Props = { view: View; focus: number | null; onFocus: (seat: number | null) => void }

export function Players({ view, focus, onFocus }: Props) {
  const { t } = useTranslation()
  const players = useGame((state) => state.players)
  const { holder } = view.longest_route
  return (
    <ul className="players">
      {view.players.map((player) => {
        const { seat, vp } = player
        const live = players.find((entry) => entry.seat === seat)
        let state = ''
        if (seat === view.me.seat) state = t('game.you')
        else if (player.controller === 'bot') {
          // Without a level, a bot plays for a person. A level without a text is no reason to show its key.
          const level = player.difficulty && t(`level.${player.difficulty}`, { defaultValue: '' })
          state = level ? t('game.bot_level', { level }) : t('game.bot')
        } else if (!live?.online) state = t('game.offline')
        return (
          <li key={seat} data-panel={seat}>
            <button
              aria-pressed={focus === seat}
              data-active={view.meta.active === seat}
              style={{ '--seat': seatColor(seat), '--mark': `var(--mark-${seat})` } as React.CSSProperties}
              onClick={() => onFocus(focus === seat ? null : seat)}
            >
              <strong key={vp} data-vp={vp} title={t('game.points', { count: vp })}>
                {vp}
              </strong>
              <span className="who">
                <b>{nameOf(players, seat)}</b>
                <small>{state}</small>
              </span>
              <i
                className={`not-italic${player.hand_count > player.hand_limit ? ' over' : ''}`}
                title={t('player.hand_safe', { limit: player.hand_limit })}
              >
                <Glyph name="hand" size={18} />
                {player.hand_count}
              </i>
              <i className="not-italic" title={t('player.progress')}>
                <Glyph name="progress" size={18} />
                {player.progress_count}
              </i>
              <i className="not-italic" title={t('player.wardens')}>
                <Glyph name="shield" size={18} />
                {player.knights_active}
              </i>
              <i
                className={`route not-italic${holder === seat ? ' great' : ''}`}
                title={t(holder === seat ? 'player.great_road' : 'player.route', { count: player.route_length })}
                data-route={player.route_length}
              >
                <Glyph name="route" size={18} />
                {player.route_length}
              </i>
              <Clock seat={seat} view={view} />
            </button>
            {focus === seat && <Detail player={player} />}
          </li>
        )
      })}
      <Talks />
    </ul>
  )
}

/** Where the points come from, how many cards are safe, and the pieces that are left. */
function Detail({ player }: { player: PlayerPublic }) {
  const { t } = useTranslation()
  const line = (text: string, value: string | number) => (
    <div key={text} className="contents">
      <dt>{text}</dt>
      <dd>{value}</dd>
    </div>
  )
  return (
    <dl className="detail">
      {Object.entries(player.vp_parts)
        .filter(([, points]) => points)
        .map(([part, points]) => line(t(`points.${part}`), points))}
      <div className="contents">
        <dt className="col-span-2">
          {`${t('player.hand')}: ${t('player.of_limit', { count: player.hand_count, limit: player.hand_limit })}`}
        </dt>
      </div>
      {line(t('player.progress'), player.progress_count)}
      {TRACKS.map((track) => line(t(`names:track.${track}`), player.levels[track] ?? 0))}
      <div className="contents">
        <dt className="col-span-2 text-muted">{t('player.pieces_left')}</dt>
      </div>
      {Object.entries(player.supply).map(([piece, count]) => line(t(`names:piece.${piece}`), count))}
    </dl>
  )
}
