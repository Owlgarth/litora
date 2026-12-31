// How large each device draws the map: the Tiles and what stands on them.

export type Size = 'M' | 'L' | 'XL'
export const SIZES: Size[] = ['M', 'L', 'XL']
export const isSize = (value: unknown): value is Size => SIZES.includes(value as Size)

/** At the start, the map is this much larger than the whole map. */
export const TILE_ZOOM: Record<Size, number> = { M: 1, L: 1.25, XL: 1.5 }

export type Sizes = { tile: Size }
/** Factors for what is drawn on the map, in units of the map. */
export type Scale = { piece: number; sign: number }

/**
 * Pieces keep their size on the screen, so on the map they shrink as the Tiles grow, and there is more room between
 * them. Number markers and harbor signs grow with the Tiles, but less than the Tiles.
 */
export function scaleOf(sizes: Sizes = { tile: 'M' }): Scale {
  const zoom = TILE_ZOOM[sizes.tile]
  return { piece: 1 / zoom, sign: 1 / Math.sqrt(zoom) }
}
