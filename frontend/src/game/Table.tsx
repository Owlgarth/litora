import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import type { View } from '../api/types'
import { say, useGame } from '../store/game'
import { EMOJIS } from './emojis'
import { Log } from './Log'
import { nameOf } from './parts'
import { EmojiPicker } from './Reactions'

const LONGEST = 300 // letters, as on the server
const READY = ['take', 'sorry', 'truce'] as const

/** What has happened and what was said, in one window. */
export function Table({ view, onShow }: { view: View; onShow: (place: string) => void }) {
  const { t } = useTranslation()
  const [only, setOnly] = useState(false)
  return (
    <section className="table-talk panel" aria-label={t('log.title')} data-table>
      <h2>
        {t('log.title')}
        <button aria-pressed={!only} onClick={() => setOnly(false)}>
          {t('table.all')}
        </button>
        <button aria-pressed={only} data-only-messages onClick={() => setOnly(true)}>
          {t('table.messages')}
        </button>
      </h2>
      <Log key={String(only)} view={view} onlyMessages={only} onShow={onShow} />
      <Composer view={view} />
    </section>
  )
}

function Composer({ view }: { view: View }) {
  const { t } = useTranslation()
  const { players, online, notSaid } = useGame()
  const [text, setText] = useState('')
  const [to, setTo] = useState<number | null>(null)
  const [picking, setPicking] = useState(false)
  const others = view.players.filter((player) => player.seat !== view.me.seat)
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (text.trim() && say(to, text.trim())) setText('')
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
            onClick={() => say(to, t(`table.${name}`))}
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
          {others.map(({ seat }) => (
            <option key={seat} value={seat}>
              {t('table.to', { name: nameOf(players, seat) })}
            </option>
          ))}
        </select>
        <small className={notSaid ? 'why' : ''} role={notSaid ? 'alert' : undefined}>
          {notSaid ? t(`errors:${notSaid}`) : ''}
        </small>
      </div>
    </form>
  )
}
