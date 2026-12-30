// Everything that I can do and pay right now, as one list. The server says what is possible, this file only sorts it.
import type { View } from '../api/types'
import type { ArtName } from '../art/Art'
import { begin, buyLevel, startCard, startWarden } from './actions'
import type { Mode } from './mode'
import { PRICES, TRACK_CARD, TRACKS, type Pile } from './parts'

export type Now = {
  id: string
  /** The command that it leads to. */
  command: string
  art: ArtName
  /** The key of the name. */
  text: string
  price?: Pile
  /** The key of a short note in the corner. */
  tag?: 'point' | 'capital'
  run: () => void
}

type Built = Extract<Mode, { kind: 'build' }>['what']

/** What brings points comes first, then what can be forgotten easily, then the rest. */
export function possibleNow(view: View): Now[] {
  const { legal, players, me } = view
  const { build, knights, improve } = legal
  const list: Now[] = []
  const place = (what: Exclude<Built, 'knight'>, art: ArtName, tag?: Now['tag']) => {
    const entry = build?.[what]
    if (!entry?.affordable || !('edges' in entry ? entry.edges : entry.vertices).length) return
    const command = `build_${what}`
    const run = () => begin({ kind: 'build', what })
    list.push({ id: command, command, art, text: `names:piece.${what}`, price: PRICES[what], tag, run })
  }
  const warden = (what: 'recruit' | 'activate' | 'promote') => {
    const entry = knights?.[what]
    if (!entry?.affordable || !entry.vertices.length) return
    const command = `${what}_knight`
    const run = () => startWarden(view, what)
    list.push({
      id: command,
      command,
      art: what,
      text: what === 'recruit' ? 'names:piece.knight' : `now.${what}`,
      price: PRICES[what],
      run,
    })
  }
  const levels = (capital: boolean) => {
    for (const track of TRACKS) {
      const entry = improve?.[track]
      if (!entry?.allowed || !entry.affordable || entry.gives_metropolis !== capital) continue
      const level = (players[me.seat]?.levels[track] ?? 0) + 1
      list.push({
        id: `improve_${track}`,
        command: 'improve_city',
        art: track,
        text: `names:level.${track}.${level}`,
        price: { [TRACK_CARD[track]]: level },
        tag: capital ? 'capital' : undefined,
        run: () => buyLevel(view, track),
      })
    }
  }
  place('settlement', 'settlement', 'point')
  place('city', 'city', 'point')
  levels(true)
  for (const card of legal.playable_cards) {
    const { card_id: id, card_type: type } = card
    const run = () => startCard(card)
    list.push({ id, command: `card:${type}`, art: type as ArtName, text: `names:card.${type}`, run })
  }
  warden('activate')
  levels(false)
  warden('recruit')
  warden('promote')
  place('road', 'road')
  place('ship', 'ship')
  const [ship, ...ships] = Object.keys(legal.move_ship ?? {})
  if (ship) {
    // With only one ship that can move, the next question is where it goes.
    const run = () => begin(ships.length ? { kind: 'move_ship' } : { kind: 'move_ship', from: ship })
    list.push({ id: 'move_ship', command: 'move_ship', art: 'ship', text: 'build.move_ship', run })
  }
  place('city_wall', 'rampart')
  return list
}
