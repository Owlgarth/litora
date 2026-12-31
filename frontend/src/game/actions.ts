// How something is started, from a drawer, a key or a small button at the bottom. If there is only one place for it, it is
// sent at once. Otherwise the map asks.
import type { PlayableCard, View } from '../api/types'
import { openDrawer, send, setMode } from '../store/game'
import type { Mode, Track } from './mode'

export const begin = (mode: Mode) => {
  openDrawer(null)
  setMode(mode)
}

export function startWarden({ legal }: View, what: 'recruit' | 'activate' | 'promote') {
  if (what === 'recruit') return begin({ kind: 'build', what: 'knight' })
  const [only, ...others] = legal.knights?.[what].vertices ?? []
  if (others.length) return begin({ kind: 'warden_pick', act: what })
  openDrawer(null)
  send({ kind: `${what}_knight`, vertex: only })
}

export function buyLevel({ legal }: View, track: Track) {
  const [only, ...others] = legal.improve?.[track]?.metropolis_vertices ?? []
  if (others.length) return begin({ kind: 'capital', track })
  openDrawer(null)
  send({ kind: 'improve_city', track, metropolis_vertex: only ?? null })
}

export const playCard = (card: PlayableCard, params: Record<string, unknown>) => {
  openDrawer(null)
  send({ kind: 'play_progress_card', card_id: card.card_id, params })
}

/** Cards that ask for something before they are played, by the name of the parameter. All others ask on the map. */
const IN_THE_DRAWER = ['card_type', 'resource', 'commodity', 'target', 'marked_die', 'track']
export function startCard(card: PlayableCard) {
  const [first] = Object.keys(card.param_options)
  if (!first) playCard(card, {})
  else if (IN_THE_DRAWER.includes(first)) openDrawer({ tab: 'cards', card: card.card_id })
  else begin({ kind: 'card', card, params: {} })
}
