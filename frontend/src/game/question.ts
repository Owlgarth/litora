import type { Command, OpenDecision, View } from '../api/types'
import type { Ghost, Target } from '../board/FlatBoard'
import type { BoardMap } from '../board/geometry'
import type { Mode } from './mode'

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
  targets: Target[]
  ghost: Ghost['kind']
  /** Another ghost than `ghost`, if it depends on the place. */
  ghostAt?: (id: string) => Ghost['kind']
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
  if (legal.decisions[0]) return decision(view, map, legal.decisions[0])
  if (legal.setup) return setup(view, mode)
  if (mode.kind === 'build') return build(view, mode.what)
  if (mode.kind === 'move_ship') return moveShip(view, mode.from)
  return null
}

function build(view: View, what: (Mode & { kind: 'build' })['what']): Question | null {
  if (what === 'knight') return null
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
  const { road = [], ship = [] } = edges
  const wanted = mode.kind === 'route' ? mode.piece : 'road'
  const piece = wanted === 'ship' ? (ship.length ? 'ship' : 'road') : road.length ? 'road' : 'ship'
  const other = piece === 'road' ? 'ship' : 'road'
  const both = road.length > 0 && ship.length > 0
  return {
    text: `ask.setup_route_${piece}`,
    targets: paths(piece === 'road' ? road : ship),
    ghost: piece,
    pick: (edge) => ({ send: { kind: 'place_setup_route', edge, piece } }),
    extra: both ? [{ text: `ask.use_${other}`, step: { mode: { kind: 'route', piece: other } } }] : [],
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

function decision(view: View, map: BoardMap, { kind, payload }: OpenDecision): Question | null {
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
