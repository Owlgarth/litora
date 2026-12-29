/** What the person is doing at the moment. Only the page knows it, the server does not. */
export type Mode =
  | { kind: 'idle' }
  | { kind: 'build'; what: 'road' | 'ship' | 'settlement' | 'city' | 'city_wall' | 'knight' }
  | { kind: 'move_ship'; from?: string }
  | { kind: 'route'; piece: 'road' | 'ship' } // which piece, when both are possible

export const IDLE: Mode = { kind: 'idle' }
