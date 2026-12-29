import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Game, View } from '../api/types'
import { useGame, type TimeLimit } from '../store/game'

const SOON = 30 // seconds; then the clock turns orange
const NOW = 10 // seconds; then it turns red and beats

/** Which time runs for this player: for a decision, or for the whole turn. Null: none, or no limit. */
function limitFor(seat: number, view: View, times: Record<TimeLimit, number | null>, game: Game | null) {
  const { meta, pending } = view
  const decides = pending.some((entry) => entry.seat === seat)
  const kind: TimeLimit = decides && times.decision !== null ? 'decision' : 'turn'
  // While somebody has to decide, the others only wait. The turn itself belongs to the active player.
  if (!decides && meta.active !== seat) return null
  const endsAt = times[kind]
  const total = game?.timers[`${kind}_timeout_s`]
  return endsAt !== null && total ? { kind, endsAt, total } : null
}

/** Whose time matters most to me: mine, then that of somebody who has to decide, then that of the active player. */
export function watchedSeat({ me, meta, pending }: View): number {
  const deciding = pending.map((entry) => entry.seat)
  if (deciding.includes(me.seat) || meta.active === me.seat) return me.seat
  return deciding[0] ?? meta.active
}

type Props = { seat: number; view: View; large?: boolean }

const hasLimits = (game: Game | null) => Boolean(game?.timers.turn_timeout_s ?? game?.timers.decision_timeout_s)

/** The time that is left, as a number and as a bar. `large`: the one in the top bar. */
export function Clock({ seat, view, large }: Props) {
  const { times, game } = useGame()
  const limit = view.meta.phase === 'GAME_OVER' ? null : limitFor(seat, view, times, game)
  // Without a running time, the line stays empty, so that the boxes of the players never change their height.
  if (!limit) return !large && hasLimits(game) && <span className="clock">{'\u00a0'}</span>
  // A new limit is a new clock. Otherwise it would start with the time of the old one.
  return <Running key={limit.endsAt} {...limit} large={large} />
}

function Running({ kind, endsAt, total, large }: { kind: TimeLimit; endsAt: number; total: number; large?: boolean }) {
  const { t } = useTranslation()
  const [now, setNow] = useState(() => performance.now())
  useEffect(() => {
    const beat = window.setInterval(() => setNow(performance.now()), 200)
    return () => window.clearInterval(beat)
  }, [])
  const left = Math.max(0, (endsAt - now) / 1000)
  const seconds = Math.ceil(left)
  const part = Math.min(100, (100 * left) / total)
  const look = seconds <= NOW ? 'now' : seconds <= SOON ? 'soon' : 'calm'
  const text = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
  return (
    <span className={`clock ${look}${large ? ' large' : ''}`} data-clock={kind} title={t(`clock.${kind}`)}>
      <b role="timer" aria-label={t(`clock.${kind}`)}>
        {text}
      </b>
      <span className="track-bar">
        <i style={{ width: `${part}%` }} />
      </span>
    </span>
  )
}
