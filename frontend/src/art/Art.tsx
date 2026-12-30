import { Glyph } from './icons'
import { type GlyphName } from './glyphs'

export type ArtName = GlyphName
/** A large symbol on a coloured field: on progress cards, buildings and improvements. */
export const Art = ({ name }: { name: ArtName }) => (
  <span className="art" data-art={name}>
    <Glyph name={name} />
  </span>
)
