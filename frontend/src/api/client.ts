import type { components } from './generated/openapi'
import type {
  Asked,
  ColorKey,
  Comment,
  DeviceCode,
  Features,
  Game,
  Lesson,
  Played,
  Scenario,
  Situation,
  Social,
  User,
} from './types'

/** The server refused a request, or did not answer at all. `t('errors:' + code)` has a sentence for the code. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly details: Record<string, unknown> = {},
  ) {
    super(`${status} ${code}`)
  }
}

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
type ErrorAnswer = { error?: { code: string; details?: Record<string, unknown> } } | null

async function request<T>(method: Method, path: string, body?: unknown): Promise<T> {
  let response: Response
  try {
    response = await fetch(`/api/v1${path}`, {
      method,
      ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    })
  } catch {
    throw new ApiError(0, 'INTERNAL') // no connection
  }
  if (!response.ok) {
    const answer = (await response.json().catch(() => null)) as ErrorAnswer
    if (answer?.error) throw new ApiError(response.status, answer.error.code, answer.error.details)
    throw new ApiError(response.status, response.status === 422 ? 'INVALID_PARAMS' : 'INTERNAL')
  }
  return (response.status === 204 ? undefined : await response.json()) as T
}

export type GameChanges = Partial<Pick<Game, 'scenario_id' | 'player_count' | 'vp_target'>> & {
  timers?: Partial<Game['timers']>
}

export type BotChanges = Partial<components['schemas']['BotChange']>
export type BotLevel = components['schemas']['BotLevel']
export type BotEffort = components['schemas']['BotEffort']

/** One function for each path of the server. */
export const api = {
  features: () => request<Features>('GET', '/features'),

  me: () => request<User>('GET', '/me'),
  register: (profile: { nickname: string; email: string; password: string }) =>
    request<User>('POST', '/accounts', profile),
  signIn: (who: { email: string; password: string }) => request<User>('POST', '/session', who),
  addEmail: (who: { email: string; password: string }) => request<User>('PUT', '/me/email', who),
  changePassword: (passwords: { current_password: string | null; new_password: string }) =>
    request<undefined>('PUT', '/me/password', passwords),
  signOut: () => request<undefined>('DELETE', '/session'),
  createDeviceCode: () => request<DeviceCode>('POST', '/session/device-code'),
  deviceCode: () => request<{ expires_at: string | null }>('GET', '/session/device-code'),
  deleteDeviceCode: () => request<undefined>('DELETE', '/session/device-code'),
  useDeviceCode: (code: string) => request<User>('POST', '/session/device', { code }),

  social: () => request<Social>('GET', '/social'),
  askFriend: (userId: string) => request<undefined>('POST', '/friends', { user_id: userId }),
  dismissNotice: (id: string) => request<undefined>('DELETE', `/notifications/${id}`),
  askFriendByName: (nickname: string) => request<Asked>('POST', '/friends/by-name', { nickname }),
  acceptFriend: (userId: string) => request<undefined>('PUT', `/friends/${userId}`),
  removeFriend: (userId: string) => request<undefined>('DELETE', `/friends/${userId}`),
  history: () => request<Played[]>('GET', '/history'),
  invite: (gameId: string, userId: string) =>
    request<undefined>('POST', `/games/${gameId}/invites`, { user_id: userId }),
  acceptInvite: (gameId: string) => request<Game>('POST', `/games/${gameId}/invites/me/accept`),
  declineInvite: (gameId: string) => request<undefined>('DELETE', `/games/${gameId}/invites/me`),

  scenarios: () => request<Scenario[]>('GET', '/scenarios'),
  games: () => request<Game[]>('GET', '/games'),
  game: (id: string) => request<Game>('GET', `/games/${id}`),
  createGame: () => request<Game>('POST', '/games'),
  joinGame: (code: string, seat?: number) =>
    request<Game>('POST', `/games/code/${encodeURIComponent(code)}/join`, { seat: seat ?? null }),
  changeGame: (id: string, changes: GameChanges) => request<Game>('PATCH', `/games/${id}`, changes),
  setSeat: (id: string, seat: number, type: 'open' | 'bot', difficulty?: BotLevel, effort?: BotEffort) =>
    request<Game>('PUT', `/games/${id}/seats/${seat}`, { type, difficulty, effort }),
  changeBotColor: (id: string, seat: number, color_key: ColorKey) =>
    request<Game>('PATCH', `/games/${id}/seats/${seat}/color`, { color_key }),
  changeBots: (id: string, changes: BotChanges) => request<undefined>('PATCH', `/games/${id}/bots`, changes),
  changeMine: (id: string, changes: { seat?: number; color_key?: ColorKey }) =>
    request<Game>('PATCH', `/games/${id}/seats/me`, changes),
  talk: (id: string, text: string) => request<undefined>('POST', `/games/${id}/talk`, { text }),
  startGame: (id: string) => request<Game>('POST', `/games/${id}/start`),
  leaveGame: (id: string) => request<undefined>('POST', `/games/${id}/leave`),

  giveToBot: (id: string, seat: number) => request<undefined>('POST', `/games/${id}/seats/${seat}/bot`, {}),
  takeBack: (id: string) => request<undefined>('POST', `/games/${id}/seats/me/return`),
  endGame: (id: string) => request<undefined>('POST', `/games/${id}/end`),
  dice: (id: string) => request<{ counts: Record<number, number> }>('GET', `/games/${id}/dice`),
  comments: (id: string) => request<Comment[]>('GET', `/games/${id}/comments`),
  report: (id: string, text: string) => request<undefined>('POST', `/games/${id}/reports`, { text }),

  lessons: () => request<Lesson[]>('GET', '/tutorial/lessons'),
  startTutorial: () => request<Game>('POST', '/tutorial/games'),

  situations: () => request<Situation[]>('GET', '/test/situations'),
  createTestGame: (situation: string) => request<Game>('POST', '/test/games', { situation }),
  changeTestGame: (id: string, change: string, data: Record<string, unknown>) =>
    request<undefined>('POST', `/test/games/${id}/changes`, { change, data }),
}
