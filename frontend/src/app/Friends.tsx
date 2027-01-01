import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../api/client'
import type { Person } from '../api/types'
import { useFriendship, useSocial } from './account'
import { Field } from './Field'
import { Panel, Problem } from './Page'

/** My friends on the start page, and who would like to be one. */
export function Friends() {
  const { t } = useTranslation()
  const social = useSocial()
  const friendship = useFriendship()
  const { friends = [], requests = [] } = social.data ?? {}
  return (
    <Panel title={t('friends.title')}>
      {requests.map(({ user_id, nickname }) => (
        <div key={user_id} data-request={nickname} className="flex flex-col gap-2 rounded-lg bg-sand p-3">
          <b className="wrap-anywhere">{t('friends.asks', { name: nickname })}</b>
          <div className="flex gap-2">
            <button
              className="main"
              data-action="accept_friend"
              disabled={friendship.isPending}
              onClick={() => friendship.mutate({ userId: user_id, what: 'accept' })}
            >
              {t('friends.accept')}
            </button>
            <button
              className="bg-sand-deep"
              data-action="decline_friend"
              disabled={friendship.isPending}
              onClick={() => friendship.mutate({ userId: user_id, what: 'remove' })}
            >
              {t('friends.decline')}
            </button>
          </div>
        </div>
      ))}
      {friends.length > 0 && (
        <ul className="flex max-h-[40vh] flex-col gap-2 overflow-y-auto">
          {friends.map((friend) => (
            <Friend key={friend.user_id} friend={friend} friendship={friendship} />
          ))}
        </ul>
      )}
      {social.data && !friends.length && <p className="text-muted">{t('friends.none')}</p>}
      <Problem error={friendship.error ?? social.error} />
      <AddByName />
    </Panel>
  )
}

/** For somebody whose name I know: they get a request, and say yes or no. */
function AddByName() {
  const { t } = useTranslation()
  const queries = useQueryClient()
  const [name, setName] = useState('')
  const add = useMutation({
    mutationFn: api.askFriendByName,
    onSuccess: () => setName(''),
    onSettled: () => queries.invalidateQueries({ queryKey: ['social'] }),
  })
  const send = (event: FormEvent) => {
    event.preventDefault()
    add.mutate(name.trim())
  }
  return (
    <form className="flex flex-col gap-2" onSubmit={send}>
      <div className="flex items-end gap-2">
        <div className="flex min-w-0 flex-1 flex-col">
          <Field
            label={t('friends.by_name')}
            name="friend-nickname"
            autoComplete="off"
            maxLength={24}
            value={name}
            onChange={setName}
          />
        </div>
        <button type="submit" data-action="add_by_name" disabled={add.isPending || name.trim().length < 2}>
          {t('friends.add')}
        </button>
      </div>
      {add.data && (
        <p role="status" data-asked={add.data.nickname} className="font-semibold text-good wrap-anywhere">
          {t(add.data.friends ? 'friends.now_friends' : 'friends.asked_of', { name: add.data.nickname })}
        </p>
      )}
      <Problem error={add.error} />
    </form>
  )
}

/** Ending a friendship takes a second tap. */
function Friend({ friend, friendship }: { friend: Person; friendship: ReturnType<typeof useFriendship> }) {
  const { t } = useTranslation()
  const [sure, setSure] = useState(false)
  return (
    <li data-friend={friend.nickname} className="flex flex-wrap items-center gap-2">
      <span className="min-w-0 flex-1 wrap-anywhere">{friend.nickname}</span>
      {sure ? (
        <>
          <button
            data-action="remove_friend_now"
            disabled={friendship.isPending}
            onClick={() => friendship.mutate({ userId: friend.user_id, what: 'remove' })}
          >
            {t('friends.really')}
          </button>
          <button onClick={() => setSure(false)}>{t('friends.keep')}</button>
        </>
      ) : (
        <button data-action="remove_friend" onClick={() => setSure(true)}>
          {t('friends.remove')}
        </button>
      )}
    </li>
  )
}
