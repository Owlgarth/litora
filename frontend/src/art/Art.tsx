import './cards.css'
import { CARD_PICTURES } from './cardPictures'
import { type GlyphName } from './glyphs'
import { Glyph } from './icons'

export type ArtName = GlyphName
/** On a progress card, the picture of what it does. On buildings and improvements, a large symbol. Both on a coloured field. */
export const Art = ({ name }: { name: ArtName }) => {
  const picture = CARD_PICTURES.get(name)
  if (picture)
    return (
      <span className="art scene" data-art={name} data-deck={picture.deck}>
        <svg viewBox="0 0 100 100" aria-hidden>
          {picture.drawing}
        </svg>
      </span>
    )
  return (
    <span className="art" data-art={name}>
      <Glyph name={name} />
    </span>
  )
}
