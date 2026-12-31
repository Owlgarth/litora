import { useTranslation } from 'react-i18next'
import { useGame } from '../store/game'
import { ProgressCard } from './CardsView'
import { nameOf, seatPaint } from './parts'

type Props = {
  /** The kind of the card. */
  type: string
  /** Who played it. Without a seat, the card stands alone. */
  seat?: number
  /** What they did with it. A card with a point is shown, and a card of my own can be drawn. */
  how?: 'played' | 'shown' | 'drawn'
}

/** A whole progress card that is only shown, without buttons. Only for the game screen. */
export function WholeCard({ type, seat, how = 'played' }: Props) {
  const { t } = useTranslation()
  const me = useGame((state) => state.seat)
  const players = useGame((state) => state.players)
  const by = seat !== undefined && (
    <small className="by">
      <i className="dot-seat" style={seatPaint(seat)} />
      {t(`note.${seat === me && how !== 'played' ? 'you_' : ''}${how}`, { name: nameOf(players, seat) })}
    </small>
  )
  return <ProgressCard type={type} above={by} />
}
