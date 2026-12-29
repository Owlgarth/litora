// Building without the drawer: what the server offers in each place, so that a tap on the map can ask what to build.
import type { Command, View } from '../api/types'
import type { Ghost } from '../board/FlatBoard'
import { PRICES } from './parts'

export type Offer = {
  what: keyof typeof PRICES
  /** The key of the name. */
  text: string
  ghost: Ghost['kind']
  affordable: boolean
  command: Command
}

/** All places where I could build now, also if I have too few cards for it. */
export function offersByPlace({ legal }: View): Map<string, Offer[]> {
  const places = new Map<string, Offer[]>()
  const { build, knights } = legal
  if (!build || !knights) return places
  const add = (ids: string[], offer: (id: string) => Offer) => {
    for (const id of ids) places.set(id, [...(places.get(id) ?? []), offer(id)])
  }
  for (const what of ['road', 'ship'] as const) {
    const { edges, affordable } = build[what]
    const text = `names:piece.${what}`
    add(edges, (edge) => ({ what, text, ghost: what, affordable, command: { kind: `build_${what}`, edge } }))
  }
  for (const what of ['settlement', 'city', 'city_wall'] as const) {
    const { vertices, affordable } = build[what]
    const text = `names:piece.${what}`
    const ghost = what === 'city_wall' ? 'mark' : what
    add(vertices, (vertex) => ({ what, text, ghost, affordable, command: { kind: `build_${what}`, vertex } }))
  }
  const { vertices, affordable } = knights.recruit
  add(vertices, (vertex) => ({
    what: 'recruit',
    text: 'names:piece.knight',
    ghost: 'knight',
    affordable,
    command: { kind: 'recruit_knight', vertex },
  }))
  return places
}
