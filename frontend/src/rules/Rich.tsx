import { CardIcon, CARD_COLOR, EventIcon, EVENT_COLOR, Glyph, type Card, type EventFace } from '../art/icons'
import { GLYPHS, type GlyphName } from '../art/glyphs'

const SIZE = 20
/** `[ore]`: a card, `[science]`: a face of the Event die, `[bandit]`: any other symbol. */
function Symbol({ name }: { name: string }) {
  if (name in CARD_COLOR) return <CardIcon card={name as Card} size={SIZE} />
  if (name in EVENT_COLOR) return <EventIcon event={name as EventFace} size={SIZE} />
  return name in GLYPHS ? <Glyph name={name as GlyphName} size={SIZE} /> : null
}

/** A text with **bold words** and symbols like [ore]. The symbols only repeat what the word beside them says. */
export function Rich({ text }: { text: string }) {
  return text.split(/(\*\*.+?\*\*|\[\w+\])/).map((part, i) => {
    if (part.startsWith('**')) return <strong key={i}>{part.slice(2, -2)}</strong>
    if (!/^\[\w+\]$/.test(part)) return part
    return (
      <span key={i} className="in-text">
        <Symbol name={part.slice(1, -1)} />
      </span>
    )
  })
}
