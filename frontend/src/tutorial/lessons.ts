// The tutorial is a prepared game. The server knows every move of it and sends them as lessons: which one belongs to
// which position, and the only command that is possible then. The texts have the same names.
import type { Command, Lesson } from '../api/types'
import type { Pile } from '../game/parts'
import type { Question, Step } from '../game/question'

/** How many of the lessons at one position have been read. Each position has its own number of the last event. */
export type Read = { seq: number; count: number }

/** What the page explains now. Null: the bots play, or this is no tutorial. */
export function lessonAt(lessons: Lesson[], seq: number, read: Read): Lesson | null {
  const here = lessons.filter((lesson) => lesson.seq === seq)
  return here[Math.min(read.seq === seq ? read.count : 0, here.length - 1)] ?? null
}

/** The same values, wherever they stand. An empty field is as good as none. */
function same(a: unknown, b: unknown): boolean {
  if ((a ?? null) === (b ?? null)) return true
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false
  const [left, right] = [a as Record<string, unknown>, b as Record<string, unknown>]
  return [...new Set([...Object.keys(left), ...Object.keys(right)])].every((key) => same(left[key], right[key]))
}

export const fits = (command: Command, lesson: Lesson | null) =>
  lesson?.command !== null && lesson !== null && same(command, lesson.command)

function leadsTo(step: Step, { command }: Lesson): boolean {
  if ('send' in step) return same(step.send, command)
  return 'answer' in step && command?.kind === 'resolve_decision' && same(step.answer, command.payload)
}

/** Of all places that a question offers, only the one of the lesson. A question that leads elsewhere stays as it is. */
export function onlyTheLesson(question: Question | null, lesson: Lesson | null): Question | null {
  if (!question || !lesson?.command) return question
  const targets = question.targets.filter(({ id }) => leadsTo(question.pick(id), lesson))
  return targets.length ? { ...question, targets } : question
}

// --- Where to tap. The first of these places that is on the screen gets the frame, so the last step comes first ---

type Place = string | (() => Element | null)

const seen = (element: Element) => element.getClientRects().length > 0
export const find = (selector: string) => [...document.querySelectorAll(selector)].find(seen) ?? null

const ON_THE_MAP = ['.at-place [data-action="confirm"]', '[data-target]']
const TOOLS = '[data-everything]'
const inTools = (tab: string, button: string) => [button, `.drawer nav [data-tab="${tab}"]`, TOOLS]
const card = (type: string) => [
  ...ON_THE_MAP,
  `.drawer [data-card="${type}"] [data-action="play_progress_card"]`,
  `[data-held="${type}"]`,
]
const build = (what: string) => [
  ...ON_THE_MAP,
  `[data-action="here_${what}"]`,
  ...inTools('build', `.drawer [data-action="build_${what}"]`),
]

/** The trade table: first what I give, then what I get, then the bank. */
function trade({ give, receive }: Command) {
  const missing = (side: string, cards: Pile) => {
    for (const [name, count] of Object.entries(cards)) {
      const pick = find(`[data-side="${side}"] [data-pick="${name}"]`)
      const chosen = pick?.classList.contains('on') ? Number(pick.querySelector('b')?.textContent) : 0
      if (chosen < count) return chosen ? (pick?.querySelector('button') ?? pick) : pick
    }
    return null
  }
  return [
    () =>
      missing('give', give as Pile) ??
      missing('get', receive as Pile) ??
      find('[data-action="bank_trade"]:not(:disabled)'),
    '[data-tab="trade"]',
  ]
}

const TO_READ: Record<string, Place[]> = {
  players: ['.players'],
  hand: ['.hand'],
  raiders: ['[data-raiders]'],
  dice: ['.dice'],
  event_die: ['.fan'],
  attack: ['.players [aria-current="true"]'],
  seven: ['[data-figure="bandit"]'],
}

export function placesOf({ name, command }: Lesson): Place[] {
  switch (command?.kind) {
    case undefined:
      return TO_READ[name] ?? []
    case 'build_road':
      return build('road')
    case 'build_ship':
      return build('ship')
    case 'build_settlement':
      return build('settlement')
    case 'build_city':
      return build('city')
    case 'build_city_wall':
      return build('city_wall')
    case 'recruit_knight':
      return [
        ...ON_THE_MAP,
        '[data-action="here_recruit"]',
        ...inTools('wardens', '.drawer [data-action="recruit_knight"]'),
      ]
    case 'activate_knight':
      return ['[data-now="activate_knight"]']
    case 'improve_city':
      return [
        ...ON_THE_MAP,
        `.drawer [data-action="improve_city"][data-track="${String(command.track)}"]`,
        `.track-shortcut.${String(command.track)}`,
      ]
    case 'play_progress_card':
      return card({ rally: 'activate_all_knights', trader: 'place_merchant' }[name] ?? 'free_roads')
    case 'chase_robber': {
      const at = String(command.knight_vertex)
      return [
        ...ON_THE_MAP,
        '[data-action="warden_chase_robber"]',
        `[data-piece="knight"][data-id="${at}"]`,
        // The pieces of the 3D map are no elements of the page.
        ...inTools('wardens', `.drawer [data-warden="${at}"]`),
      ]
    }
    case 'bank_trade':
      return trade(command)
    case 'respond_trade':
      return ['.offer [data-action="respond_trade"].main']
    case 'resolve_decision':
      return ON_THE_MAP
    default:
      return [`[data-action="${command?.kind}"]`]
  }
}

export function placeNow(lesson: Lesson): Element | null {
  for (const place of placesOf(lesson)) {
    const element = typeof place === 'string' ? find(place) : place()
    if (element) return element
  }
  return null
}
