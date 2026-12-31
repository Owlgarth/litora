import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { PlayerPublic, View } from '../api/types'
import { Glyph } from '../art/icons'
import { useGame } from '../store/game'
import { Clock } from './Clock'
import { nameOf, TRACKS, seatPaint } from './parts'
import { Talks } from './Talk'

const LONG = 5 // seconds of thinking, then the time is shown too

/**
 * The players from the one who started the game on (SET-01): the order stays the same until the game ends. The server
 * does not say who started. It follows from who is active now, and in the setup from who has built already.
 */
function inPlayingOrder({ meta, board, players }: View): PlayerPublic[] {
  const { active, turn, phase } = meta
  const built = (kind?: 'city') =>
    new Set(board.buildings.filter((b) => b.owner !== active && (!kind || b.kind === kind)).map((b) => b.owner)).size
  let first = active - (turn - 1)
  if (phase === 'SETUP_R1') first = active - built()
  // The second round of the setup runs backwards (SET-04).
  if (phase === 'SETUP_R2') first = active + 1 + built('city')
  const count = players.length
  const place = (seat: number) => (((seat - first) % count) + count) % count
  return [...players].sort((a, b) => place(a.seat) - place(b.seat))
}

type Props = { view: View; focus: number | null; onFocus: (seat: number | null) => void }

export function Players({ view, focus, onFocus }: Props) {
  const { t } = useTranslation()
  const players = useGame((state) => state.players)
  const { holder } = view.longest_route
  const { meta, me, pending } = view
  const over = meta.phase === 'GAME_OVER'
  const deciding = new Set(pending.map((entry) => entry.seat))
  return (
    <ul className="players">
      {inPlayingOrder(view).map((player) => {
        const { seat, vp } = player
        const live = players.find((entry) => entry.seat === seat)
        let state = ''
        if (seat === view.me.seat) state = t('game.you')
        else if (player.controller === 'bot') {
          // Without a level, a bot plays for a person. A level without a text is no reason to show its key.
          const level = player.difficulty && t(`level.${player.difficulty}`, { defaultValue: '' })
          state = level ? t('game.bot_level', { level }) : t('game.bot')
        } else if (!live?.online) state = t('game.offline')
        const turn = !over && meta.active === seat
        // The game waits for this player although it is not their turn.
        const awaited = !over && !turn && deciding.has(seat)
        // While others have to decide, the active player only waits. Nobody has to tell me that I am thinking.
        const waits = deciding.size ? deciding.has(seat) && turn : turn
        const thinking = !over && seat !== me.seat && waits
        const mine = seat === me.seat
        let flag = ''
        if (turn) flag = t(mine ? 'player.your_turn' : 'player.turn')
        else if (awaited) flag = t(mine ? 'player.awaits_you' : 'player.awaited')
        return (
          <li key={seat} data-panel={seat} aria-current={turn ? 'true' : undefined}>
            <button
              aria-pressed={focus === seat}
              data-active={turn}
              data-awaited={awaited}
              style={{ ...seatPaint(seat), '--mark': `var(--mark-${seat})` } as React.CSSProperties}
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
              {(turn || awaited || thinking) && (
                <span className="flag" title={flag || undefined} data-flag={turn ? 'turn' : awaited ? 'awaited' : ''}>
                  <span className="sr-only">{flag}</span>
                  {awaited && <Glyph name="hourglass" size={20} />}
                  {thinking && <Thinking key={meta.seq} />}
                  <Clock seat={seat} view={view} />
                </span>
              )}
            </button>
            {focus === seat && <Detail player={player} />}
          </li>
        )
      })}
      <Talks />
    </ul>
  )
}

/** Three dots, and after a while the seconds. */
function Thinking() {
  const { t } = useTranslation()
  const [count, setCount] = useState(0)
  useEffect(() => {
    const clock = window.setInterval(() => setCount((seconds) => seconds + 1), 1000)
    return () => window.clearInterval(clock)
  }, [])
  return (
    <span className="thinking" role="img" aria-label={t('game.thinking')}>
      <i />
      <i />
      <i />
      {count >= LONG && <small>{t('game.seconds', { count })}</small>}
    </span>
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
