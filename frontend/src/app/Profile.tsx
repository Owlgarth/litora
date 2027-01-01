import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { api } from '../api/client'
import type { User } from '../api/types'
import { Field } from './Field'
import { Panel, Problem } from './Page'
import { PASSWORD, SHORTEST_PASSWORD } from './Welcome'

/** My profile: the password, other devices and signing out. */
export function Profile({ user, testing }: { user: User; testing: boolean }) {
  const { t } = useTranslation()
  const queries = useQueryClient()
  const [changing, setChanging] = useState(false)
  const code = useMutation({
    mutationFn: async () => {
      const made = await api.createDeviceCode()
      // The clock of this device can be wrong, so the end is counted from the seconds that are left.
      return { ...made, until: Date.now() + made.seconds_left * 1000 }
    },
  })
  const remove = useMutation({ mutationFn: api.deleteDeviceCode, onSuccess: () => code.reset() })
  const signOut = useMutation({ mutationFn: api.signOut, onSuccess: () => queries.resetQueries() })
  return (
    <Panel title={t('start.hello', { name: user.nickname })}>
      <small className="wrap-anywhere">{t('account.signed_as', { login: user.login })}</small>
      <button aria-expanded={changing} data-action="change_password" onClick={() => setChanging(!changing)}>
        {t('account.change_password')}
      </button>
      {changing && <NewPassword user={user} />}
      <button data-action="get_code" disabled={code.isPending} onClick={() => code.mutate()}>
        {t('start.get_code')}
      </button>
      {code.data && (
        <DeviceCode key={code.data.code} {...code.data} busy={remove.isPending} onDelete={() => remove.mutate()} />
      )}
      <button data-action="sign_out" disabled={signOut.isPending} onClick={() => signOut.mutate()}>
        {t('start.sign_out')}
      </button>
      <Problem error={code.error ?? remove.error ?? signOut.error} />
      {testing && (
        <Link to="/test" className="py-2 text-center underline">
          {t('test.title')}
        </Link>
      )}
    </Panel>
  )
}

/** The code while it works. It goes away when its time is over, and when another device has used it. */
function DeviceCode(props: { code: string; expires_at: string; until: number; busy: boolean; onDelete: () => void }) {
  const { t } = useTranslation()
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(timer)
  }, [])
  const seconds = Math.max(0, Math.ceil((props.until - now) / 1000))
  const server = useQuery({
    queryKey: ['device-code', props.code],
    queryFn: api.deviceCode,
    enabled: seconds > 0,
    refetchInterval: 3000,
  })
  if (!seconds || (server.data && server.data.expires_at !== props.expires_at)) return null
  const time = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
  return (
    <div className="flex flex-col gap-2" data-device-code>
      <output className="text-center text-2xl font-bold tracking-widest">
        {`${props.code.slice(0, 4)}-${props.code.slice(4)}`}
      </output>
      <small className="text-center text-muted">{t('account.code_left', { time })}</small>
      <button data-action="delete_code" disabled={props.busy} onClick={props.onDelete}>
        {t('account.code_delete')}
      </button>
    </div>
  )
}

function NewPassword({ user }: { user: User }) {
  const { t } = useTranslation()
  const queries = useQueryClient()
  const [current, setCurrent] = useState('')
  const [password, setPassword] = useState('')
  const change = useMutation({
    mutationFn: api.changePassword,
    onSuccess: () => {
      setCurrent('')
      setPassword('')
      return queries.invalidateQueries({ queryKey: ['me'] })
    },
  })
  const ready = password.length >= SHORTEST_PASSWORD && (!user.password_needed || current !== '')
  const send = (event: FormEvent) => {
    event.preventDefault()
    change.mutate({ current_password: user.password_needed ? current : null, new_password: password })
  }
  return (
    <form className="flex flex-col gap-2" onSubmit={send}>
      {/* A password manager needs to know whose password this is. */}
      <input type="text" name="username" autoComplete="username" value={user.login ?? ''} readOnly hidden />
      {user.password_needed && (
        <Field
          {...PASSWORD}
          label={t('account.current_password')}
          name="current-password"
          autoComplete="current-password"
          value={current}
          onChange={setCurrent}
        />
      )}
      <Field
        {...PASSWORD}
        label={t('account.new_password')}
        hint={t('account.password_hint', { min: SHORTEST_PASSWORD })}
        name="new-password"
        autoComplete="new-password"
        value={password}
        onChange={setPassword}
      />
      <button type="submit" disabled={change.isPending || !ready}>
        {t('account.save')}
      </button>
      {change.isSuccess && (
        <p role="status" className="font-semibold text-good">
          {t('account.password_changed')}
        </p>
      )}
      <Problem error={change.error} />
    </form>
  )
}
