import type { PlayableCard } from '../api/types'

export type Track = 'science' | 'trade' | 'politics'

/** What the person is doing at the moment. Only the page knows it, the server does not. */
export type Mode =
  | { kind: 'idle' }
  | { kind: 'build'; what: 'road' | 'ship' | 'settlement' | 'city' | 'city_wall' | 'knight' }
  | { kind: 'move_ship'; from?: string }
  | { kind: 'place'; at: string } // a place where I could build was tapped
  | { kind: 'warden'; at: string } // my Warden is chosen: the bar shows what it can do
  | { kind: 'warden_move'; at: string }
  | { kind: 'warden_pick'; act: 'activate' | 'promote' }
  | { kind: 'chase'; at: string; what: 'robber' | 'pirate' }
  | { kind: 'capital'; track: Track }
  | { kind: 'card'; card: PlayableCard; params: Record<string, unknown> } // a card that asks for places
  | { kind: 'level'; level: number } // which Warden to place, when several are possible

export const IDLE: Mode = { kind: 'idle' }

/** The piece on the map that is acting. It gets a ring. */
export function actingAt(mode: Mode): string | null {
  switch (mode.kind) {
    case 'move_ship':
      return mode.from ?? null
    case 'card':
      return (mode.params.hex_a as string | undefined) ?? (mode.params.knights as string[] | undefined)?.[0] ?? null
    case 'place':
    case 'warden':
    case 'warden_move':
    case 'chase':
      return mode.at
    default:
      return null
  }
}
