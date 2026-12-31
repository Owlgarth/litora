import { useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { View } from '../api/types'
import { Glyph } from '../art/icons'
import { useGame } from '../store/game'
import { Clock } from './Clock'
import { HelpMark } from './Help'
import { PlayerDetails } from './PlayerDetails'
import { inPlayingOrder, nameOf, seatPaint, useRole } from './parts'
import { Talks } from './Talk'

const LONG = 5 // seconds of thinking, then the time is shown too

type Props = { view: View; focus: number | null; onFocus: (seat: number | null) => void }

export function Players({ view, focus, onFocus }: Props) {
  const { t } = useTranslation()
  const players = useGame((state) => state.players)
  const { holder } = view.longest_route
  const { meta, me, pending } = view
  const over = meta.phase === 'GAME_OVER'
  const deciding = new Set(pending.map((entry) => entry.seat))
  const order = inPlayingOrder(view)
  const role = useRole(view)
  const id = useId()
  // Whose details are open: under the mouse, else under the keyboard, else the card that was tapped. A click of the
  // mouse marks the pieces on the map, but the window goes away with the mouse: it must not stay in front of them.
  const [hovered, setHovered] = useState<number | null>(null)
  const [keyed, setKeyed] = useState<number | null>(null)
  const [clicked, setClicked] = useState<number | null>(null)
  const pointer = useRef('')
  if (clicked !== null && focus !== clicked) setClicked(null)
  const pinned = focus === clicked ? null : focus
  const shown = hovered ?? keyed ?? pinned
  const list = (
    <ul className="players" onPointerLeave={(event) => event.pointerType === 'mouse' && setHovered(null)}>
      {order.map((player) => {
        const { seat, vp } = player
        const live = players.find((entry) => entry.seat === seat)
        const state = role(player)
        const turn = !over && meta.active === seat
        // The game waits for this player although it is not their turn.
        const awaited = !over && !turn && deciding.has(seat)
        // While others have to decide, the active player only waits. Nobody has to tell me that I am thinking.
        const waits = deciding.size ? deciding.has(seat) && turn : turn
        const thinking = !over && seat !== me.seat && (live?.thinking || waits)
        const mine = seat === me.seat
        let flag = ''
        if (turn) flag = t(mine ? 'player.your_turn' : 'player.turn')
        else if (awaited) flag = t(mine ? 'player.awaits_you' : 'player.awaited')
        return (
          <li
            key={seat}
            data-panel={seat}
            aria-current={turn ? 'true' : undefined}
            onPointerEnter={(event) => event.pointerType === 'mouse' && setHovered(seat)}
          >
            <button
              aria-pressed={focus === seat}
              aria-describedby={shown === seat ? id : undefined}
              data-active={turn}
              data-awaited={awaited}
              style={{ ...seatPaint(seat), '--mark': `var(--mark-${seat})` } as React.CSSProperties}
              onPointerDown={(event) => (pointer.current = event.pointerType)}
              onClick={() => {
                const next = focus === seat ? null : seat
                // A finger or a pen cannot point, so the window stays. After the keyboard it goes with the focus.
                setClicked(pointer.current === 'touch' || pointer.current === 'pen' ? null : next)
                pointer.current = ''
                onFocus(next)
              }}
              onFocus={(event) => event.currentTarget.matches(':focus-visible') && setKeyed(seat)}
              onBlur={() => setKeyed(null)}
            >
              <strong key={vp} data-vp={vp}>
                {vp}
              </strong>
              <span className="who">
                <b>{nameOf(players, seat)}</b>
                <small>{state}</small>
              </span>
              <i className={`not-italic${player.hand_count > player.hand_limit ? ' over' : ''}`}>
                <Glyph name="hand" size={18} />
                {player.hand_count}
              </i>
              <i className="not-italic">
                <Glyph name="progress" size={18} />
                {player.progress_count}
              </i>
              <i className="not-italic">
                <Glyph name="shield" size={18} />
                {player.knights_active}
              </i>
              <i className={`route not-italic${holder === seat ? ' great' : ''}`} data-route={player.route_length}>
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
            {/* With a mouse, the window goes away with it. So its question mark is here. */}
            {shown === seat && shown !== pinned && (
              <span>
                <HelpMark topic="player" />
              </span>
            )}
          </li>
        )
      })}
      <Talks />
    </ul>
  )
  return (
    <>
      {list}
      {shown !== null && (
        <PlayerDetails
          id={id}
          view={view}
          seat={shown}
          pinned={shown === pinned && hovered === null && keyed === null}
          right={order.findIndex((player) => player.seat === shown) >= 2}
        />
      )}
    </>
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
