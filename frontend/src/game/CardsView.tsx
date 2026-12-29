import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { PlayableCard, View } from '../api/types'
import { Art, type ArtName } from '../art/Art'
import { CardIcon, Die, EventIcon, type Card } from '../art/icons'
import { openDrawer, send, setMode, useGame } from '../store/game'
import type { Track } from './mode'
import { nameOf, seatColor, useCardName } from './parts'

const DECKS: Record<Track, string[]> = {
  science: [
    ...['set_dice', 'discount_improvement', 'free_wall', 'swap_numbers', 'grain_harvest', 'cheap_city'],
    ...['ore_harvest', 'vp_science', 'free_roads', 'free_promotions'],
  ],
  trade: [
    ...['commodity_exchange', 'take_from_leader', 'place_merchant'],
    ...['trade_rate_boost', 'take_resource_type', 'take_commodity_type'],
  ],
  politics: [
    ...['remove_route', 'steal_progress_card', 'activate_all_knights', 'force_displace', 'robber_tax'],
    ...['vp_politics', 'defect_knight', 'leader_gifts', 'leaders_discard'],
  ],
}
const deckOf = (type: string) => (Object.keys(DECKS) as Track[]).find((track) => DECKS[track].includes(type)) ?? ''

/** One progress card with its text, and the buttons below it. */
export function ProgressCard({ type, children }: { type: string; children?: ReactNode }) {
  const { t } = useTranslation()
  return (
    <article className={`progress ${deckOf(type)}`} data-card={type}>
      <Art name={type as ArtName} />
      <b>{t(`names:card.${type}`)}</b>
      <p>{t(`cards:${type}`)}</p>
      {children}
    </article>
  )
}

const play = (card: PlayableCard, params: Record<string, unknown>) => {
  openDrawer(null)
  send({ kind: 'play_progress_card', card_id: card.card_id, params })
}
const onTheMap = (card: PlayableCard, params: Record<string, unknown> = {}) => {
  openDrawer(null)
  setMode({ kind: 'card', card, params })
}

/** Cards that ask for something before they are played, by the name of the parameter. */
const IN_THE_DRAWER = ['card_type', 'resource', 'commodity', 'target', 'marked_die', 'track']

/** My progress cards. */
export function CardsView({ view }: { view: View }) {
  const { t } = useTranslation()
  const sending = useGame((state) => state.sending)
  const [asking, setAsking] = useState<string | null>(null)
  const { legal, me } = view
  const asked = legal.playable_cards.find((card) => card.card_id === asking)
  if (asked) {
    return (
      <div className="wizard">
        <ProgressCard type={asked.card_type}>
          <button onClick={() => setAsking(null)}>{t('ask.cancel')}</button>
        </ProgressCard>
        <div>
          <h3>{t(`card.ask_${asked.card_type}`)}</h3>
          <Wizard card={asked} view={view} />
        </div>
      </div>
    )
  }
  const start = (card: PlayableCard) => {
    const [first] = Object.keys(card.param_options)
    if (!first) play(card, {})
    else if (IN_THE_DRAWER.includes(first)) setAsking(card.card_id)
    else onTheMap(card)
  }
  if (!me.progress.length) return <p>{t('card.none')}</p>
  return (
    <div className="tiles">
      {me.progress.map(({ card_id: id, card_type: type }) => {
        const playable = legal.playable_cards.find((card) => card.card_id === id)
        return (
          <ProgressCard key={id} type={type}>
            <button
              className="main"
              data-action="play_progress_card"
              aria-disabled={!playable}
              disabled={sending !== null}
              onClick={() => playable && start(playable)}
            >
              {t(playable ? 'card.play' : 'card.not_now')}
            </button>
            {legal.discardable_progress_cards.includes(id) && (
              <button
                data-action="discard_progress_card"
                disabled={sending !== null}
                onClick={() => send({ kind: 'discard_progress_card', card_id: id })}
              >
                {t('card.discard')}
              </button>
            )}
          </ProgressCard>
        )
      })}
    </div>
  )
}

/** What a card asks before it is played. Everything that can be chosen comes from the server. */
function Wizard({ card, view }: { card: PlayableCard; view: View }) {
  const { t } = useTranslation()
  const cardName = useCardName()
  const players = useGame((state) => state.players)
  const { param_options: options } = card
  if ('marked_die' in options) return <ChooseDice card={card} />

  if ('target' in options) {
    return (options.target as number[]).map((seat) => {
      const player = view.players[seat]
      return (
        <button key={seat} data-action="choice" onClick={() => play(card, { target: seat })}>
          <i className="dot-seat" style={{ background: seatColor(seat) }} />
          <b>{nameOf(players, seat)}</b>{' '}
          <small>{t('card.holds', { cards: player?.hand_count, progress: player?.progress_count })}</small>
        </button>
      )
    })
  }
  if ('track' in options) {
    const places = options.metropolis_vertex as Partial<Record<Track, string[]>>
    return (options.track as Track[]).map((track) => {
      const [only, ...others] = places[track] ?? []
      const level = (view.players[view.me.seat]?.levels[track] ?? 0) + 1
      const choose = () => {
        if (others.length) onTheMap(card, { track })
        else play(card, only ? { track, metropolis_vertex: only } : { track })
      }
      return (
        <button key={track} data-action="choice" className="flex items-center gap-2" onClick={choose}>
          <EventIcon event={track} />
          <b>{t(`names:track.${track}`)}</b>
          <small>{t('card.next_level', { level })}</small>
        </button>
      )
    })
  }
  const [name = '', types = []] = Object.entries(options)[0] ?? []
  return (
    <div className="grid grid-cols-2 gap-2">
      {(types as Card[]).map((type) => (
        <button
          key={type}
          data-action="choice"
          className="flex items-center gap-2"
          onClick={() => play(card, { [name]: type })}
        >
          <CardIcon card={type} />
          {cardName(type)}
        </button>
      ))}
    </div>
  )
}

function ChooseDice({ card }: { card: PlayableCard }) {
  const { t } = useTranslation()
  const options = card.param_options as Record<'marked_die' | 'plain_die', number[]>
  const [dice, setDice] = useState({ marked_die: options.marked_die[0] ?? 1, plain_die: options.plain_die[0] ?? 1 })
  return (
    <>
      {(['marked_die', 'plain_die'] as const).map((die) => (
        <div key={die} className="grid gap-1">
          <small>{t(`names:dice.${die}`)}</small>
          <div className="flex gap-1">
            {options[die].map((n) => (
              <button
                key={n}
                className="grid place-items-center"
                data-die={`${die}_${n}`}
                aria-label={String(n)}
                aria-pressed={dice[die] === n}
                onClick={() => setDice({ ...dice, [die]: n })}
              >
                <Die n={n} omen={die === 'marked_die'} />
              </button>
            ))}
          </div>
        </div>
      ))}
      <button className="main" data-action="choice" onClick={() => play(card, dice)}>
        {t('card.roll_with', { sum: dice.marked_die + dice.plain_die })}
      </button>
    </>
  )
}
