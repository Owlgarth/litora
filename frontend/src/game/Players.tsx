import { useTranslation } from 'react-i18next'
import type { PlayerPublic, View } from '../api/types'
import { EventIcon, Hands, Route, Scroll, Shield } from '../art/icons'
import { useGame } from '../store/game'
import { Clock } from './Clock'
import { nameOf, PieceIcon, seatColor, TRACKS } from './parts'

const FEW = 2 // so many pieces left are worth a warning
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
              style={{ borderColor: seatColor(seat) }}
              onClick={() => onFocus(focus === seat ? null : seat)}
            >
              <span className="who">
                <b className="min-w-0 truncate">{nameOf(players, seat)}</b>
                <small>{state}</small>
                <strong key={vp} data-vp={vp}>{`${vp} ${t('game.vp')}`}</strong>
              </span>
              <span className="counts">
                <i className="not-italic" title={t('player.hand')}>
                  <Hands />
                  {player.hand_count}
                </i>
                <i className="not-italic" title={t('player.progress')}>
                  <Scroll />
                  {player.progress_count}
                </i>
                <i className="not-italic" title={t('player.wardens')}>
                  <Shield />
                  {player.knights_active}
                </i>
              </span>
              <span className="levels">
                {TRACKS.map((track) => (
                  <i key={track} className="not-italic" title={t(`names:track.${track}`)}>
                    <EventIcon event={track} size={18} />
                    {player.levels[track] ?? 0}
                  </i>
                ))}
              </span>
              <span className="left">
                {(['road', 'ship'] as const).map((piece) => {
                  const left = player.supply[piece] ?? 0
                  return (
                    <i
                      key={piece}
                      className={left > FEW ? 'not-italic' : 'bad not-italic'}
                      title={t(`player.${piece}s_left`)}
                      data-left={piece}
                    >
                      <PieceIcon piece={piece} seat={seat} />
                      {left}
                    </i>
                  )
                })}
                <i
                  className={`route not-italic${holder === seat ? ' great' : ''}`}
                  title={t(holder === seat ? 'player.great_road' : 'player.route', { count: player.route_length })}
                  data-route={player.route_length}
                >
                  <Route />
                  {player.route_length}
                </i>
              </span>
              <Clock seat={seat} view={view} />
            </button>
            {focus === seat && <Detail player={player} />}
          </li>
        )
      })}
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
      <div className="contents">
        <dt className="col-span-2 text-muted">{t('player.pieces_left')}</dt>
      </div>
      {Object.entries(player.supply).map(([piece, count]) => line(t(`names:piece.${piece}`), count))}
    </dl>
  )
}
