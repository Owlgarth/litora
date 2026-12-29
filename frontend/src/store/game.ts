import { create } from 'zustand'
import type { Game, LivePlayer, SeenEvent, ServerMessage, View } from '../api/types'
import { boardMap, type BoardMap } from '../board/geometry'
import { connect, type Connection } from './connection'

type State = {
  status: 'connecting' | 'lobby' | 'playing' | 'refused'
  online: boolean
  lobby: Game | null
  game: Game | null
  /** My seat. */
  seat: number
  view: View | null
  /** Where everything is. Made once for each game, because it takes long. */
  map: BoardMap | null
  players: LivePlayer[]
  log: SeenEvent[]
  /** Why the server did not let me in: a code for t('errors:…'). */
  refusal: string | null
}

const EMPTY: State = {
  status: 'connecting',
  online: false,
  lobby: null,
  game: null,
  seat: 0,
  view: null,
  map: null,
  players: [],
  log: [],
  refusal: null,
}

/** The game that is open at the moment. Only this file changes it. */
export const useGame = create<State>()(() => EMPTY)

/** Connects to a game, and returns the function that ends it again. */
export function openGame(gameId: string): () => void {
  useGame.setState(EMPTY, true)
  const connection = connect(gameId, {
    onMessage: (message) => receive(connection, message),
    onOnline: (online) => useGame.setState({ online }),
    onRefused: (reason) => useGame.setState({ status: 'refused', refusal: reason || 'INTERNAL' }),
  })
  return connection.close
}

function receive(connection: Connection, message: Exclude<ServerMessage, { type: 'ping' }>) {
  const { view, map, log } = useGame.getState()
  switch (message.type) {
    case 'lobby':
      useGame.setState({ status: 'lobby', lobby: message.lobby })
      break
    case 'welcome':
      useGame.setState({
        status: 'playing',
        lobby: null,
        game: message.game,
        seat: message.seat,
        view: message.view,
        map: map ?? boardMap(message.shape),
        players: message.players,
        log: [],
      })
      break
    case 'update': {
      if (!view) break
      const { seq } = view.meta
      if (message.from_seq > seq) {
        connection.resync(seq) // something is missing in between
        break
      }
      useGame.setState({
        view: message.to_seq >= seq ? message.view : view,
        log: [...log, ...message.events.filter((event) => event.seq > seq)],
      })
      break
    }
    case 'presence':
      useGame.setState({ players: message.players })
      break
    case 'closed': // the connection ends right after it and says why
    case 'command_result':
    case 'timer':
      break
  }
}
