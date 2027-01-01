import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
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
  const code = useMutation({ mutationFn: api.createDeviceCode })
  const signOut = useMutation({ mutationFn: api.signOut, onSuccess: () => queries.resetQueries() })
  return (
    <Panel title={t('start.hello', { name: user.nickname })}>
      <small className="wrap-anywhere">{t('account.signed_as', { login: user.login })}</small>
      <button aria-expanded={changing} data-action="change_password" onClick={() => setChanging(!changing)}>
        {t('account.change_password')}
      </button>
      {changing && <NewPassword user={user} />}
      <button disabled={code.isPending} onClick={() => code.mutate()}>
        {t('start.get_code')}
      </button>
      {code.data && (
        <output className="text-center text-2xl font-bold tracking-widest">
          {`${code.data.code.slice(0, 4)}-${code.data.code.slice(4)}`}
        </output>
      )}
      <button data-action="sign_out" disabled={signOut.isPending} onClick={() => signOut.mutate()}>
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
