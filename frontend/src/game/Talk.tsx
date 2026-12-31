import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { forgetTalk, useGame, type Given, type Message } from '../store/game'
import { EMOJIS } from './emojis'
import { EventText } from './Log'
import { useSettings } from '../settings'
import { nameOf, seatColor, seatPaint } from './parts'
import { Words } from './Words'

const SHOWN = 12_000 // milliseconds. Whoever looks at the map needs time to notice it

/** What the others have just said, below the players. The window of the messages keeps it. */
export function Talks() {
  const said = useGame((state) => state.said)
  const wanted = useSettings((settings) => settings.talk)
  if (!wanted) return null
  return Object.values(said).map((message) => <Talk key={message.id} message={message} />)
}

/** The text of a stranger, so it is only ever plain text. */
function Talk({ message }: { message: Message | Given }) {
  const { t } = useTranslation()
  const { players, seat: me } = useGame()
  const { seat } = message
  useEffect(() => {
    const clock = window.setTimeout(() => forgetTalk(seat), SHOWN)
    return () => window.clearTimeout(clock)
  }, [seat])
  return (
    <li className="talk" role="status" data-talk={seat} style={{ ...seatPaint(seat), borderColor: seatColor(seat) }}>
      <b>{nameOf(players, seat)}</b>{' '}
      {message.kind === 'emoji' ? (
        <About given={message} />
      ) : (
        <>
          {message.to === me && <small>{t('table.to_you')}</small>} <Words message={message} />
        </>
      )}
    </li>
  )
}

/** The emoji, and what it is about. */
function About({ given: { target, about, emoji } }: { given: Given }) {
  const { t } = useTranslation()
  const event = useGame((state) => state.log.find((entry) => target === 'event' && entry.seq === about))
  const said = useGame((state) =>
    state.notes.find((note) => target === 'message' && note.kind === 'talk' && note.id === about),
  )
  return (
    <>
      <span className="emoji" role="img" aria-label={t(`table.emoji_${emoji}`)}>
        {EMOJIS[emoji]}
      </span>{' '}
      <small>
        {event && <EventText event={event} />}
        {said?.kind === 'talk' && (
          <q>
            <Words message={said} />
          </q>
        )}
      </small>
    </>
  )
}
