import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { api } from '../api/client'
import type { Game } from '../api/types'
import { useMe } from './account'
import { Friends } from './Friends'
import { Page, Panel, Problem } from './Page'
import { PlayedGames } from './PlayedGames'
import { Profile } from './Profile'
import { TutorialButton } from './TutorialButton'
import { AddEmail, Welcome } from './Welcome'

export function StartPage() {
  const { t } = useTranslation()
  const queries = useQueryClient()
  const me = useMe()
  const signedIn = Boolean(me.data?.email)
  const games = useQuery({ queryKey: ['games'], queryFn: api.games, enabled: signedIn })
  const features = useQuery({ queryKey: ['features'], queryFn: api.features, enabled: signedIn })

  if (me.isError) {
    return (
      <Page ready>
        <Panel title={t('server.failed')}>
          <button
            className="main self-start"
            disabled={me.isFetching}
            onClick={() => void queries.refetchQueries({ queryKey: ['me'] })}
          >
            {t('server.again')}
          </button>
        </Panel>
      </Page>
    )
  }
  if (me.isPending) return <Page ready={false}>{null}</Page>
  if (!me.data) {
    return (
      <Page ready>
        <Welcome />
      </Page>
    )
  }
  if (!me.data.email) {
    return (
      <Page ready>
        <AddEmail user={me.data} />
      </Page>
    )
  }
  return (
    <Page ready={!games.isPending && !features.isPending}>
      {/* Play, games, people */}
      <div className="grid items-start gap-5 md:grid-cols-2 lg:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-5">
          <Play />
          <Learn first={games.data?.length === 0} />
        </div>
        <div className="flex min-w-0 flex-col gap-5">
          <MyGames games={games.data ?? []} error={games.error} />
          <PlayedGames />
        </div>
        <div className="flex min-w-0 flex-col gap-5">
          <Friends />
          <Profile user={me.data} testing={features.data?.test_tools ?? false} />
        </div>
      </div>
    </Page>
  )
}

/** One field and one button. The Enter key works too. */
function OneField({
  label,
  button,
  start = '',
  shortest,
  longest,
  main,
  code,
  busy,
  error,
  onSend,
}: {
  label: string
  button: string
  start?: string
  shortest: number
  longest: number
  main?: boolean
  code?: boolean
  busy: boolean
  error: unknown
  onSend: (text: string) => void
}) {
  const [text, setText] = useState(start)
  const send = (event: FormEvent) => {
    event.preventDefault()
    onSend(text.trim())
  }
  return (
    <form onSubmit={send} className="flex flex-col gap-2">
      <label className="flex flex-col gap-1">
        <small>{label}</small>
        <input
          value={text}
          maxLength={longest}
          autoComplete="off"
          autoCapitalize={code ? 'characters' : 'words'}
          spellCheck={false}
          className={code ? 'uppercase tracking-widest' : ''}
          onChange={(event) => setText(event.target.value)}
        />
      </label>
      <button type="submit" className={main ? 'main' : ''} disabled={busy || text.trim().length < shortest}>
        {button}
      </button>
      <Problem error={error} />
    </form>
  )
}

function Play() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [words] = useSearchParams()
  const open = (game: Game) => navigate(`/game/${game.id}`)
  const create = useMutation({ mutationFn: api.createGame, onSuccess: open })
  const join = useMutation({ mutationFn: (code: string) => api.joinGame(code), onSuccess: open })
  const busy = create.isPending || join.isPending
  return (
    <Panel title={t('start.play')}>
      <button className="main" data-action="create_game" disabled={busy} onClick={() => create.mutate()}>
        {t('start.create')}
      </button>
      <Problem error={create.error} />
      <OneField
        label={t('start.invite')}
        button={t('start.join')}
        start={words.get('join') ?? ''}
        shortest={6}
        longest={6}
        code
        busy={busy}
        error={join.error}
        onSend={join.mutate}
      />
    </Panel>
  )
}

/** For somebody who has never played. */
function Learn({ first }: { first: boolean }) {
  const { t } = useTranslation()
  return (
    <Panel title={t('start.learn')}>
      <p className="text-muted">{t('start.learn_about')}</p>
      <TutorialButton main={first} />
      <Link to="/rules" data-action="rules" className="py-2 text-center underline">
        {t('start.read_rules')}
      </Link>
    </Panel>
  )
}

/** Waiting or running. What has come to an end is in the list of played games. */
function MyGames({ games, error }: { games: Game[]; error: unknown }) {
  const { t } = useTranslation()
  const open = games.filter((game) => game.status === 'lobby' || game.status === 'in_progress')
  let content: ReactNode = <p className="text-muted">{t('start.no_games')}</p>
  if (error) content = <Problem error={error} />
  else if (open.length) {
    content = (
      <ul className="flex flex-col gap-2">
        {open.map((game) => (
          <li key={game.id}>
            <Link to={`/game/${game.id}`} className="block rounded-lg bg-sand px-3 py-2 hover:bg-sand-deep">
              <span className="flex justify-between gap-3">
                <b>{game.is_test ? t('test.mark') : t(`names:map.${game.scenario_id}.name`)}</b>
                <span>{t(`start.status_${game.status}`)}</span>
              </span>
              <small>{game.seats.flatMap((seat) => seat.name ?? []).join(', ')}</small>
            </Link>
          </li>
        ))}
      </ul>
    )
  }
  return <Panel title={t('start.my_games')}>{content}</Panel>
}
