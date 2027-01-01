// What is shown for a moment after something happened: the dice, a small note, or a progress card.
import type { SeenEvent, View } from '../api/types'
import type { Card, EventFace } from '../art/icons'
import type { Pile } from './parts'

type Track = Exclude<EventFace, 'ship'>
type Roll = { seat: number; marked: number; plain: number; event: EventFace }
type Content =
  | {
      kind: 'dice'
      roll: Roll
      gains: Pile
      /** The progress card that I drew. */
      drawn: string | null
      /** How far the Raiders came with this roll. */
      raiders: number | null
    }
  | { kind: 'trade'; seat: number | null; gave: Pile; got: Pile } // seat null: the bank
  | { kind: 'stolen'; from: number; to: number; card: Card }
  | { kind: 'card'; seat: number; card: string; how: 'drawn' | 'shown' | 'played' }
  | { kind: 'shortage'; card: Card }
  | {
      kind: 'attack'
      strength: number
      /** The strength of the active Wardens of each seat. */
      contributions: number[]
      won: boolean
      /** Who loses a City, who gets the Laurel, and who draws a card. */
      losing: number[]
      rewarded: number | null
      drawing: number[]
      /** The first attack of the game brings the Bandit and the Corsair. */
      first: boolean
    }
/** `id`: the number of the event, so that two equal moments in a row are still two. */
export type Moment = Content & { id: number }
export type DiceMoment = Extract<Moment, { kind: 'dice' }>
export type AttackMoment = Extract<Moment, { kind: 'attack' }>
export type CardMoment = Extract<Moment, { kind: 'card' }>
export type NoteMoment = Exclude<Moment, DiceMoment | AttackMoment | CardMoment>
export const isCard = (moment: Moment): moment is CardMoment => moment.kind === 'card'
/** A card that came to me has its place near my things. What anybody plays or shows lies elsewhere. */
export const isMine = ({ seat, how }: CardMoment, me: number) => seat === me && how !== 'played'

type Payload = {
  seat: number
  with_seat: number
  from_seat: number
  to_seat: number
  give: Pile
  receive: Pile
  card_type?: string
  track: Track
  position: number
  gains: Record<string, Pile>
  strength: number
  contributions: Record<string, number>
  winner: string | number | null
  losing: number[]
  first: boolean
  rewarded: number | null
  drawing: number[]
}
const payloadOf = (event: SeenEvent) => event.payload as unknown as Payload

export function momentsOf(events: SeenEvent[], view: View): Moment[] {
  const me = view.me.seat
  const rolled = events.find((event) => event.type === 'DiceRolled')
  const notes = events.flatMap((event): Moment[] => {
    const note = noteOf(event, me)
    return note ? [{ ...note, id: event.seq }] : []
  })
  if (!rolled) return notes
  const find = (type: string) => events.find((event) => event.type === type)
  const produced = find('ResourcesProduced')
  const sailed = find('BarbarianAdvanced')
  const drew = events.find((event) => event.type === 'ProgressCardDrawn' && payloadOf(event).seat === me)
  return [
    {
      kind: 'dice',
      id: rolled.seq,
      roll: rolled.payload as unknown as Roll,
      gains: (produced && payloadOf(produced).gains[me]) ?? {},
      drawn: (drew && payloadOf(drew).card_type) ?? null,
      raiders: sailed ? payloadOf(sailed).position : null,
    },
    ...notes,
  ]
}

function noteOf(event: SeenEvent, me: number): Content | null {
  const { seat, with_seat, from_seat, to_seat, give, receive, card_type: card } = payloadOf(event)
  switch (event.type) {
    case 'BankTraded':
      return seat === me ? { kind: 'trade', seat: null, gave: give, got: receive } : null
    case 'TradeExecuted':
      if (seat === me) return { kind: 'trade', seat: with_seat, gave: give, got: receive }
      return with_seat === me ? { kind: 'trade', seat, gave: receive, got: give } : null
    case 'CardStolen':
      // Only the two players of the theft learn which card it was.
      return card ? { kind: 'stolen', from: from_seat, to: to_seat, card: card as Card } : null
    case 'ProgressCardDrawn':
      return card && seat === me ? { kind: 'card', seat, card, how: 'drawn' } : null
    case 'VpCardRevealed':
      return card ? { kind: 'card', seat, card, how: 'shown' } : null
    case 'ProgressCardPlayed':
      return card && seat !== me ? { kind: 'card', seat, card, how: 'played' } : null
    case 'ShortageApplied':
      return { kind: 'shortage', card: card as Card }
    // Before the choices that follow from the attack, so that everybody knows why they come.
    case 'BarbarianAttackStarted': {
      const { strength, contributions, winner, losing, rewarded, drawing, first } = payloadOf(event)
      return {
        kind: 'attack',
        strength,
        contributions: Object.keys(contributions).map((_, i) => contributions[i] ?? 0),
        won: winner === 'players',
        losing,
        rewarded,
        drawing,
        first,
      }
    }
    default:
      return null
  }
}
