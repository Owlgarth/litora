// How large each device draws the map: the Tiles and what stands on them.

export type Size = 'M' | 'L' | 'XL'
export const SIZES: Size[] = ['M', 'L', 'XL']
export const isSize = (value: unknown): value is Size => SIZES.includes(value as Size)

/** At the start, the map is this much larger than the whole map. */
export const TILE_ZOOM: Record<Size, number> = { M: 1, L: 1.25, XL: 1.5 }

/** How large pieces are on the screen, compared to L. */
export const PIECE_SIZE: Record<Size, number> = { M: 0.8, L: 1, XL: 1.15 }

export type Sizes = { tile: Size; piece: Size }
/** Factors for what is drawn on the map, in units of the map. */
export type Scale = { piece: number; sign: number }
/**
 * The Bandit is as large as two buildings already: between the Number marker and the Crossing above it, there is no room
 * for a larger one.
 */
export const banditScale = ({ piece }: Scale) => Math.min(1, piece)
/** How much farther out at sea the signs of the harbors stand, so that large ships do not cover them. */
export const harborShift = ({ piece }: Scale) => 0.6 * Math.max(0, piece - 1)

/**
 * Pieces keep their size on the screen, whatever the size of the Tiles: on the map they shrink as the Tiles grow, and
 * there is more room between them. Number markers and harbor signs grow with the Tiles, but less than the Tiles.
 */
export function scaleOf({ tile, piece }: Sizes = { tile: 'M', piece: 'L' }): Scale {
  const zoom = TILE_ZOOM[tile]
  return { piece: PIECE_SIZE[piece] / zoom, sign: 1 / Math.sqrt(zoom) }
}
