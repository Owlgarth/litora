// How large each device draws the map: the Tiles, the room inside them and what stands on them.
import type { Style } from '../art/pictures'

export type Size = 'M' | 'L' | 'XL'
export const SIZES: Size[] = ['M', 'L', 'XL']
export const isSize = (value: unknown): value is Size => SIZES.includes(value as Size)

/** At the start, the map is this much larger than the whole map. */
export const TILE_ZOOM: Record<Size, number> = { M: 1, L: 1.25, XL: 1.5 }

/** How large pieces are on the screen, compared to L. */
export const PIECE_SIZE: Record<Size, number> = { M: 0.8, L: 1, XL: 1.15 }

/** The part of its size that a landscape keeps: with more padding, there is more sand around it. */
export const LAND_SIZE: Record<Size, number> = { M: 1, L: 0.91, XL: 0.82 }

/** How large the scenery is on a Tile in 3D, compared to how it is modelled: the trees, houses, mountains and so on. */
export const SCENERY_SIZE: Record<Size, number> = { M: 0.64, L: 0.8, XL: 0.96 }
/** The styles that build scenery. The others only paint their Tiles. */
export const SCENERY_STYLES = ['Miniature', 'Blocks', 'Fantasy'] as const satisfies readonly Style[]
export const hasScenery = (style: Style) => (SCENERY_STYLES as readonly Style[]).includes(style)

export type Sizes = { tile: Size; piece: Size; padding: Size; scenery: Size }
/** Factors for what is drawn on the map, in units of the map. */
export type Scale = { piece: number; sign: number; land: number; scenery: number }
/**
 * The Bandit is as large as two buildings already: between the Number marker and the Crossing above it, there is no room
 * for a larger one.
 */
export const banditScale = ({ piece }: Scale) => Math.min(1, piece)
/** How much farther out at sea the signs of the harbors stand, so that large ships do not cover them. */
export const harborShift = ({ piece }: Scale) => 0.6 * Math.max(0, piece - 1)

const DEFAULT: Sizes = { tile: 'M', piece: 'L', padding: 'L', scenery: 'L' }

/**
 * Pieces keep their size on the screen, whatever the size of the Tiles: on the map they shrink as the Tiles grow, and
 * there is more room between them. Number markers and harbor signs grow with the Tiles, but less than the Tiles.
 */
export function scaleOf({ tile, piece, padding, scenery }: Sizes = DEFAULT): Scale {
  const zoom = TILE_ZOOM[tile]
  const [land, sign] = [LAND_SIZE[padding], 1 / Math.sqrt(zoom)]
  return { piece: PIECE_SIZE[piece] / zoom, sign, land, scenery: SCENERY_SIZE[scenery] }
}
