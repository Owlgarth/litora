import { useTranslation } from 'react-i18next'
import type { View } from '../api/types'
import { Art, type ArtName } from '../art/Art'
import { CardIcon, EventIcon } from '../art/icons'
import { openDrawer, send, setMode, useGame } from '../store/game'
import type { Mode, Track } from './mode'
import { nameOf, Price, PRICES, TRACK_CARD, TRACKS } from './parts'

const TILES = [
  { what: 'road', art: 'road' },
  { what: 'ship', art: 'ship' },
  { what: 'settlement', art: 'settlement' },
  { what: 'city', art: 'city' },
  { what: 'city_wall', art: 'rampart' },
] as const
type What = (typeof TILES)[number]['what']

/** Why this cannot be built now: the key of a sentence, or null. */
function reason(view: View, what: What): string | null {
  const entry = view.legal.build?.[what]
  if (!entry) return view.legal.can_roll ? 'build.why_roll' : 'build.why_turn'
  if (!view.players[view.me.seat]?.supply[what]) return 'build.why_no_pieces'
  if (!entry.affordable) return 'build.why_cards'
  return ('edges' in entry ? entry.edges : entry.vertices).length ? null : 'build.why_no_place'
}

const begin = (mode: Mode) => {
  openDrawer(null)
  setMode(mode)
}

export function BuildView({ view }: { view: View }) {
  const { t } = useTranslation()
  const ships = Object.keys(view.legal.move_ship ?? {})
  const owned = view.board.routes.some((route) => route.kind === 'ship' && route.owner === view.me.seat)
  return (
    <div className="tiles">
      {TILES.map(({ what, art }) => {
        const why = reason(view, what)
        const count = view.players[view.me.seat]?.supply[what] ?? 0
        return (
          <button
            key={what}
            className="tile"
            data-action={`build_${what}`}
            aria-disabled={why !== null}
            onClick={() => why === null && begin({ kind: 'build', what })}
          >
            <Art name={art} />
            <b>{t(`names:piece.${what}`)}</b>
            <Price cost={PRICES[what]} hand={view.me.hand} />
            <small className={why ? 'why' : ''}>{why ? t(why) : t('build.left', { count })}</small>
          </button>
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

/** Everything about my Wardens. */
export function WardensView({ view }: { view: View }) {
  const { t } = useTranslation()
  const { legal, me, board } = view
  const mine = board.knights.filter((knight) => knight.owner === me.seat)
  const count = view.players[me.seat]?.supply.knight_1 ?? 0

  const why = (what: (typeof WARDEN_TILES)[number]): string | null => {
    const entry = legal.knights?.[what]
    if (!entry) return legal.can_roll ? 'build.why_roll' : 'build.why_turn'
    if (what === 'recruit' && !count) return 'build.why_no_pieces'
    if (!entry.vertices.length) return what === 'recruit' ? 'build.why_no_place' : 'warden.why_none'
    return entry.affordable ? null : 'build.why_cards'
  }
  const start = (what: (typeof WARDEN_TILES)[number]) => {
    if (what === 'recruit') return begin({ kind: 'build', what: 'knight' })
    const [only, ...others] = legal.knights?.[what].vertices ?? []
    if (others.length) return begin({ kind: 'warden_pick', act: what })
    openDrawer(null)
    send({ kind: `${what}_knight`, vertex: only })
  }
  return (
    <div className="tiles">
      {WARDEN_TILES.map((what) => {
        const reason = why(what)
        return (
          <button
            key={what}
            className="tile"
            data-action={`${what}_knight`}
            aria-disabled={reason !== null}
            onClick={() => reason === null && start(what)}
          >
            <Art name={what} />
            <b>{t(`warden.${what}`)}</b>
            <Price cost={PRICES[what]} hand={me.hand} />
            <small className={reason ? 'why' : ''}>
              {reason ? t(reason) : what === 'recruit' && t('build.left', { count })}
            </small>
          </button>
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

const LEVELS = [1, 2, 3, 4, 5]

function whyNotImprove({ legal, me, players }: View, track: Track): string | null {
  if (players[me.seat]?.levels[track] === LEVELS.length) return 'improve.done'
  const entry = legal.improve?.[track]
  if (!entry) return legal.can_roll ? 'build.why_roll' : 'build.why_turn'
  if (entry.problem) return `improve.${entry.problem}`
  return entry.affordable ? null : 'build.why_cards'
}

export function ImproveView({ view }: { view: View }) {
  const { t } = useTranslation()
  const { legal, me, metropolises } = view
  const players = useGame((state) => state.players)
  const buy = (track: Track) => {
    const [only, ...others] = legal.improve?.[track]?.metropolis_vertices ?? []
    if (others.length) return begin({ kind: 'capital', track })
    openDrawer(null)
    send({ kind: 'improve_city', track, metropolis_vertex: only ?? null })
  }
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
              <h3>{t(`names:track.${track}`)}</h3>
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
                  <Price cost={{ [TRACK_CARD[track]]: step }} hand={me.hand} />
                </li>
              ))}
            </ol>
            <small>{t(`improve.ability_${track}`)}</small>
            <button
              className="main"
              data-action="improve_city"
              data-track={track}
              aria-disabled={why !== null}
              onClick={() => why === null && buy(track)}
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
