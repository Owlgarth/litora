import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { create } from 'zustand'
import { api } from '../api/client'
import type { Social } from '../api/types'
import { useFriendship, useSocial } from './account'
import { Problem } from './Page'

const BOXES = ['games', 'friends', 'messages'] as const
type Box = (typeof BOXES)[number]
type Item = { key: string; ago: number } & (
  | { box: 'games'; invite: Social['invites'][number] }
  | { box: 'friends'; request: Social['requests'][number] }
  | { box: 'friends'; notice: Social['notices'][number] }
)

/** Everything that waits, the newest first. */
function itemsOf(social: Social | undefined): Item[] {
  if (!social) return []
  const items: Item[] = [
    ...social.invites.map((invite): Item => ({
      key: `game:${invite.game_id}`,
      ago: invite.seconds_ago,
      box: 'games',
      invite,
    })),
    ...social.requests.map((request): Item => ({
      key: `friend:${request.user_id}`,
      ago: request.seconds_ago,
      box: 'friends',
      request,
    })),
    ...social.notices.map((notice): Item => ({
      key: `notice:${notice.id}`,
      ago: notice.seconds_ago,
      box: 'friends',
      notice,
    })),
  ]
  return items.sort((one, other) => one.ago - other.ago)
}

/** What has been shown already and does not open by itself again. Kept from page to page, not over a reload. */
const useShown = create<{ shown: string[]; add: (keys: string[]) => void; forget: (key: string) => void }>((set) => ({
  shown: [],
  add: (keys) => set(({ shown }) => ({ shown: [...new Set([...shown, ...keys])] })),
  forget: (key) => set(({ shown }) => ({ shown: shown.filter((other) => other !== key) })),
}))

/** The bell of all pages outside a game. What arrives opens under it by itself, without moving anything on the page. */
export function Notifications() {
  const { t } = useTranslation()
  const social = useSocial()
  const { shown, add } = useShown()
  const [open, setOpen] = useState(false)
  const [box, setBox] = useState<Box>('games')
  const here = useRef<HTMLDivElement>(null)
  const answers = useAnswers()
  const items = itemsOf(social.data)
  const arrived = open ? undefined : items.find((item) => !shown.includes(item.key))
  const all = items.map((item) => item.key)
  const close = () => {
    add(all)
    setOpen(false)
    answers.reset()
  }
  const toggle = () => {
    if (open) return close()
    setBox(items[0]?.box ?? 'games')
    add(all)
    setOpen(true)
  }

  useEffect(() => {
    if (!open) return
    const outside = (event: PointerEvent) => !here.current?.contains(event.target as Node) && setOpen(false)
    const escape = (event: KeyboardEvent) => event.key === 'Escape' && setOpen(false)
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [open])

  if (!social.data) return null
  const inBox = items.filter((item) => item.box === box)
  const drop =
    'absolute top-full right-0 z-20 mt-2 flex w-[min(26rem,calc(100vw-2rem))] flex-col gap-2 rounded-lg border-2 border-gold bg-paper p-4 text-ink shadow-2xl shadow-black print:hidden'
  return (
    // "contents": the drop lies under the whole head of the page, not under the small bell.
    <div ref={here} className="contents">
      <button
        className="relative flex items-center justify-center"
        data-bell={items.length}
        aria-label={t('notices.title')}
        aria-expanded={open}
        onClick={toggle}
      >
        <Bell />
        {items.length > 0 && (
          <span className="absolute -top-2 -right-2 min-w-6 rounded-full bg-alarm px-1 text-center text-sm font-bold">
            {items.length}
          </span>
        )}
      </button>
      {open && (
        <section className={drop} aria-label={t('notices.title')} data-drop>
          <h2 className="font-title text-2xl font-bold text-gold">{t('notices.title')}</h2>
          <div className="grid grid-cols-3 gap-2">
            {BOXES.map((name) => {
              const count = items.filter((item) => item.box === name).length
              return (
                <button
                  key={name}
                  className="px-1"
                  data-box={name}
                  aria-pressed={box === name}
                  onClick={() => setBox(name)}
                >
                  {t(`notices.box.${name}`)} {count > 0 && <span className="text-gold">{count}</span>}
                </button>
              )
            })}
          </div>
          <ul className="flex max-h-[60vh] flex-col gap-2 overflow-y-auto">
            {inBox.map((item) => (
              <Entry key={item.key} item={item} answers={answers} />
            ))}
          </ul>
          {!inBox.length && <p className="text-muted">{t(`notices.empty.${box}`)}</p>}
          <Problem error={answers.error} />
        </section>
      )}
      {!open && (arrived || answers.error) && (
        <aside aria-live="polite" className={drop} data-popup>
          {arrived ? (
            <ul>
              <Entry item={arrived} answers={answers} onClose={close} />
            </ul>
          ) : (
            <button className="self-end" onClick={answers.reset}>
              {t('invite.close')}
            </button>
          )}
          <Problem error={answers.error} />
        </aside>
      )}
    </div>
  )
}

/** Joining, saying yes or no, and putting a notice away. */
function useAnswers() {
  const queries = useQueryClient()
  const navigate = useNavigate()
  const forget = useShown((state) => state.forget)
  const askAgain = () => queries.invalidateQueries({ queryKey: ['social'] })
  // Once answered, the same person or room may come again, and then it opens by itself again.
  const join = useMutation({
    mutationFn: (game: string) => api.acceptInvite(game),
    onSuccess: (game) => {
      forget(`game:${game.id}`)
      return navigate(`/game/${game.id}`)
    },
    onSettled: askAgain,
  })
  const decline = useMutation({
    mutationFn: (game: string) => api.declineInvite(game),
    onSuccess: (_, game) => forget(`game:${game}`),
    onSettled: askAgain,
  })
  const dismiss = useMutation({ mutationFn: (id: string) => api.dismissNotice(id), onSettled: askAgain })
  const friendship = useFriendship()
  return {
    join: join.mutate,
    decline: decline.mutate,
    dismiss: dismiss.mutate,
    friend: (userId: string, what: 'accept' | 'remove') =>
      friendship.mutate({ userId, what }, { onSuccess: () => forget(`friend:${userId}`) }),
    busy: join.isPending || decline.isPending || dismiss.isPending || friendship.isPending,
    error: join.error ?? decline.error ?? dismiss.error ?? friendship.error,
    reset: () => [join, decline, dismiss, friendship].forEach((one) => one.reset()),
  }
}

/** One thing that waits. With `onClose` it has opened by itself. */
function Entry({
  item,
  answers,
  onClose,
}: {
  item: Item
  answers: ReturnType<typeof useAnswers>
  onClose?: () => void
}) {
  const { t, i18n } = useTranslation()
  const { busy } = answers
  const choice = (yes: [string, string, () => void], no: [string, string, () => void]) => (
    <div className="flex gap-2">
      <button className="main flex-1" data-action={yes[0]} disabled={busy} onClick={yes[2]}>
        {yes[1]}
      </button>
      <button className="bg-sand-deep" data-action={no[0]} disabled={busy} onClick={no[2]}>
        {no[1]}
      </button>
    </div>
  )
  const line = (title: string, about: string, close?: () => void) => (
    <div className="flex items-start gap-2">
      <p className="flex min-w-0 flex-1 flex-col">
        <b className="wrap-anywhere">{title}</b>
        <small>{about}</small>
      </p>
      {close && (
        <button className="bg-sand-deep" data-action="close" aria-label={t('invite.close')} onClick={close}>
          ×
        </button>
      )}
    </div>
  )
  const when = ago(item.ago, i18n.language)
  let content
  let name: string
  if ('invite' in item) {
    const { invite } = item
    name = invite.from_name
    const about = [
      t(`names:map.${invite.scenario_id}.name`),
      t('invite.target', { count: invite.vp_target }),
      t('invite.seats', { count: invite.open_seats }),
      when,
    ]
    content = (
      <>
        {line(t('invite.from', { name }), about.join(' · '), onClose)}
        {choice(
          ['accept_invite', t('invite.join'), () => answers.join(invite.game_id)],
          ['decline_invite', t('invite.decline'), () => answers.decline(invite.game_id)],
        )}
      </>
    )
  } else if ('request' in item) {
    const { request } = item
    name = request.nickname
    content = (
      <>
        {line(t('friends.asks', { name }), when, onClose)}
        {choice(
          ['accept_friend', t('friends.accept'), () => answers.friend(request.user_id, 'accept')],
          ['decline_friend', t('friends.decline'), () => answers.friend(request.user_id, 'remove')],
        )}
      </>
    )
  } else {
    const { notice } = item
    name = notice.nickname
    content = line(t('notices.accepted', { name }), when, onClose ?? (() => answers.dismiss(notice.id)))
  }
  return (
    <li data-notice={name} className="flex flex-col gap-2 rounded-lg bg-sand p-3">
      {content}
    </li>
  )
}

/** "now", "5 min ago", in the language of the page. */
function ago(seconds: number, language: string): string {
  const words = new Intl.RelativeTimeFormat(language, { numeric: 'auto', style: 'short' })
  if (seconds < 60) return words.format(0, 'second')
  if (seconds < 3600) return words.format(-Math.floor(seconds / 60), 'minute')
  if (seconds < 86400) return words.format(-Math.floor(seconds / 3600), 'hour')
  return words.format(-Math.floor(seconds / 86400), 'day')
}

const Bell = () => (
  <svg viewBox="0 0 24 24" className="size-6 text-gold" fill="currentColor" aria-hidden>
    <path d="M12 2a1.6 1.6 0 0 1 1.6 1.6v.6a6.4 6.4 0 0 1 4.8 6.2v4.3l2 2.7v1.3H3.6v-1.3l2-2.7v-4.3a6.4 6.4 0 0 1 4.8-6.2v-.6A1.6 1.6 0 0 1 12 2ZM9.4 20h5.2a2.6 2.6 0 0 1-5.2 0Z" />
  </svg>
)
