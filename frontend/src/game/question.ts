import type { Command, OpenDecision, PlayableCard, View } from '../api/types'
import type { Ghost, Target } from '../board/FlatBoard'
import type { BoardMap } from '../board/geometry'
import type { Mode, Track } from './mode'

type Values = Record<string, unknown>
/** Payloads for questions that follow by themselves, by the kind of the decision. */
export type Answers = Record<string, Values>
export type Step =
  | { send: Command; answers?: Answers } // a command
  | { answer: Values; answers?: Answers } // the answer to my first open decision
  | { mode: Mode } // the next question
/** `text` is the key of a sentence. With a `seat`, the button also shows the colour and the hand of this player. */
export type Choice = { text: string; values?: Values; step: Step; seat?: number }
export type Question = {
  text: string
  values?: Values
  /** The name of this track belongs into the sentence. */
  track?: Track
  targets: Target[]
  ghost: Ghost['kind']
  /** Another ghost than `ghost`, if it depends on the place. */
  ghostAt?: (id: string) => Ghost['kind']
  /** The level of a Warden as ghost. */
  level?: number
  /** What a tap does. */
  pick: (id: string) => Step
  /** Another sentence as soon as a place is chosen. */
  chosenText?: string
  /** Buttons for a chosen place, if there is more than one thing to do. */
  choices?: (id: string) => Choice[]
  /** Buttons that need no place. */
  extra?: Choice[]
  /** The rules ask for it, so it cannot be cancelled. */
  forced?: boolean
}

const paths = (ids: string[]): Target[] => ids.map((id) => ({ id, look: 'path' }))
/** Crossings. If something stands there already, the mark goes around it. */
function crossings(view: View, ids: string[]): Target[] {
  const used = new Set([...view.board.buildings, ...view.board.knights].map((piece) => piece.vertex))
  return ids.map((id) => ({ id, look: used.has(id) ? 'push' : 'spot' }))
}

/** The one question that the page asks now, or null. */
export function questionOf(view: View, map: BoardMap, mode: Mode): Question | null {
  const { legal } = view
  if (legal.decisions[0]) return decision(view, map, mode, legal.decisions[0])
  if (legal.setup) return setup(view, mode)
  switch (mode.kind) {
    case 'build':
      return build(view, mode.what)
    case 'move_ship':
      return moveShip(view, mode.from)
    case 'warden_pick':
      return pickWarden(view, mode.act)
    case 'warden_move':
      return moveWarden(view, mode.at)
    case 'chase':
      return chase(view, map, mode.at, mode.what)
    case 'card':
      return cardQuestion(view, map, mode.card, mode.params)
    case 'capital':
      return placeCapital(view, mode.track)
    default:
      return null
  }
}

function placeCapital(view: View, track: Track): Question | null {
  const entry = view.legal.improve?.[track]
  if (!entry) return null
  return {
    text: 'ask.capital',
    track,
    targets: crossings(view, entry.metropolis_vertices),
    ghost: 'mark',
    pick: (vertex) => ({ send: { kind: 'improve_city', track, metropolis_vertex: vertex } }),
  }
}

// --- Progress cards that ask for places ---

/** Which places the simple cards need: the name of the parameter, and how a place looks while it is chosen. */
const PLACES: Record<string, { name: string; look: 'crossing' | 'hex' | 'path'; ghost: Ghost['kind'] }> = {
  free_wall: { name: 'vertex', look: 'crossing', ghost: 'mark' },
  force_displace: { name: 'vertex', look: 'crossing', ghost: 'mark' },
  cheap_city: { name: 'vertex', look: 'crossing', ghost: 'city' },
  place_merchant: { name: 'hex', look: 'hex', ghost: 'mark' },
  robber_tax: { name: 'hex', look: 'hex', ghost: 'robber' },
  remove_route: { name: 'edge', look: 'path', ghost: 'mark' },
}

function cardQuestion(view: View, map: BoardMap, card: PlayableCard, params: Values): Question | null {
  const { card_type: type } = card
  const options = card.param_options as Record<string, string[] | undefined>
  const play = (more: Values): Step => ({
    send: { kind: 'play_progress_card', card_id: card.card_id, params: { ...params, ...more } },
  })
  const ask = (more: Values): Step => ({ mode: { kind: 'card', card, params: { ...params, ...more } } })
  const text = `ask.card_${type}`
  const hexes = (ids: string[]): Target[] => ids.map((id) => ({ id, look: 'hex' }))

  if (type === 'swap_numbers') {
    const first = params.hex_a as string | undefined
    return {
      text: first ? `${text}_2` : text,
      targets: hexes(((first ? options.hex_b : options.hex_a) ?? []).filter((id) => id !== first)),
      ghost: 'mark',
      pick: (hex) => (first ? play({ hex_b: hex }) : ask({ hex_a: hex })),
    }
  }
  if (type === 'free_promotions') {
    const [first] = (params.knights ?? []) as string[]
    const all = options.knights ?? []
    const others = first ? secondPromotions(view, all, first) : all
    return {
      text,
      targets: crossings(view, others),
      ghost: 'mark',
      pick: (vertex) => {
        if (first) return play({ knights: [first, vertex] })
        const alone = !secondPromotions(view, all, vertex).length
        return alone ? play({ knights: [vertex] }) : ask({ knights: [vertex] })
      },
      extra: first ? [{ text: 'ask.only_one', step: play({ knights: [first] }) }] : [],
    }
  }
  if (type === 'discount_improvement') {
    const track = params.track as Track
    const places = card.param_options.metropolis_vertex as Partial<Record<Track, string[]>>
    return {
      text,
      track,
      targets: crossings(view, places[track] ?? []),
      ghost: 'mark',
      pick: (vertex) => play({ metropolis_vertex: vertex }),
    }
  }
  const place = PLACES[type]
  if (!place) return null
  const ids = options[place.name] ?? []
  let targets = paths(ids)
  if (place.look === 'crossing') targets = crossings(view, ids)
  // For the Bandit, the dots show who loses a card.
  if (place.look === 'hex')
    targets = type === 'robber_tax' ? hexes(ids).map((it) => ({ ...it, seats: victims(view, map, it.id) })) : hexes(ids)
  return { text, targets, ghost: place.ghost, pick: (id) => play({ [place.name]: id }) }
}

/** The server lists each Warden as if it were the only one. Two of the same level need two pieces of the next one. */
function secondPromotions(view: View, all: string[], first: string): string[] {
  const { supply } = view.players[view.me.seat] ?? { supply: {} as Record<string, number> }
  const level = levelAt(view, first) ?? 0
  const enough = (supply[`knight_${level + 1}`] ?? 0) > 1
  return all.filter((vertex) => vertex !== first && (enough || levelAt(view, vertex) !== level))
}

// --- Wardens ---

const levelAt = (view: View, vertex: string) => view.board.knights.find((knight) => knight.vertex === vertex)?.level

function pickWarden(view: View, act: 'activate' | 'promote'): Question | null {
  const places = view.legal.knights?.[act].vertices
  if (!places) return null
  return {
    text: `ask.${act}`,
    targets: crossings(view, places),
    ghost: 'mark',
    pick: (vertex) => ({ send: { kind: `${act}_knight`, vertex } }),
  }
}

function moveWarden(view: View, from: string): Question | null {
  const { knights } = view.legal
  if (!knights) return null
  const pushes = knights.displace[from] ?? []
  return {
    text: 'ask.warden_move',
    targets: [
      ...(knights.move[from] ?? []).map((id) => ({ id, look: 'spot' as const })),
      ...pushes.map((id) => ({ id, look: 'push' as const })),
    ],
    ghost: 'knight',
    level: levelAt(view, from),
    pick: (to) => ({
      send: { kind: pushes.includes(to) ? 'displace_knight' : 'move_knight', from_vertex: from, to_vertex: to },
    }),
  }
}

function chase(view: View, map: BoardMap, at: string, what: Figure): Question | null {
  const { knights } = view.legal
  if (!knights) return null
  const question = figure(`ask.chase_${what}`, view, map, {
    places: what === 'robber' ? knights.robber_hexes : knights.pirate_hexes,
    kindAt: () => what,
    step: (hex, _what, seat) => ({ send: { kind: `chase_${what}`, knight_vertex: at, hex }, answers: steal(seat) }),
  })
  return { ...question, forced: false }
}

function build(view: View, what: (Mode & { kind: 'build' })['what']): Question | null {
  if (what === 'knight') return recruit(view)
  const entry = view.legal.build?.[what]
  if (!entry) return null
  const text = `ask.build_${what}`
  if ('edges' in entry) {
    return {
      text,
      targets: paths(entry.edges),
      ghost: what as 'road' | 'ship',
      pick: (edge) => ({ send: { kind: `build_${what}`, edge } }),
    }
  }
  return {
    text,
    targets: crossings(view, entry.vertices),
    ghost: what === 'city_wall' ? 'mark' : (what as 'settlement' | 'city'),
    pick: (vertex) => ({ send: { kind: `build_${what}`, vertex } }),
  }
}

function recruit(view: View): Question | null {
  const places = view.legal.knights?.recruit.vertices
  if (!places) return null
  return {
    text: 'ask.build_knight',
    targets: crossings(view, places),
    ghost: 'knight',
    pick: (vertex) => ({ send: { kind: 'recruit_knight', vertex } }),
  }
}

/** First the ship, and then its new place. */
function moveShip(view: View, from?: string): Question | null {
  const ships = view.legal.move_ship
  if (!ships) return null
  if (!from) {
    return {
      text: 'ask.move_ship_from',
      targets: paths(Object.keys(ships)),
      ghost: 'ship',
      pick: (id) => ({ mode: { kind: 'move_ship', from: id } }),
    }
  }
  return {
    text: 'ask.move_ship_to',
    targets: paths(ships[from] ?? []),
    ghost: 'ship',
    pick: (to) => ({ send: { kind: 'move_ship', from_edge: from, to_edge: to } }),
  }
}

function setup(view: View, mode: Mode): Question | null {
  const { vertices, edges } = view.legal.setup ?? {}
  if (vertices) {
    const piece = view.meta.phase === 'SETUP_R2' ? 'city' : 'settlement'
    return {
      text: `ask.setup_${piece}`,
      targets: crossings(view, vertices),
      ghost: piece,
      pick: (vertex) => ({ send: { kind: `place_setup_${piece}`, vertex } }),
      forced: true,
    }
  }
  if (!edges) return null
  return route(mode, edges, {
    text: 'ask.setup_route',
    step: (edge, piece) => ({ send: { kind: 'place_setup_route', edge, piece } }),
  })
}

type Route = {
  /** The start of the key. The kind of the piece follows. */
  text: string
  values?: Values
  step: (edge: string, piece: 'road' | 'ship') => Step
  extra?: Choice[]
}

/** A road or a ship: one kind is shown, and a button leads to the other one if both have places. */
function route(
  mode: Mode,
  edges: { road?: string[]; ship?: string[] },
  { text, values, step, extra = [] }: Route,
): Question {
  const { road = [], ship = [] } = edges
  const wanted = mode.kind === 'route' ? mode.piece : 'road'
  const piece = wanted === 'ship' ? (ship.length ? 'ship' : 'road') : road.length ? 'road' : 'ship'
  const other = piece === 'road' ? 'ship' : 'road'
  const both = road.length > 0 && ship.length > 0
  const change: Choice = { text: `ask.use_${other}`, step: { mode: { kind: 'route', piece: other } } }
  return {
    text: `${text}_${piece}`,
    values,
    targets: paths(piece === 'road' ? road : ship),
    ghost: piece,
    pick: (edge) => step(edge, piece),
    extra: [...(both ? [change] : []), ...extra],
    forced: true,
  }
}

// --- After a 7 ---

type Figure = 'robber' | 'pirate'

/** Who could lose a card if the Bandit or the Corsair stood there. */
function victims(view: View, map: BoardMap, hex: string): number[] {
  const { buildings, routes } = view.board
  const near = map.hexes.get(hex)?.sea
    ? routes.filter(({ kind, edge }) => kind === 'ship' && map.edges.get(edge)?.hexes.includes(hex))
    : buildings.filter(({ vertex }) => map.vertices.get(vertex)?.hexes.includes(hex))
  const owners = new Set(near.map((piece) => piece.owner))
  return view.players
    .filter(({ seat, hand_count }) => seat !== view.me.seat && owners.has(seat) && hand_count > 0)
    .map(({ seat }) => seat)
}

const stealFrom = (seat: number, step: Step): Choice => ({ text: 'ask.steal_from', seat, step })

function decision(view: View, map: BoardMap, mode: Mode, { kind, payload }: OpenDecision): Question | null {
  const { robber, pirate, hexes } = view.board
  switch (kind) {
    case 'choose_robber_or_pirate': {
      // One tap answers up to three questions: which of the two, where to, and who loses a card.
      const isSea = (id: string) => map.hexes.get(id)?.sea ?? false
      const places = hexes.filter(({ id, terrain }) => (isSea(id) ? id !== pirate : terrain && id !== robber))
      return figure('ask.seven', view, map, {
        places: places.map(({ id }) => id),
        kindAt: (id) => (isSea(id) ? 'pirate' : 'robber'),
        step: (hex, target, seat) => ({ answer: { target }, answers: { [`move_${target}`]: { hex }, ...steal(seat) } }),
      })
    }
    case 'move_robber':
    case 'move_pirate':
      return figure(`ask.${kind}`, view, map, {
        places: payload.allowed_hexes as string[],
        kindAt: () => (kind === 'move_robber' ? 'robber' : 'pirate'),
        step: (hex, _target, seat) => ({ answer: { hex }, answers: steal(seat) }),
      })
    case 'choose_steal_victim':
      return {
        text: 'ask.choose_steal_victim',
        targets: [],
        ghost: 'mark',
        pick: () => ({ answer: {} }), // there are no places to tap
        extra: (payload.candidates as number[]).map((seat) => stealFrom(seat, { answer: { seat } })),
        forced: true,
      }
    case 'choose_pillaged_city':
      return {
        text: 'ask.choose_pillaged_city',
        targets: crossings(view, payload.options as string[]),
        ghost: 'mark',
        pick: (vertex) => ({ answer: { vertex } }),
        forced: true,
      }
    case 'place_free_route':
      return route(mode, payload.edges as { road: string[]; ship: string[] }, {
        text: 'ask.free_route',
        values: { count: payload.remaining },
        step: (edge, piece) => ({ answer: { edge, piece } }),
        extra: [{ text: 'ask.enough', step: { answer: { forfeit: true } } }],
      })
    case 'choose_knight_to_remove':
      return {
        text: 'ask.choose_knight_to_remove',
        targets: crossings(view, payload.options as string[]),
        ghost: 'mark',
        pick: (vertex) => ({ answer: { vertex } }),
        forced: true,
      }
    case 'place_defected_knight': {
      const levels = payload.levels as number[]
      const level = mode.kind === 'level' ? mode.level : Math.max(...levels)
      return {
        text: 'ask.place_defected_knight',
        values: { level },
        targets: crossings(view, payload.options as string[]),
        ghost: 'knight',
        level,
        pick: (vertex) => ({ answer: { vertex, level } }),
        extra: [
          ...levels
            .filter((other) => other !== level)
            .map((other) => ({
              text: 'ask.use_level',
              values: { level: other },
              step: { mode: { kind: 'level' as const, level: other } },
            })),
          { text: 'ask.no_thanks', step: { answer: { skip: true } } },
        ],
        forced: true,
      }
    }
    case 'relocate_displaced_knight':
      return {
        text: 'ask.relocate_displaced_knight',
        targets: crossings(view, payload.options as string[]),
        ghost: 'knight',
        pick: (vertex) => ({ answer: { vertex } }),
        forced: true,
      }
    default:
      return null
  }
}

const steal = (seat?: number): Answers => (seat === undefined ? {} : { choose_steal_victim: { seat } })

type Moving = {
  places: string[]
  kindAt: (hex: string) => Figure
  step: (hex: string, target: Figure, seat?: number) => Step
}
function figure(text: string, view: View, map: BoardMap, { places, kindAt, step }: Moving): Question {
  return {
    text,
    targets: places.map((id) => {
      const seats = victims(view, map, id)
      return { id, look: 'hex', seats, faint: !seats.length }
    }),
    ghost: 'robber',
    pick: (hex) => step(hex, kindAt(hex)),
    choices: (hex) => victims(view, map, hex).map((seat) => stealFrom(seat, step(hex, kindAt(hex), seat))),
    ghostAt: kindAt,
    chosenText: 'ask.choose_steal_victim',
    forced: true,
  }
}
