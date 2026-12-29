import { useTranslation } from 'react-i18next'
import type { View } from '../api/types'
import { Art, type ArtName } from '../art/Art'
import { CardIcon, EventIcon } from '../art/icons'
import { openDrawer, setMode } from '../store/game'
import type { Mode } from './mode'
import { Price, PRICES, TRACK_CARD, TRACKS } from './parts'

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
      {ships.length > 0 && (
        <button
          className="tile"
          data-action="move_ship"
          aria-disabled="false"
          onClick={() => begin({ kind: 'move_ship' })}
        >
          <Art name="ship" />
          <b>{t('build.move_ship')}</b>
        </button>
      )}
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
              {[1, 2, 3, 4, 5].map((level) => (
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
