import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, ApiError } from '../api/client'
import type { User } from '../api/types'

const ASK_AGAIN = 5000 // ms. Requests and invitations appear on their own

/** Who is signed in. Nobody is not an error: then the server answers 401. */
async function whoAmI(): Promise<User | null> {
  try {
    return await api.me()
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null
    throw error
  }
}

/** Without retry: false, a page without a server would say nothing for several seconds. */
export const useMe = () => useQuery({ queryKey: ['me'], queryFn: whoAmI, retry: false })

/** My friends, who wants to be one, and who has invited me. Only for somebody who is signed in. */
export function useSocial() {
  const me = useMe()
  return useQuery({ queryKey: ['social'], queryFn: api.social, enabled: Boolean(me.data), refetchInterval: ASK_AGAIN })
}

/** What one person is to me. */
export type Relation = 'friends' | 'asks' | 'asked' | 'none'

export function useRelation(): (userId: string) => Relation {
  const social = useSocial().data
  return (userId) => {
    if (social?.friends.some((one) => one.user_id === userId)) return 'friends'
    if (social?.requests.some((one) => one.user_id === userId)) return 'asks'
    return social?.sent.includes(userId) ? 'asked' : 'none'
  }
}

/** Asking, saying yes, and saying no or ending a friendship. One at a time. */
export function useFriendship() {
  const queries = useQueryClient()
  return useMutation({
    mutationFn: ({ userId, what }: { userId: string; what: 'ask' | 'accept' | 'remove' }) => {
      const request = { ask: api.askFriend, accept: api.acceptFriend, remove: api.removeFriend }[what]
      return request(userId)
    },
    onSettled: () => queries.invalidateQueries({ queryKey: ['social'] }),
  })
}
