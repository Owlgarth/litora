import { useTranslation } from 'react-i18next'
import type { View } from '../api/types'
import { Art, type ArtName } from '../art/Art'
import { CardIcon, EventIcon } from '../art/icons'
import { useGame } from '../store/game'
import { begin, buyLevel, startWarden } from './actions'
import { HintButton } from './Hint'
import { keyOf } from './keys'
import type { Track } from './mode'
import { nameOf, Price, PRICES, Stock, TRACK_CARD, TRACKS } from './parts'

const TILES = [
  { what: 'road', art: 'road' },
  { what: 'ship', art: 'ship' },
  { what: 'settlement', art: 'settlement' },
  { what: 'city', art: 'city' },
  { what: 'city_wall', art: 'rampart' },
] as const
type What = (typeof TILES)[number]['what']

/** Why this cannot be built now: the key of a sentence, or null. */
export function whyNotBuild(view: View, what: What): string | null {
  const entry = view.legal.build?.[what]
  if (!entry) return view.legal.can_roll ? 'build.why_roll' : 'build.why_turn'
  if (!view.players[view.me.seat]?.supply[what]) return 'build.why_no_pieces'
  if (!entry.affordable) return 'build.why_cards'
  return ('edges' in entry ? entry.edges : entry.vertices).length ? null : 'build.why_no_place'
}

export function BuildView({ view }: { view: View }) {
  const { t } = useTranslation()
  const ships = Object.keys(view.legal.move_ship ?? {})
  const owned = view.board.routes.some((route) => route.kind === 'ship' && route.owner === view.me.seat)
  return (
    <div className="tiles">
      {TILES.map(({ what, art }) => {
        const why = whyNotBuild(view, what)
        const count = view.players[view.me.seat]?.supply[what] ?? 0
        const point = why === null && (what === 'settlement' || what === 'city')
        return (
          <HintButton
            key={what}
            className="tile"
            name={t(`names:piece.${what}`)}
            about={t(`help.${what}`)}
            aria-label={undefined} // the price and the reason are read too
            data-action={`build_${what}`}
            aria-disabled={why !== null}
            onClick={() => why === null && begin({ kind: 'build', what })}
          >
            <kbd>{keyOf(`build_${what}`)}</kbd>
            {point && <em>{t('now.point')}</em>}
            <Art name={art} />
            <b>{t(`names:piece.${what}`)}</b>
            <Stock piece={what} count={count} />
            <Price cost={PRICES[what]} hand={view.me.hand} have />
            {why && <small className="why">{t(why)}</small>}
          </HintButton>
        )
      })}
      {owned && (
        <button
          className="tile"
          data-action="move_ship"
          aria-disabled={!ships.length}
          onClick={() => ships.length && begin({ kind: 'move_ship' })}
        >
          <Art name="ship" />
          <b>{t('build.move_ship')}</b>
          <small className={ships.length ? '' : 'why'}>{t(ships.length ? 'build.free' : 'build.why_no_ship')}</small>
        </button>
      )}
    </div>
  )
}

const WARDEN_TILES = ['recruit', 'activate', 'promote'] as const
/** Which pieces each of them takes from the supply. */
const PIECES_FOR = { recruit: ['knight_1'], activate: [], promote: ['knight_2', 'knight_3'] } as const

export function whyNotWarden({ legal, me, players }: View, what: (typeof WARDEN_TILES)[number]): string | null {
  const entry = legal.knights?.[what]
  if (!entry) return legal.can_roll ? 'build.why_roll' : 'build.why_turn'
  if (what === 'recruit' && !players[me.seat]?.supply.knight_1) return 'build.why_no_pieces'
  if (!entry.vertices.length) return what === 'recruit' ? 'build.why_no_place' : 'warden.why_none'
  return entry.affordable ? null : 'build.why_cards'
}

/** Everything about my Wardens. */
export function WardensView({ view }: { view: View }) {
  const { t } = useTranslation()
  const { me, board } = view
  const mine = board.knights.filter((knight) => knight.owner === me.seat)
  const supply = view.players[me.seat]?.supply

  return (
    <div className="tiles wardens">
      {WARDEN_TILES.map((what) => {
        const reason = whyNotWarden(view, what)
        return (
          <HintButton
            key={what}
            className="tile"
            name={t(`warden.${what}`)}
            about={what === 'recruit' ? t('help.knight') : undefined}
            aria-label={undefined}
            data-action={`${what}_knight`}
            aria-disabled={reason !== null}
            onClick={() => reason === null && startWarden(view, what)}
          >
            {what === 'recruit' && <kbd>{keyOf('recruit_knight')}</kbd>}
            <Art name={what} />
            <b>{t(`warden.${what}`)}</b>
            {/* Room for two lines in each of the three, so that their prices stand side by side. */}
            <span className="stocks">
              {PIECES_FOR[what].map((piece) => (
                <Stock key={piece} piece={piece} count={supply?.[piece] ?? 0} named />
              ))}
            </span>
            <Price cost={PRICES[what]} hand={me.hand} have />
            {reason && <small className="why">{t(reason)}</small>}
          </HintButton>
        )
      })}
      <div className="troop">
        <h3>{t('warden.mine')}</h3>
        {mine.map(({ vertex, level, active, can_act: ready }) => (
          <button
            key={vertex}
            className={active ? 'on' : ''}
            data-warden={vertex}
            onClick={() => begin({ kind: 'warden', at: vertex })}
          >
            <span>
              <b>{t(`names:piece.knight_${level}`)}</b>
              <small>{t(ready ? 'warden.ready' : active ? 'warden.active' : 'warden.resting')}</small>
            </span>
          </button>
        ))}
        {!mine.length && <small>{t('warden.none')}</small>}
      </div>
    </div>
  )
}

export const LEVELS = [1, 2, 3, 4, 5]

export function whyNotImprove({ legal, me, players }: View, track: Track): string | null {
  if (players[me.seat]?.levels[track] === LEVELS.length) return 'improve.done'
  const entry = legal.improve?.[track]
  if (!entry) return legal.can_roll ? 'build.why_roll' : 'build.why_turn'
  if (entry.problem) return `improve.${entry.problem}`
  return entry.affordable ? null : 'build.why_cards'
}

export function ImproveView({ view }: { view: View }) {
  const { t } = useTranslation()
  const { me, metropolises } = view
  const players = useGame((state) => state.players)
  return (
    <div className="tiles">
      {TRACKS.map((track) => {
        const level = view.players[me.seat]?.levels[track] ?? 0
        const why = whyNotImprove(view, track)
        const capital = metropolises[track]
        return (
          <section key={track} className={`track ${track}`}>
            <Art name={track} />
            <div>
              <h3>
                {t(`names:track.${track}`)} <kbd>{keyOf(`improve_${track}`)}</kbd>
              </h3>
              <small>{level ? t('improve.draw', { count: level + 1 }) : t('improve.draw_none')}</small>
              {capital && (
                <small className="block">{t('improve.capital_of', { name: nameOf(players, capital.owner) })}</small>
              )}
            </div>
            <ol>
              {LEVELS.map((step) => (
                <li key={step} className={step <= level ? 'done' : step === level + 1 ? 'next' : ''}>
                  <i className="not-italic">{step <= level ? '✓' : step}</i>
                  {t(`names:level.${track}.${step}`)}
                  <Price cost={{ [TRACK_CARD[track]]: step }} hand={me.hand} have={step === level + 1} />
                </li>
              ))}
            </ol>
            <small>{t(`improve.ability_${track}`)}</small>
            <button
              className="main"
              data-action="improve_city"
              data-track={track}
              aria-disabled={why !== null}
              onClick={() => why === null && buyLevel(view, track)}
            >
              {why ? t(why) : t('improve.buy', { level: level + 1 })}
            </button>
          </section>
        )
      })}
    </div>
  )
}

const PURCHASES: { art: ArtName; text: string; price: keyof typeof PRICES }[] = [
  { art: 'road', text: 'names:piece.road', price: 'road' },
  { art: 'ship', text: 'names:piece.ship', price: 'ship' },
  { art: 'settlement', text: 'names:piece.settlement', price: 'settlement' },
  { art: 'city', text: 'names:piece.city', price: 'city' },
  { art: 'rampart', text: 'names:piece.city_wall', price: 'city_wall' },
  { art: 'recruit', text: 'names:piece.knight', price: 'recruit' },
  { art: 'activate', text: 'warden.activate', price: 'activate' },
  { art: 'promote', text: 'warden.promote', price: 'promote' },
]

/** What everything costs. */
export function InfoView({ view }: { view: View }) {
  const { t } = useTranslation()
  return (
    <div className="info">
      <ul>
        {PURCHASES.map(({ art, text, price }) => (
          <li key={art}>
            <Art name={art} />
            <b>{t(text)}</b>
            <Price cost={PRICES[price]} hand={view.me.hand} />
          </li>
        ))}
      </ul>
      <div>
        {TRACKS.map((track) => (
          <section key={track} className={track}>
            <h3>
              <EventIcon event={track} />
              {t(`names:track.${track}`)}
            </h3>
            <ol>
              {LEVELS.map((level) => (
                <li key={level}>
                  <span className="flex items-center justify-center gap-0.5 font-bold">
                    {level}
                    <CardIcon card={TRACK_CARD[track]} size={18} />
                  </span>
                  {t(`names:level.${track}.${level}`)}
                </li>
              ))}
            </ol>
            <small>{t(`improve.ability_${track}`)}</small>
          </section>
        ))}
      </div>
    </div>
  )
}
