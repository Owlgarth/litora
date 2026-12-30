import type { Command, Emoji, ServerMessage, Target, Words } from '../api/types'

type Handlers = {
  onMessage: (message: Exclude<ServerMessage, { type: 'ping' }>) => void
  onOnline: (online: boolean) => void
  /** The server does not let this person in. The reason is an error code. */
  onRefused: (reason: string) => void
}

export type Connection = {
  /** Returns the ID that the answer will have, or null if there is no connection. */
  command: (command: Command) => string | null
  /** Both return the ID of the answer, like `command`. */
  say: (to: number | null, words: Words) => string | null
  react: (target: Target, id: number, emoji: Emoji | null) => string | null
  resync: (afterSeq: number) => void
  tradeTable: (open: boolean) => void
  close: () => void
}

const REFUSED = 4403
const SILENCE = 45_000 // ms; the server sends something every 20 seconds
const WAITS = [100, 500, 1000, 2000, 4000, 8000, 10_000] // ms before each new try

/** A random ID (UUID version 4). `crypto.randomUUID` is missing on http pages, except on localhost. */
function newId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  const hex = Array.from(bytes, (byte, i) => {
    const value = i === 6 ? (byte & 0x0f) | 0x40 : i === 8 ? (byte & 0x3f) | 0x80 : byte
    return value.toString(16).padStart(2, '0')
  }).join('')
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-')
}

/** The live connection to one game. It connects again by itself until `close` is called or the server refuses. */
export function connect(gameId: string, { onMessage, onOnline, onRefused }: Handlers): Connection {
  const scheme = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
  const address = `${scheme}//${window.location.host}/api/v1/ws/games/${gameId}`
  let socket: WebSocket | null = null
  let online = false
  let tries = 0
  let nextTry: number | undefined
  let silence: number | undefined

  /** Forget the socket. Whatever still comes from it is ignored. */
  const drop = () => {
    window.clearTimeout(silence)
    const old = socket
    socket = null
    online = false
    old?.close()
  }

  const lost = () => {
    drop()
    onOnline(false)
    const wait = WAITS[Math.min(tries, WAITS.length - 1)] ?? 0
    tries += 1
    // A little earlier or later, so that not all pages come back in the same moment after a restart.
    nextTry = window.setTimeout(open, wait * (0.75 + Math.random() * 0.5))
  }

  const listen = () => {
    window.clearTimeout(silence)
    silence = window.setTimeout(lost, SILENCE)
  }

  function open() {
    const mine = new WebSocket(address)
    socket = mine
    listen()
    mine.onmessage = (event: MessageEvent<string>) => {
      if (socket !== mine) return
      listen()
      const message = JSON.parse(event.data) as ServerMessage
      if (message.type === 'ping') return
      onMessage(message)
      if ((message.type === 'welcome' || message.type === 'lobby') && !online) {
        online = true
        tries = 0
        onOnline(true)
      }
    }
    mine.onclose = (event) => {
      if (socket !== mine) return
      if (event.code !== REFUSED) return lost()
      drop()
      onOnline(false)
      onRefused(event.reason)
    }
  }

  // Not at once: while developing, React opens every page twice, and the first one is closed immediately.
  nextTry = window.setTimeout(open)

  const send = (message: object) => {
    if (online && socket?.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify(message))
      return true
    }
    return false
  }
  const sendWithId = (message: object) => {
    const id = newId()
    return send({ ...message, id }) ? id : null
  }
  return {
    command: (command) => sendWithId({ type: 'command', command }),
    say: (to, words) => sendWithId({ type: 'say', to, ...words }),
    react: (target, id, emoji) => sendWithId({ type: 'react', target, target_id: id, emoji }),
    resync: (afterSeq) => void send({ type: 'resync', after_seq: afterSeq }),
    tradeTable: (isOpen) => void send({ type: 'trade_table', open: isOpen }),
    close: () => {
      window.clearTimeout(nextTry)
      drop()
    },
  }
}
