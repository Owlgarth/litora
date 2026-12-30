import type { CSSProperties } from 'react'
import type { ColorKey, LivePlayer } from '../api/types'

export const DARK: ColorKey[] = ['violet', 'black', 'navy', 'plum', 'burgundy', 'olive', 'magenta']
/** The colours of all players as CSS variables: `--seat-0`, for signs on top of it `--mark-0`, for the line around it
 *  `--edge-0`, and `--shade-0` for the darker or lighter parts that give a piece its form. */
export function seatColors(players: Pick<LivePlayer, 'seat' | 'color_key'>[], me: number): CSSProperties {
  const entries = players.flatMap(({ seat, color_key }) => [
    [`--seat-${seat}`, `var(--player-${color_key})`],
    [`--mark-${seat}`, DARK.includes(color_key) ? '#fff' : '#201b26'],
    [`--edge-${seat}`, `var(--edge-${color_key})`],
    [`--shade-${seat}`, DARK.includes(color_key) ? '#ffffff3d' : '#00000030'],
  ])
  return { ...Object.fromEntries(entries), '--mine': `var(--seat-${me})` } as CSSProperties
}
