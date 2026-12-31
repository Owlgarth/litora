import { useMutation } from '@tanstack/react-query'
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../api/client'
import type { Game } from '../api/types'
import { useGame } from '../store/game'
import { Panel, Problem } from './Page'
import { colorOf } from './paint'

const LONGEST = 300 // letters, as on the server
const READING = 3000 // ms that a new line stays marked while somebody looks at it

/** What the people in the waiting room write to each other. */
export function RoomTalk({ game }: { game: Game }) {
  const { t } = useTranslation()
  const lines = useGame((state) => state.lobbyTalk)
  const last = lines.at(-1)?.id ?? 0
  const [read, setRead] = useState(last) // the last line that this person has seen
  const place = useRef<HTMLDivElement>(null)
  const { onScreen, looking } = useLooking(place)
  const unread = lines.filter((line) => line.id > read && !line.you).length

  useEffect(() => {
    if (!looking || last === read) return
    const end = window.setTimeout(() => setRead(last), READING)
    return () => window.clearTimeout(end)
  }, [looking, last, read])

  useEffect(() => {
    document.title = unread ? `(${unread}) ${t('lobby.title')}` : t('app.name')
    return () => {
      document.title = t('app.name')
    }
  }, [t, unread])

  const list = useRef<HTMLOListElement>(null)
  const atEnd = useRef(true)
  // New lines stay visible, unless the person reads something further up.
  useLayoutEffect(() => {
    if (atEnd.current) list.current?.scrollTo({ top: list.current.scrollHeight })
  }, [last])
  const scrolled = () => {
    const { scrollHeight = 0, scrollTop = 0, clientHeight = 0 } = list.current ?? {}
    atEnd.current = scrollHeight - scrollTop - clientHeight < 30
  }

  return (
    <div ref={place} data-room-talk>
      <Panel title={t('lobby:talk.title')}>
        <ol
          ref={list}
          onScroll={scrolled}
          role="log"
          aria-label={t('lobby:talk.title')}
          // Lower on a short screen, so that the line to write in is there without scrolling.
          className="flex h-44 [@media(max-height:780px)]:h-28 flex-col gap-1 overflow-y-auto rounded-md border border-line bg-[#0f1a20] p-3 select-text"
        >
          {!lines.length && (
            <li className="text-muted">{t(game.you_are_host ? 'lobby:talk.nothing' : 'lobby:talk.ask')}</li>
          )}
          {lines.map(({ id, name, seat, you, text }) => {
            const color = game.seats.find((entry) => entry.seat === seat)?.color_key
            const fresh = id > read && !you
            return (
              <li
                key={id}
                data-line={id}
                data-new={fresh || undefined}
                className="-mx-2 rounded-sm border-l-4 border-transparent px-2 wrap-anywhere data-new:border-gold data-new:bg-sand"
              >
                <span
                  className="mr-2 inline-block size-3 rounded-full border border-line"
                  style={color ? colorOf(color) : undefined}
                />
                <b className={seat === null ? 'text-muted' : ''}>{name}:</b> {text}
              </li>
            )
          })}
        </ol>
        <Composer game={game} onSent={() => setRead(last)} />
      </Panel>
      {unread > 0 && !onScreen && (
        <button
          className="main fixed top-4 left-1/2 z-10 -translate-x-1/2"
          data-action="show_talk"
          onClick={() => place.current?.scrollIntoView({ block: 'center' })}
        >
          {t('lobby:talk.new', { count: unread })}
        </button>
      )}
    </div>
  )
}

function Composer({ game, onSent }: { game: Game; onSent: () => void }) {
  const { t } = useTranslation()
  const [text, setText] = useState('')
  const { mutate, isPending, error } = useMutation({
    mutationFn: (words: string) => api.talk(game.id, words),
    onSuccess: (_, words) => {
      // What was typed in the meantime stays.
      setText((now) => (now.trim() === words ? '' : now))
      onSent()
    },
  })
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (text.trim() && !isPending) mutate(text.trim())
  }
  return (
    <form className="flex flex-col gap-2" onSubmit={submit}>
      <div className="flex gap-2">
        <input
          data-write
          className="min-w-0 flex-1"
          aria-label={t('lobby:talk.write')}
          placeholder={t('lobby:talk.write')}
          maxLength={LONGEST}
          autoComplete="off"
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <button type="submit" data-action="talk" disabled={isPending || !text.trim()}>
          {t('table.send')}
        </button>
      </div>
      <Problem error={error} />
      <small>{t('lobby:talk.who')}</small>
    </form>
  )
}

/** Whether something is on the screen, and whether the person can see it now: not while another tab is open. */
function useLooking(place: { current: Element | null }) {
  const [onScreen, setOnScreen] = useState(true)
  const [open, setOpen] = useState(!document.hidden)
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => entry && setOnScreen(entry.isIntersecting), {
      threshold: 0.5,
    })
    if (place.current) observer.observe(place.current)
    const changed = () => setOpen(!document.hidden)
    document.addEventListener('visibilitychange', changed)
    return () => {
      observer.disconnect()
      document.removeEventListener('visibilitychange', changed)
    }
  }, [place])
  return { onScreen, looking: onScreen && open }
}
