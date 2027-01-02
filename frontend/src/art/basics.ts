// What the pictures of the Tiles and the painter of the Miniature style both need.
export const ART = 0.8 // radius of the landscape; the rest of a tile is sand, free for roads and buildings
export type Ground = 'hills' | 'forest' | 'pasture' | 'fields' | 'mountains' | 'desert' | 'gold' | 'uncharted'

export function random(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
}
