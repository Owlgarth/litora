import { useMutation, useQuery } from '@tanstack/react-query'
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { api } from '../api/client'
import { Page, Panel, Problem } from './Page'

/** `/test`: all prepared positions. */
export function TestPage() {
  const { t } = useTranslation()
  const { data = [], error, isPending } = useQuery({ queryKey: ['situations'], queryFn: api.situations, retry: false })
  const groups = [...new Set(data.map((situation) => situation.group))]
  return (
    <Page ready={!isPending} title={t('test.title')}>
      {error && (
        <Panel title={t('test.title')}>
          <Problem error={error} />
        </Panel>
      )}
      {groups.map((group) => (
        <Panel key={group} title={t(`test.group_${group}`)}>
          <ul className="grid gap-2 sm:grid-cols-2">
            {data
              .filter((situation) => situation.group === group)
              .map(({ name, shows }) => (
                <li key={name}>
                  <Link
                    to={`/test/${name}`}
                    data-situation={name}
                    className="block h-full rounded-lg bg-sand px-3 py-2 hover:bg-sand-deep"
                  >
                    <b className="block wrap-anywhere">{name}</b>
                    <small>{shows}</small>
                  </Link>
                </li>
              ))}
          </ul>
        </Panel>
      ))}
    </Page>
  )
}

/** `/test/:name`: makes a game with this position and goes there. */
export function OpenSituation() {
  const { t } = useTranslation()
  const { name = '' } = useParams()
  const { search } = useLocation()
  const navigate = useNavigate()
  const { mutate, error } = useMutation({
    mutationFn: api.createTestGame,
    // The words after the question mark stay, for example ?style=Blocks.
    onSuccess: (game) => navigate(`/game/${game.id}${search}`, { replace: true }),
  })
  useEffect(() => {
    // Not at once: while developing, React runs every effect twice, and only one game may be made.
    const start = window.setTimeout(() => mutate(name))
    return () => window.clearTimeout(start)
  }, [mutate, name])
  if (!error) return <Page ready={false}>{null}</Page>
  return (
    <Page ready title={t('test.title')}>
      <Panel title={name}>
        <Problem error={error} />
        <Link to="/test" className="self-start py-2 underline">
          {t('test.other')}
        </Link>
      </Panel>
    </Page>
  )
}
