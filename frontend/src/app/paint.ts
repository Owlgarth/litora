import type { ColorKey } from '../api/types'
import { DARK } from '../game/colors'

/** The colour of a player as a swatch or a dot. */
export const colorOf = (key: ColorKey) => ({
  background: `var(--player-${key})`,
  // A dark swatch would disappear on the dark panel.
  boxShadow: DARK.includes(key) ? `0 0 0 1.5px var(--edge-${key})` : undefined,
})
