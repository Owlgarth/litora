import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { api, ApiError } from '../api/client'
import type { Game, User } from '../api/types'
import { Page, Panel, Problem } from './Page'
import { TutorialButton } from './TutorialButton'

/** Who is signed in. Nobody is not an error: then the server answers 401. */
async function whoAmI(): Promise<User | null> {
  try {
    return await api.me()
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null
    throw error
  }
}

export function StartPage() {
  const { t } = useTranslation()
  const queries = useQueryClient()
  // Without retry: false, a page without a server would say nothing for several seconds.
  const me = useQuery({ queryKey: ['me'], queryFn: whoAmI, retry: false })
  const games = useQuery({ queryKey: ['games'], queryFn: api.games, enabled: Boolean(me.data) })
  const features = useQuery({ queryKey: ['features'], queryFn: api.features, enabled: Boolean(me.data) })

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
        <SignIn />
      </Page>
    )
  }
  return (
    <Page ready={!games.isPending && !features.isPending}>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,20rem),1fr))] items-start gap-5">
        <Play />
        <Learn first={games.data?.length === 0} />
        <MyGames games={games.data ?? []} error={games.error} />
        <Hello user={me.data} testing={features.data?.test_tools ?? false} />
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

function SignIn() {
  const { t } = useTranslation()
  const queries = useQueryClient()
  // Everything on the page belongs to the person, so all of it is asked again.
  const onSuccess = () => queries.resetQueries()
  const signIn = useMutation({ mutationFn: api.signIn, onSuccess })
  const useCode = useMutation({ mutationFn: api.useDeviceCode, onSuccess })
  const busy = signIn.isPending || useCode.isPending
  return (
    <div className="w-full max-w-md self-center">
      <Panel title={t('start.who')}>
        <OneField
          label={t('start.name')}
          button={t('start.sign_in')}
          shortest={2}
          longest={20}
          main
          busy={busy}
          error={signIn.error}
          onSend={signIn.mutate}
        />
        <details>
          <summary className="cursor-pointer py-2">{t('start.other_device')}</summary>
          <OneField
            label={t('start.code')}
            button={t('start.use_code')}
            shortest={8}
            longest={12}
            code
            busy={busy}
            error={useCode.error}
            onSend={useCode.mutate}
          />
        </details>
        <Link to="/rules" className="self-start py-2 underline">
          {t('start.read_rules')}
        </Link>
      </Panel>
    </div>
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

function MyGames({ games, error }: { games: Game[]; error: unknown }) {
  const { t } = useTranslation()
  let content: ReactNode = <p className="text-muted">{t('start.no_games')}</p>
  if (error) content = <Problem error={error} />
  else if (games.length) {
    content = (
      <ul className="flex flex-col gap-2">
        {games.map((game) => (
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

function Hello({ user, testing }: { user: User; testing: boolean }) {
  const { t } = useTranslation()
  const queries = useQueryClient()
  const code = useMutation({ mutationFn: api.createDeviceCode })
  const signOut = useMutation({ mutationFn: api.signOut, onSuccess: () => queries.resetQueries() })
  return (
    <Panel title={t('start.hello', { name: user.nickname })}>
      <button disabled={code.isPending} onClick={() => code.mutate()}>
        {t('start.get_code')}
      </button>
      {code.data && (
        <output className="text-center text-2xl font-bold tracking-widest">
          {`${code.data.code.slice(0, 4)}-${code.data.code.slice(4)}`}
        </output>
      )}
      <button disabled={signOut.isPending} onClick={() => signOut.mutate()}>
        {t('start.sign_out')}
      </button>
      <Problem error={code.error ?? signOut.error} />
      {testing && (
        <Link to="/test" className="py-2 text-center underline">
          {t('test.title')}
        </Link>
      )}
    </Panel>
  )
}
