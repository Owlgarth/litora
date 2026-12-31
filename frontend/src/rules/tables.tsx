// The numbers of the rules, as small tables: prices, points, what a Tile brings, and who draws a card.
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Art, type ArtName } from '../art/Art'
import type { GlyphName } from '../art/glyphs'
import { CardIcon, EventIcon, Glyph, type Card } from '../art/icons'
import { PRICES, RESOURCES, TRACK_CARD, TRACKS, CARDS, useCardName, type Pile } from '../game/parts'
import { OnePiece } from './MiniMap'

/** How many cards of this kind lie in its deck (PC-01). */
const COPIES = {
  science: {
    ...{ set_dice: 2, discount_improvement: 2, free_wall: 1, swap_numbers: 2, grain_harvest: 2, cheap_city: 2 },
    ...{ ore_harvest: 2, vp_science: 1, free_roads: 2, free_promotions: 2 },
  },
  trade: {
    ...{ commodity_exchange: 2, take_from_leader: 2, place_merchant: 6, trade_rate_boost: 2 },
    ...{ take_resource_type: 4, take_commodity_type: 2 },
  },
  politics: {
    ...{ remove_route: 2, steal_progress_card: 3, activate_all_knights: 2, force_displace: 2, robber_tax: 2 },
    ...{ vp_politics: 1, defect_knight: 2, leader_gifts: 2, leaders_discard: 2 },
  },
}

const Icons = ({ cards }: { cards: Pile }) => {
  const cardName = useCardName()
  return (
    <span className="cards">
      {CARDS.flatMap((card) =>
        Array.from({ length: cards[card] ?? 0 }, (_, i) => (
          <span key={`${card}${i}`} role="img" aria-label={cardName(card)} title={cardName(card)}>
            <CardIcon card={card} size={26} />
          </span>
        )),
      )}
    </span>
  )
}

function Table({ head, rows }: { head: ReactNode[]; rows: ReactNode[][] }) {
  return (
    <table>
      <thead>
        <tr>
          {head.map((cell, i) => (
            <th key={i} scope="col">
              {cell}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map(([first, ...others], i) => (
          <tr key={i}>
            <th scope="row">{first}</th>
            {others.map((cell, j) => (
              <td key={j}>{cell}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

const POINTS: [glyph: GlyphName, name: string, points: number][] = [
  ['settlement', 'piece.settlement', 1],
  ['city', 'piece.city', 2],
  ['island', 'piece.metropolis', 2],
  ['route', 'piece.longest_route', 2],
  ['place_merchant', 'piece.merchant', 1],
  ['laurel', 'piece.defender_token', 1],
  ['compass', 'piece.island_bonus', 1],
  ['vp_science', 'card.vp_science', 1],
  ['vp_politics', 'card.vp_politics', 1],
]

export function Points() {
  const { t } = useTranslation()
  return (
    <Table
      head={[t('rules:table.source'), t('rules:table.points')]}
      rows={POINTS.map(([glyph, name, points]) => [
        <span key={name} className="named">
          <Glyph name={glyph} size={24} />
          {t(`names:${name}`)}
        </span>,
        <b key="points">{name === 'piece.metropolis' ? `+${points}` : points}</b>,
      ])}
    />
  )
}

/** Land -> what a Village and a City get (PRD-02, PRD-03). */
const HARVEST: [land: string, village: Pile, city: Pile][] = [
  ['forest', { lumber: 1 }, { lumber: 1, paper: 1 }],
  ['pasture', { wool: 1 }, { wool: 1, cloth: 1 }],
  ['mountains', { ore: 1 }, { ore: 1, coin: 1 }],
  ['hills', { brick: 1 }, { brick: 2 }],
  ['fields', { grain: 1 }, { grain: 2 }],
]

export function Harvest() {
  const { t } = useTranslation()
  return (
    <Table
      head={[t('rules:table.land'), <OnePiece key="village" kind="settlement" />, <OnePiece key="city" kind="city" />]}
      rows={[
        ...HARVEST.map(([land, village, city]) => [
          t(`names:terrain.${land}`),
          <Icons key="village" cards={village} />,
          <Icons key="city" cards={city} />,
        ]),
        [t('names:terrain.gold'), t('rules:table.choice', { count: 1 }), t('rules:table.choice', { count: 2 })],
        [t('names:terrain.desert'), t('rules:table.nothing'), t('rules:table.nothing')],
      ]}
    />
  )
}

const LEVELS = [0, 1, 2, 3, 4, 5]
/** Which numbers of the Omen die let me draw a card (DIC-04). */
export function Draws() {
  const { t } = useTranslation()
  return (
    <Table
      head={[t('rules:table.level'), ...LEVELS]}
      rows={[[t('rules:table.omen'), ...LEVELS.map((level) => (level ? `1-${level + 1}` : t('rules:table.never')))]]}
    />
  )
}

const BUILT: [art: ArtName, name: string, price: keyof typeof PRICES][] = [
  ['road', 'names:piece.road', 'road'],
  ['ship', 'names:piece.ship', 'ship'],
  ['settlement', 'names:piece.settlement', 'settlement'],
  ['city', 'names:piece.city', 'city'],
  ['rampart', 'names:piece.city_wall', 'city_wall'],
  ['recruit', 'names:piece.knight', 'recruit'],
  ['activate', 'now.activate', 'activate'],
  ['promote', 'now.promote', 'promote'],
]

export function Costs() {
  const { t } = useTranslation()
  return (
    <Table
      head={[t('rules:table.source'), t('rules:table.price')]}
      rows={BUILT.map(([art, name, price]) => [
        <span key={name} className="named">
          <Glyph name={art} size={26} />
          {t(name)}
        </span>,
        <Icons key="price" cards={PRICES[price]} />,
      ])}
    />
  )
}

export function Tracks() {
  const { t } = useTranslation()
  return (
    <div className="track-list">
      {TRACKS.map((track) => (
        <section key={track}>
          <h4>
            <EventIcon event={track} size={30} />
            {t(`names:track.${track}`)}
            <CardIcon card={TRACK_CARD[track]} size={24} />
          </h4>
          <ol>
            {LEVELS.slice(1).map((level) => (
              <li key={level}>{t(`names:level.${track}.${level}`)}</li>
            ))}
          </ol>
          <p>{t(`improve.ability_${track}`)}</p>
        </section>
      ))}
    </div>
  )
}

/** Militia, Veteran and Champion, resting and awake. */
export function Levels() {
  const { t } = useTranslation()
  return (
    <Table
      head={['', t('rules:table.resting'), t('rules:table.awake')]}
      rows={[1, 2, 3].map((level) => [
        t(`names:piece.knight_${level}`),
        <OnePiece key="resting" kind="knight" level={level} />,
        <OnePiece key="awake" kind="knight" level={level} active />,
      ])}
    />
  )
}

export function Hand() {
  const cardName = useCardName()
  return (
    <ul className="card-list">
      {CARDS.map((card: Card) => (
        <li key={card} className={RESOURCES.includes(card) ? '' : 'goods'}>
          <CardIcon card={card} size={44} />
          <small>{cardName(card)}</small>
        </li>
      ))}
    </ul>
  )
}

/** Every progress card with its picture and its text. */
export function AllCards() {
  const { t } = useTranslation()
  return TRACKS.map((track) => (
    <section key={track} className={`deck ${track}`}>
      <h3>
        <EventIcon event={track} size={32} />
        {t(`names:track.${track}`)}
      </h3>
      <ul>
        {Object.entries(COPIES[track]).map(([card, count]) => (
          <li key={card}>
            <Art name={card as ArtName} />
            <div>
              <h4>
                {t(`names:card.${card}`)} <small>{t('rules:table.copies', { count })}</small>
              </h4>
              <p>{t(`cards:${card}`)}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  ))
}
