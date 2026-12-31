import { useTranslation } from 'react-i18next'
import type { Game, View } from '../api/types'
import { useLimit } from '../app/Chosen'
import { useGame } from '../store/game'
import { useFreshGame } from './Menu'
import { inPlayingOrder, nameOf, seatPaint, useRole, WindowHead } from './parts'

/**
 * The turn, what was chosen before the start, who plays and the room. Everybody at the table may know all of it: it is
 * what the waiting room shows, too.
 */
export function GameInfo({ game, view }: { game: Game; view: View }) {
  const { t } = useTranslation()
  const players = useGame((state) => state.players)
  const role = useRole(view)
  const limit = useLimit()
  // The host can change how the bots play while the game runs.
  const now = useFreshGame(game)
  const { turn } = view.meta
  const map = t(`names:map.${now.scenario_id}.name`, { defaultValue: '' }) // the map of a test game has no name
  const bots = view.players.some(({ controller }) => controller === 'bot')
  return (
    <section className="sheet game-info panel" aria-label={t('about.title')} data-window="info">
      <WindowHead title={t('about.title')} />
      <p data-turn={turn}>
        <b>{turn ? t('game.turn', { turn }) : t('game.setup')}</b>
      </p>
      <Facts
        facts={{
          ...(map && { map: [t('lobby.map'), map] }),
          vp_target: [t('lobby.target'), now.vp_target],
          turn_timeout_s: [t('lobby.turn_timeout_s'), limit(now.timers.turn_timeout_s)],
          decision_timeout_s: [t('lobby.decision_timeout_s'), limit(now.timers.decision_timeout_s)],
        }}
      />
      <h3>{t('lobby.players')}</h3>
      <ul>
        {inPlayingOrder(view).map((player) => (
          <li key={player.seat} data-who={player.seat}>
            <i className="dot-seat" style={seatPaint(player.seat)} />
            <b>{nameOf(players, player.seat)}</b>
            <small>{role(player)}</small>
          </li>
        ))}
      </ul>
      {bots && (
        <>
          <h3>{t('lobby:chosen.bots')}</h3>
          <Facts
            facts={{
              offers_per_turn: [t('bots.offers'), now.bots.offers_per_turn || t('bots.none')],
              speed: [t('bots.speed'), t(`bots.${now.bots.speed}`)],
              trade_wait_s: [t('bots.trade_wait'), t('game.seconds', { count: now.timers.trade_wait_s })],
            }}
          />
        </>
      )}
      {now.invite_code && (
        <div className="room">
          <Facts facts={{ code: [t('start.invite'), now.invite_code] }} />
        </div>
      )}
    </section>
  )
}

/** The name of each value -> its label and the value. */
function Facts({ facts }: { facts: Record<string, [label: string, value: string | number]> }) {
  return (
    <dl>
      {Object.entries(facts).map(([name, [label, value]]) => (
        <div key={name}>
          <dt>{label}</dt>
          <dd data-fact={name} className={name === 'code' ? 'code' : ''}>
            {value}
          </dd>
        </div>
      ))}
    </dl>
  )
}
