// What everybody may know about one player, in one window that always opens at the same place.
import { useTranslation } from 'react-i18next'
import type { PlayerPublic, View } from '../api/types'
import type { GlyphName } from '../art/glyphs'
import { Glyph } from '../art/icons'
import { useGame } from '../store/game'
import { LEVELS } from './Build'
import { HelpMark } from './Help'
import { nameOf, seatPaint, TRACKS } from './parts'

type Piece = keyof PlayerPublic['supply']

/** In this order, one line for each. */
const PIECES: { piece: Piece; glyph: GlyphName }[] = [
  { piece: 'road', glyph: 'road' },
  { piece: 'ship', glyph: 'ship' },
  { piece: 'settlement', glyph: 'settlement' },
  { piece: 'city', glyph: 'city' },
  { piece: 'city_wall', glyph: 'rampart' },
  { piece: 'knight_1', glyph: 'recruit' },
  { piece: 'knight_2', glyph: 'recruit' },
  { piece: 'knight_3', glyph: 'recruit' },
]

const PARTS: Record<string, GlyphName> = {
  settlements: 'settlement',
  cities: 'city',
  metropolises: 'island',
  longest_route: 'route',
  merchant: 'place_merchant',
  defender_tokens: 'laurel',
  island_bonuses: 'compass',
  vp_cards: 'progress',
}

/** The pieces of a player that stand on the map. */
function onMap({ buildings, knights, routes }: View['board'], seat: number): Record<Piece, number> {
  const mine = buildings.filter((building) => building.owner === seat)
  const wardens = knights.filter((knight) => knight.owner === seat)
  const paths = routes.filter((route) => route.owner === seat)
  return {
    road: paths.filter((route) => route.kind === 'road').length,
    ship: paths.filter((route) => route.kind === 'ship').length,
    // A laid-down City counts as a Village, but the piece on the map is still a City (BAR-12).
    settlement: mine.filter((building) => building.kind === 'settlement' && !building.laid_down).length,
    city: mine.filter((building) => building.kind === 'city' || building.laid_down).length,
    city_wall: mine.filter((building) => building.wall).length,
    knight_1: wardens.filter((knight) => knight.level === 1).length,
    knight_2: wardens.filter((knight) => knight.level === 2).length,
    knight_3: wardens.filter((knight) => knight.level === 3).length,
  }
}

type Props = {
  id: string
  view: View
  seat: number
  /** It was opened by a tap and stays. Otherwise it follows the mouse or the keyboard and takes no tap. */
  pinned: boolean
  /** On a screen held upright: below the cards at the right. */
  right: boolean
}

export function PlayerDetails({ id, view, seat, pinned, right }: Props) {
  const { t } = useTranslation()
  const players = useGame((state) => state.players)
  const player = view.players[seat]
  if (!player) return null
  const map = onMap(view.board, seat)
  const wardens = view.board.knights.filter((knight) => knight.owner === seat)
  const laid = view.board.buildings.filter((building) => building.owner === seat && building.laid_down).length
  const great = view.longest_route.holder === seat

  const stat = (key: string, glyph: GlyphName, value: number, label: string, className = '') => (
    <p className={className}>
      <span>
        <Glyph name={glyph} size={20} />
        <b data-stat={key}>{value}</b>
      </span>
      <small>{label}</small>
    </p>
  )

  return (
    <aside
      id={id}
      className={`detail panel${pinned ? ' pinned' : ''}${right ? ' right' : ''}`}
      aria-label={nameOf(players, seat)}
      data-details={seat}
      style={{ ...seatPaint(seat), '--mark': `var(--mark-${seat})` } as React.CSSProperties}
    >
      <h3>
        <i className="dot-seat" />
        <span>{nameOf(players, seat)}</span>
        <small>{t('game.points', { count: player.vp })}</small>
        {pinned && <HelpMark topic="player" />}
      </h3>
      <ul className="from">
        {Object.entries(player.vp_parts)
          .filter(([, points]) => points)
          .map(([part, points]) => (
            <li key={part} data-part={part}>
              <Glyph name={PARTS[part] ?? 'laurel'} size={18} />
              {t(`points.${part}`)}
              <b>+{points}</b>
            </li>
          ))}
      </ul>
      <div className="stats">
        {stat('hand', 'hand', player.hand_count, t('player.hand'), player.hand_count > player.hand_limit ? 'bad' : '')}
        {stat('safe', 'take_commodity_type', player.hand_limit, t('player.safe'))}
        {stat('progress', 'progress', player.progress_count, t('player.progress'))}
        {stat(
          'route',
          'route',
          player.route_length,
          great ? t('names:piece.longest_route') : t('player.longest'),
          great ? 'great' : '',
        )}
        {stat(
          'wardens',
          'recruit',
          wardens.length,
          t('player.active', { count: wardens.filter((knight) => knight.active).length }),
        )}
        {stat('defence', 'shield', player.knights_active, t('player.defence'))}
      </div>
      <table>
        <thead>
          <tr>
            <th scope="col">
              <span className="sr-only">{t('player.piece')}</span>
            </th>
            <th scope="col">{t('player.on_map')}</th>
            <th scope="col">{t('player.left')}</th>
          </tr>
        </thead>
        <tbody>
          {PIECES.map(({ piece, glyph }) => (
            <tr key={piece} data-piece={piece}>
              <th scope="row">
                <Glyph name={glyph} size={18} />
                {t(`names:piece.${piece}`)}
                {piece === 'city' && laid > 0 && <small>{t('player.laid_down', { count: laid })}</small>}
              </th>
              <td data-on-map>{map[piece]}</td>
              <td data-left className={player.supply[piece] ? '' : 'none'}>
                {player.supply[piece]}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <ul className="levels">
        {TRACKS.map((track) => {
          const level = player.levels[track] ?? 0
          return (
            <li key={track} className={track} data-level={track}>
              <small>{t(`names:track.${track}`)}</small>
              <b>{level}</b>
              <span aria-hidden>
                {LEVELS.map((step) => (
                  <i key={step} className={step <= level ? 'done' : ''} />
                ))}
              </span>
            </li>
          )
        })}
      </ul>
    </aside>
  )
}
