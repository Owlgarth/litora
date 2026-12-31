import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import type { LivePlayer, Ready, View } from '../api/types'
import { useSettings } from '../settings'
import { say, useGame } from '../store/game'
import { EMOJIS } from './emojis'
import { Log } from './Log'
import { nameOf, WindowHead } from './parts'
import { EmojiPicker } from './Reactions'

const LONGEST = 300 // letters, as on the server
const READY: Ready[] = ['take', 'sorry', 'truce']

const nowhere = () => {} // no message says where on the map it happened

/** The window of what people have written, with the line to write. */
export function Messages({ view }: { view: View }) {
  const { t } = useTranslation()
  const players = useGame((state) => state.players)
  const written = useGame((state) => state.notes.some((note) => note.kind === 'talk'))
  const shown = useSettings((settings) => settings.talk)
  // Whoever has a bot in their place can still come back and read it.
  const people = players.filter(
    (player) => player.seat !== view.me.seat && (player.controller === 'human' || player.can_return),
  )
  return (
    <section className="table-talk panel" aria-label={t('table.messages')} data-window="talk">
      <WindowHead title={t('table.messages')} />
      {!people.length && !written ? (
        <p className="nobody" data-nobody>
          {t('table.nobody')}
        </p>
      ) : (
        <Log view={view} messages onShow={nowhere} />
      )}
      {people.length > 0 && !shown && <p className="hint">{t('table.hidden')}</p>}
      {people.length > 0 && <Composer people={people} />}
      {view.players.some(({ controller }) => controller === 'bot') && <p className="hint">{t('table.bots')}</p>}
    </section>
  )
}

function Composer({ people }: { people: LivePlayer[] }) {
  const { t } = useTranslation()
  const { players, online, notSaid } = useGame()
  const [text, setText] = useState('')
  const [to, setTo] = useState<number | null>(null)
  const [picking, setPicking] = useState(false)
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (text.trim() && say(to, { text: text.trim() })) setText('')
  }
  return (
    <form className="composer-talk" onSubmit={submit}>
      <div className="ready">
        {READY.map((name) => (
          <button
            key={name}
            type="button"
            data-ready-text={name}
            disabled={!online}
            onClick={() => say(to, { ready: name })}
          >
            {t(`table.${name}`)}
          </button>
        ))}
      </div>
      <div className="write">
        <button
          type="button"
          className="smile"
          aria-label={t('table.add_emoji')}
          aria-expanded={picking}
          onClick={() => setPicking(!picking)}
        >
          {EMOJIS.laugh}
        </button>
        {picking && (
          <EmojiPicker
            onPick={(emoji) => {
              setText(`${text}${EMOJIS[emoji]}`.slice(0, LONGEST))
              setPicking(false)
            }}
          />
        )}
        <input
          data-say
          aria-label={t('table.write')}
          placeholder={t('table.write')}
          maxLength={LONGEST}
          autoComplete="off"
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <button type="submit" className="main" data-action="say" disabled={!online || !text.trim()}>
          {t('table.send')}
        </button>
      </div>
      <div className="under">
        <select
          aria-label={t('trade.goes_to')}
          data-to
          value={to ?? ''}
          onChange={(event) => setTo(event.target.value === '' ? null : Number(event.target.value))}
        >
          <option value="">{t('table.everybody')}</option>
          {people.map(({ seat }) => (
            <option key={seat} value={seat}>
              {t('table.to', { name: nameOf(players, seat) })}
            </option>
          ))}
        </select>
        <small className={notSaid ? 'why' : ''} role={notSaid ? 'alert' : undefined}>
          {notSaid && t(`errors:${notSaid}`)}
        </small>
      </div>
    </form>
  )
}
