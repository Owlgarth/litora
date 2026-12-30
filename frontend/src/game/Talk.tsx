import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { forgetTalk, useGame, type Message } from '../store/game'
import { useSettings } from '../settings'
import { nameOf, seatColor } from './parts'

const SHOWN = 12_000 // milliseconds. Whoever looks at the map needs time to notice it

/** What the others have just said, below the players. The table keeps it. */
export function Talks() {
  const said = useGame((state) => state.said)
  const wanted = useSettings((settings) => settings.talk)
  if (!wanted) return null
  return Object.values(said).map((message) => <Talk key={message.id} message={message} />)
}

/** The text of a stranger, so it is only ever plain text. */
function Talk({ message: { seat, to, text } }: { message: Message }) {
  const { t } = useTranslation()
  const me = useGame((state) => state.seat)
  const players = useGame((state) => state.players)
  useEffect(() => {
    const clock = window.setTimeout(() => forgetTalk(seat), SHOWN)
    return () => window.clearTimeout(clock)
  }, [seat])
  return (
    <li className="talk" role="status" data-talk={seat} style={{ borderColor: seatColor(seat) }}>
      <b>{nameOf(players, seat)}</b> {to === me && <small>{t('table.to_you')}</small>} {text}
    </li>
  )
}
