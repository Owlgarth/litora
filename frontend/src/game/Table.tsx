import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import type { LivePlayer, Ready, View } from '../api/types'
import { say, useGame } from '../store/game'
import { EMOJIS } from './emojis'
import { Log } from './Log'
import { nameOf, WindowHead } from './parts'
import { EmojiPicker } from './Reactions'

const LONGEST = 300 // letters, as on the server
const READY: Ready[] = ['take', 'sorry', 'truce']

/** What has happened and what was said, in one window. */
export function Table({ view, onShow }: { view: View; onShow: (place: string) => void }) {
  const { t } = useTranslation()
  const [only, setOnly] = useState(false)
  const players = useGame((state) => state.players)
  // Whoever has a bot in their place can still come back and read it.
  const people = players.filter(
    (player) => player.seat !== view.me.seat && (player.controller === 'human' || player.can_return),
  )
  return (
    <section className="table-talk panel" aria-label={t('log.title')} data-table data-window="log">
      <WindowHead title={t('log.title')}>
        <button aria-pressed={!only} onClick={() => setOnly(false)}>
          {t('table.all')}
        </button>
        <button aria-pressed={only} data-only-messages onClick={() => setOnly(true)}>
          {t('table.messages')}
        </button>
      </WindowHead>
      <Log key={String(only)} view={view} onlyMessages={only} onShow={onShow} />
      {people.length ? <Composer people={people} /> : null}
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
