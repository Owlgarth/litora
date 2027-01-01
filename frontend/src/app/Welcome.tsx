import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { api } from '../api/client'
import type { User } from '../api/types'
import { Field } from './Field'
import { Panel, Problem } from './Page'

// As on the server
export const SHORTEST_PASSWORD = 8
const AN_EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/
const EMAIL = { type: 'email', maxLength: 254, autoCapitalize: 'none', autoCorrect: 'off', spellCheck: false } as const
export const PASSWORD = { type: 'password', maxLength: 128 } as const

/** Nobody is signed in: with a profile, a new one, or the code of another device. */
export function Welcome() {
  const { t } = useTranslation()
  const [fresh, setFresh] = useState(false)
  const tab = (value: boolean, name: string, text: string) => (
    <button type="button" aria-pressed={fresh === value} data-tab={name} onClick={() => setFresh(value)}>
      {text}
    </button>
  )
  return (
    <div className="w-full max-w-md self-center">
      <Panel title={t('account.welcome')}>
        <div className="grid grid-cols-2 gap-2">
          {tab(false, 'sign_in', t('account.sign_in'))}
          {tab(true, 'new_profile', t('account.new_profile'))}
        </div>
        {fresh ? <NewProfile /> : <SignIn />}
        <OtherDevice />
        <Link to="/rules" className="self-start py-2 underline">
          {t('start.read_rules')}
        </Link>
      </Panel>
    </div>
  )
}

/** Everything on the page belongs to the person, so all of it is asked again. */
function useSignedIn() {
  const queries = useQueryClient()
  return () => queries.resetQueries()
}

const onSubmit = (send: () => void) => (event: FormEvent) => {
  event.preventDefault()
  send()
}

function SignIn() {
  const { t } = useTranslation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const signIn = useMutation({ mutationFn: api.signIn, onSuccess: useSignedIn() })
  return (
    <form className="flex flex-col gap-3" onSubmit={onSubmit(() => signIn.mutate({ email, password }))}>
      <Field
        {...EMAIL}
        label={t('account.email')}
        name="email"
        autoComplete="username"
        value={email}
        onChange={setEmail}
      />
      <Field
        {...PASSWORD}
        label={t('account.password')}
        name="password"
        autoComplete="current-password"
        value={password}
        onChange={setPassword}
      />
      <button type="submit" className="main" disabled={signIn.isPending || !email.trim() || !password}>
        {t('account.sign_in')}
      </button>
      <Problem error={signIn.error} />
    </form>
  )
}

/** The email and the password that somebody chooses. */
function useNewSignIn() {
  const { t } = useTranslation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const ready = AN_EMAIL.test(email.trim()) && password.length >= SHORTEST_PASSWORD
  const fields = (
    <>
      <Field
        {...EMAIL}
        label={t('account.email')}
        hint={t('account.email_hint')}
        name="email"
        autoComplete="username"
        value={email}
        onChange={setEmail}
      />
      <Field
        {...PASSWORD}
        label={t('account.password')}
        hint={t('account.password_hint', { min: SHORTEST_PASSWORD })}
        name="password"
        autoComplete="new-password"
        value={password}
        onChange={setPassword}
      />
    </>
  )
  return { email, password, ready, fields }
}

function NewProfile() {
  const { t } = useTranslation()
  const [nickname, setNickname] = useState('')
  const { email, password, ready, fields } = useNewSignIn()
  const register = useMutation({ mutationFn: api.register, onSuccess: useSignedIn() })
  const send = () => register.mutate({ nickname: nickname.trim(), email, password })
  return (
    <form className="flex flex-col gap-3" onSubmit={onSubmit(send)}>
      <Field
        label={t('account.username')}
        hint={t('account.username_hint')}
        name="nickname"
        autoComplete="nickname"
        maxLength={20}
        value={nickname}
        onChange={setNickname}
      />
      {fields}
      <button type="submit" className="main" disabled={register.isPending || nickname.trim().length < 2 || !ready}>
        {t('account.create')}
      </button>
      <Problem error={register.error} />
      <small>{t('account.recovery')}</small>
    </form>
  )
}

/** For somebody who signed in with only a nickname, before there were passwords. Their games stay. */
export function AddEmail({ user }: { user: User }) {
  const { t } = useTranslation()
  const { email, password, ready, fields } = useNewSignIn()
  const add = useMutation({ mutationFn: api.addEmail, onSuccess: useSignedIn() })
  return (
    <div className="w-full max-w-md self-center">
      <Panel title={t('account.one_more', { name: user.nickname })}>
        <p>{t('account.one_more_about')}</p>
        <form className="flex flex-col gap-3" onSubmit={onSubmit(() => add.mutate({ email, password }))}>
          {fields}
          <button type="submit" className="main" disabled={add.isPending || !ready}>
            {t('account.save')}
          </button>
          <Problem error={add.error} />
        </form>
      </Panel>
    </div>
  )
}

function OtherDevice() {
  const { t } = useTranslation()
  const [code, setCode] = useState('')
  const use = useMutation({ mutationFn: api.useDeviceCode, onSuccess: useSignedIn() })
  return (
    <details>
      <summary className="cursor-pointer py-2">{t('start.other_device')}</summary>
      <form className="flex flex-col gap-2" onSubmit={onSubmit(() => use.mutate(code.trim()))}>
        <Field
          label={t('start.code')}
          maxLength={12}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          className="uppercase tracking-widest"
          value={code}
          onChange={setCode}
        />
        <button type="submit" disabled={use.isPending || code.trim().length < 8}>
          {t('start.use_code')}
        </button>
        <Problem error={use.error} />
      </form>
    </details>
  )
}
