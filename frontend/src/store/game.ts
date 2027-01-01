import { create } from 'zustand'
import type {
  Command,
  Emoji,
  Game,
  Lesson,
  LivePlayer,
  LobbyInvite,
  LobbyTalk,
  Ready,
  SeenEvent,
  ServerMessage,
  Target,
  View,
  Words,
} from '../api/types'
import { boardMap, type BoardMap } from '../board/geometry'
import { IDLE, type Mode } from '../game/mode'
import { isCard, isMine, momentsOf, type CardMoment, type Moment } from '../game/moment'
import type { Answers, Step } from '../game/question'
import { rate } from '../settings'
import type { TopicName } from '../rules/topics'
import { fits, lessonAt, type Read } from '../tutorial/lessons'
import { connect, type Connection } from './connection'

/** What has a time limit. */
export type TimeLimit = 'turn' | 'decision'
export type Tab = 'cards' | 'build' | 'wardens' | 'improve' | 'trade' | 'info'
/** The sheet at the bottom. `repliesTo`: the offer that the trade table changes. */
/** `card`: the progress card that asks something before it is played. */
export type Drawer = { tab: Tab; repliesTo?: string; card?: string }
/** A window at the right side of the map, opened by one of the small buttons at the top. */
export type Side = 'log' | 'talk' | 'dice' | 'info' | 'menu' | 'help'

/** `seq`: the event after which it happened. */
/** `fresh`: it came while this page was open. */
export type Message = {
  kind: 'talk'
  id: number
  seat: number
  to: number | null
  seq: number
  text: string | null
  /** The name of a ready sentence, in place of the text. */
  ready: Ready | null
  fresh: boolean
}
/** An emoji that somebody has just given. */
export type Given = { kind: 'emoji'; id: string; seat: number; target: Target; about: number; emoji: Emoji }
export type Note = Message | { kind: 'away' | 'back'; seat: number; seq: number }

/** The name of an event or a message in `reactions`. */
export const reactionKey = (target: Target, id: number) => `${target} ${id}`

type State = {
  status: 'connecting' | 'lobby' | 'playing' | 'refused'
  online: boolean
  lobby: Game | null
  /** What people have written in the waiting room. */
  lobbyTalk: LobbyTalk[]
  lobbyInvites: LobbyInvite[] // friends who were asked into the waiting room
  game: Game | null
  /** My seat. */
  seat: number
  view: View | null
  /** Where everything is. Made once for each game, because it takes long. */
  map: BoardMap | null
  players: LivePlayer[]
  log: SeenEvent[]
  /** What stands in the log although it is not an event of the game: what was said, and when an AI bot is away. */
  notes: Note[]
  /** The newest sentence or emoji of each seat, as long as it is shown. */
  said: Record<number, Message | Given>
  /** Who has reacted to what: `reactionKey` -> seat -> emoji. */
  reactions: Record<string, Record<number, Emoji>>
  /** Why the server did not take my last message. */
  notSaid: string | null
  mode: Mode
  /** A place that was tapped and still has to be confirmed. */
  chosen: string | null
  drawer: Drawer | null
  /** The window at the right side. It lies where the trade table stands, which waits below it. */
  side: Side | null
  /** What the window of the explanations is about. Null: the list of all topics. */
  topic: TopicName | null
  /** The ID of the command that waits for its answer. Until then, no other command can be sent. */
  sending: string | null
  /** When the time is over, on the clock of `performance.now()`. Null: no limit. */
  times: Record<TimeLimit, number | null>
  /** Answers to questions that the server has not asked yet: one tap can answer several of them. */
  prepared: Answers
  /** What is shown for a moment: the dice or a note. The first one is on the screen. */
  moments: Moment[]
  /** The progress cards that lie on the screen to be read, at most two in each of their two places. They do not wait in
   * line with the moments. */
  cards: CardMoment[]
  /** Why the server refused the last command, or the whole connection: a code for t('errors:…'). */
  problem: { code: string; details: Record<string, unknown> } | null
  /** The person wants no trade offers: the page says no to all of them. Only in this game, and not after a reload. */
  refusing: boolean
  /** The steps of the tutorial. Empty in every other game. */
  lessons: Lesson[]
  read: Read
  /** How often something else was tried than what the lesson asks for. */
  nudges: number
}

const NO_TIMES = { turn: null, decision: null }
const EMPTY: State = {
  status: 'connecting',
  online: false,
  lobby: null,
  lobbyTalk: [],
  lobbyInvites: [],
  game: null,
  seat: 0,
  view: null,
  map: null,
  players: [],
  log: [],
  notes: [],
  said: {},
  reactions: {},
  notSaid: null,
  mode: IDLE,
  chosen: null,
  drawer: null,
  side: null,
  topic: null,
  sending: null,
  times: NO_TIMES,
  prepared: {},
  moments: [],
  cards: [],
  problem: null,
  refusing: false,
  lessons: [],
  read: { seq: -1, count: 0 },
  nudges: 0,
}

/** The game that is open at the moment. Only this file changes it. */
export const useGame = create<State>()(() => EMPTY)

const LOG = 200 // events that the log keeps
// A few less than the server gives at once: something can happen before it answers.
const LOG_BEFORE = 190

let connection: Connection | null = null
/** The IDs of messages and reactions whose answer has not come yet. */
const toTable = new Set<string>()
/** The last event that arrived. */
let received = 0
/** Something was missing, and the server was asked for it. Asked only once, so that it can never become a loop. */
let resyncing = false
/** Updates that are not shown yet, because the dice of an earlier one are still in the air. */
let queue: Update[] = []
/** The update whose dice are in the air. */
let rolling: Update | null = null

const forgetQueue = () => {
  queue = []
  rolling = null
}

/** Connects to a game, and returns the function that ends it again. */
export function openGame(gameId: string): () => void {
  useGame.setState(EMPTY, true)
  forgetQueue()
  const mine = connect(gameId, {
    onMessage: receive,
    onOnline: (online) => {
      // Without a connection, the answer to the last command does not come any more.
      useGame.setState(online ? { online } : { online, sending: null })
      if (!online) return
      const { drawer, status } = useGame.getState()
      if (drawer?.tab === 'trade') mine.tradeTable(true)
      if (status === 'playing' && received) mine.resync(Math.max(0, received - LOG_BEFORE))
    },
    onRefused: (reason) =>
      useGame.setState({ status: 'refused', problem: { code: reason || 'INTERNAL', details: {} } }),
  })
  connection = mine
  return () => {
    mine.close()
    if (connection === mine) connection = null
  }
}

// --- What the server says ---

type Update = Extract<ServerMessage, { type: 'update' }>

function receive(message: Exclude<ServerMessage, { type: 'ping' }>) {
  switch (message.type) {
    case 'lobby':
      useGame.setState({
        status: 'lobby',
        lobby: message.lobby,
        lobbyTalk: message.talk,
        lobbyInvites: message.invites,
      })
      break
    case 'welcome':
      received = message.seq
      resyncing = false
      forgetQueue()
      useGame.setState(({ map, drawer }) => ({
        status: 'playing',
        lobby: null,
        lobbyTalk: [],
        lobbyInvites: [],
        game: message.game,
        seat: message.seat,
        view: message.view,
        map: map ?? boardMap(message.shape),
        players: message.players,
        log: [],
        notes: [],
        said: {},
        reactions: {},
        mode: IDLE,
        chosen: null,
        drawer: message.view.legal.decisions.length ? null : drawer,
        sending: null,
        times: NO_TIMES,
        prepared: {},
        moments: [],
        cards: [],
        problem: null,
      }))
      break
    case 'update':
      if (message.to_seq <= received) {
        fillLog(message.events)
        break
      }
      // `from_seq` is the first event of the update.
      if (message.from_seq > received + 1 && !resyncing) {
        resyncing = true
        connection?.resync(received)
        break
      }
      resyncing = false
      received = Math.max(received, message.to_seq)
      queue.push(message)
      showNext()
      break
    case 'command_result':
      if (toTable.delete(message.id)) useGame.setState({ notSaid: message.error?.code ?? null })
      if (message.id !== useGame.getState().sending) break
      if (message.ok) useGame.setState({ sending: null })
      else {
        const { code = 'INTERNAL', details = {} } = message.error ?? {}
        useGame.setState({ sending: null, prepared: {}, problem: { code, details } })
      }
      answerNext()
      break
    case 'presence':
      useGame.setState(({ players, notes, view }) => ({
        players: message.players,
        notes: [...notes, ...changes(players, message.players, view?.meta.seq ?? 0)],
      }))
      break
    case 'talk': {
      const { id, seat, to, seq, text, ready } = message
      const entry: Message = { kind: 'talk', id, seat, to, seq, text, ready, fresh: message.new }
      useGame.setState(({ notes, said, seat: me }) => ({
        notes: [...notes, entry],
        said: message.new && seat !== me ? { ...said, [seat]: entry } : said,
      }))
      break
    }
    case 'reaction': {
      const { seat, target, target_id: id, emoji } = message
      const key = reactionKey(target, id)
      if (message.new && emoji)
        useGame.setState(({ said, seat: me }) => {
          const given: Given = { kind: 'emoji', id: `${key} ${emoji}`, seat, target, about: id, emoji }
          return seat === me ? {} : { said: { ...said, [seat]: given } }
        })
      useGame.setState(({ reactions }) => {
        const others = Object.fromEntries(Object.entries(reactions[key] ?? {}).filter(([n]) => Number(n) !== seat))
        return { reactions: { ...reactions, [key]: emoji ? { ...others, [seat]: emoji } : others } }
      })
      break
    }
    case 'timer': {
      const { kind, seconds_left: left } = message
      const endsAt = left === null ? null : performance.now() + left * 1000
      useGame.setState(({ times }) => ({ times: { ...times, [kind]: endsAt } }))
      break
    }
    case 'closed': // the connection ends right after it and says why
      break
  }
}

/** Whether an AI bot has gone away or come back since the last message. */
const changes = (before: LivePlayer[], after: LivePlayer[], seq: number): Note[] =>
  after
    .filter(({ seat, away }) => before.some((old) => old.seat === seat && old.away !== away))
    .map(({ seat, away }) => ({ kind: away ? 'away' : 'back', seat, seq }))

export const forgetTalk = (seat: number) =>
  useGame.setState(({ said }) => ({
    said: Object.fromEntries(Object.entries(said).filter(([n]) => Number(n) !== seat)),
  }))

/** What happened before the page was opened. The position stays, and nothing that still waits is given away. */
function fillLog(events: SeenEvent[]) {
  useGame.setState(({ log, view }) => {
    const known = new Set(log.map((event) => event.seq))
    const shown = view?.meta.seq ?? 0
    const older = events.filter((event) => event.seq <= shown && !known.has(event.seq))
    return { log: [...log, ...older].sort((a, b) => a.seq - b.seq).slice(-LOG) }
  })
}

/** Show the updates that wait, one after another. A roll comes first as dice, and its position when they lie still. */
function showNext() {
  while (!rolling) {
    const update = queue.shift()
    if (!update) return
    const moments = seen(update).filter((moment) => !isCard(moment))
    const dice = moments[0]?.kind === 'dice'
    if (moments.length) {
      // A new roll is more important than an old note. Only an attack stays until the person goes on.
      const keep = ({ kind }: Moment) => !dice || kind === 'attack'
      useGame.setState((old) => ({ moments: [...old.moments.filter(keep), ...moments] }))
    }
    if (dice && rate()) rolling = update
    else show(update)
  }
}

/** Nobody looks at a page in the background, and the browser slows down its timers. */
const seen = ({ events, view }: Update) => (document.hidden ? [] : momentsOf(events, view))

/** The dice lie still: now everybody sees what they brought. */
export function diceLanded() {
  if (!rolling) return
  const update = rolling
  rolling = null
  show(update)
  showNext()
}

export function closeMoment(id: number) {
  const { moments } = useGame.getState()
  if (moments.find((moment) => moment.id === id)?.kind === 'dice') diceLanded()
  useGame.setState((old) => ({ moments: old.moments.filter((moment) => moment.id !== id) }))
}

export const closeCard = (id: number) =>
  useGame.setState(({ cards }) => ({ cards: cards.filter((card) => card.id !== id) }))

/** The newest two of each place, so that what others play does not push out my new card. */
const twoInEachPlace = (cards: CardMoment[], me: number) =>
  cards.filter((card, i) => cards.slice(i + 1).filter((later) => isMine(later, me) === isMine(card, me)).length < 2)

/** Show a new position. What the person was doing goes on, unless it does not fit any more. */
function show(update: Update) {
  const { view, events } = update
  useGame.setState((old) => {
    const before = old.view?.meta
    if (before && view.meta.seq < before.seq) return old
    const other = before?.active !== view.meta.active || before.phase !== view.meta.phase
    const asked = view.legal.decisions.length > 0
    return {
      view,
      // Only now, so that no card gives away what the dice have brought while they are still in the air.
      cards: twoInEachPlace([...old.cards, ...seen(update).filter(isCard)], view.me.seat),
      log: [...old.log, ...events.filter((event) => event.seq > (before?.seq ?? 0))].slice(-LOG),
      chosen: null,
      mode: other || asked ? IDLE : old.mode,
      nudges: 0,
      problem: other ? null : old.problem,
    }
  })
  if (view.legal.decisions.length) openDrawer(null)
  answerNext()
}

/**
 * Give the prepared answer, if the server asks this question now. The server can ask before it confirms the last
 * command, so this has to be called after every update and after every `command_result`.
 */
function answerNext() {
  const { view, sending, prepared } = useGame.getState()
  const open = view?.legal.decisions[0]
  if (!open) {
    if (Object.keys(prepared).length) useGame.setState({ prepared: {} })
    return
  }
  const { [open.kind]: payload, ...rest } = prepared
  if (payload && !sending) answer(payload, rest)
}

// --- What the person does ---

/** `answers` are for the questions that the server will ask because of this command. */
export function send(command: Command, answers: Answers = {}) {
  const { sending, lessons, view, read, nudges } = useGame.getState()
  if (sending) return
  if (lessons.length && !fits(command, lessonAt(lessons, view?.meta.seq ?? -1, read))) {
    useGame.setState({ nudges: nudges + 1, mode: IDLE, chosen: null })
    return
  }
  const id = connection?.command(command)
  if (id) useGame.setState({ sending: id, prepared: answers, mode: IDLE, chosen: null, problem: null })
}

/** What the page does without a tap. Nobody waits for it, and nobody hears about it if it was too late. */
export const sendQuietly = (command: Command) =>
  !useGame.getState().lessons.length && Boolean(connection?.command(command))

export const refuseOffers = (refusing: boolean) => useGame.setState({ refusing })

/** Say something to everybody. `to` only tells who is meant. Returns false without a connection. */
export function say(to: number | null, words: Words): boolean {
  const id = connection?.say(to, words)
  if (id) toTable.add(id)
  return Boolean(id)
}

/** The same emoji again takes it back. */
export function react(target: Target, id: number, emoji: Emoji) {
  const { reactions, seat } = useGame.getState()
  const again = reactions[reactionKey(target, id)]?.[seat] === emoji
  const sent = connection?.react(target, id, again ? null : emoji)
  if (sent) toTable.add(sent)
}

/** Answer my first open decision. */
export function answer(payload: Record<string, unknown>, answers: Answers = {}) {
  const decision = useGame.getState().view?.legal.decisions[0]
  if (decision) send({ kind: 'resolve_decision', decision_id: decision.id, payload }, answers)
}

export const setLessons = (lessons: Lesson[]) => useGame.setState({ lessons })
/** This lesson has been read. The next one can belong to the same position. */
export const readOn = ({ seq }: Lesson) =>
  useGame.setState(({ read }) => ({ read: { seq, count: read.seq === seq ? read.count + 1 : 1 }, nudges: 0 }))

export const setMode = (mode: Mode) => useGame.setState({ mode, chosen: null, problem: null })
export const choose = (chosen: string | null) => useGame.setState({ chosen })

/** What a tap on the map or on a button leads to. */
export function run(step: Step) {
  if ('mode' in step) setMode(step.mode)
  else if ('send' in step) send(step.send, step.answers)
  else answer(step.answer, step.answers)
}

export const openSide = (side: Side | null) => useGame.setState({ side, topic: null })
export const explain = (topic: TopicName | null) => useGame.setState({ side: 'help', topic })

/** The trade button and the key T: close the trade table, or bring it to the front. */
export function toggleTrade() {
  const { drawer, side } = useGame.getState()
  if (drawer?.tab !== 'trade') openDrawer({ tab: 'trade' })
  else if (side) openSide(null)
  else openDrawer(null)
}

/** Open another sheet at the bottom, or none. Bots wait as long as the trade table is open. */
export function openDrawer(drawer: Drawer | null) {
  const before = useGame.getState().drawer?.tab === 'trade'
  const after = drawer?.tab === 'trade'
  useGame.setState(drawer ? { drawer, mode: IDLE, chosen: null, problem: null } : { drawer })
  if (after) openSide(null) // the trade table takes its place at the side
  if (before !== after) connection?.tradeTable(after)
}
