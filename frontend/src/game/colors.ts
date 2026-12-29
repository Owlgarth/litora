import type { CSSProperties } from 'react'
import type { ColorKey, LivePlayer } from '../api/types'

const DARK: ColorKey[] = ['violet', 'black', 'navy', 'plum', 'burgundy', 'olive', 'magenta']
/** The colours of all players as CSS variables: `--seat-0` and, for signs on top of it, `--mark-0`. */
export function seatColors(players: Pick<LivePlayer, 'seat' | 'color_key'>[], me: number): CSSProperties {
  const entries = players.flatMap(({ seat, color_key }) => [
    [`--seat-${seat}`, `var(--player-${color_key})`],
    [`--mark-${seat}`, DARK.includes(color_key) ? '#fff' : '#201b26'],
  ])
  return { ...Object.fromEntries(entries), '--mine': `var(--seat-${me})` } as CSSProperties
}
