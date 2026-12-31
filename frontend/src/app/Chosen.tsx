import { useTranslation } from 'react-i18next'
import type { Game, Scenario } from '../api/types'
import { MapPreview } from './MapPreview'
import { Fold } from './Fold'

/** What the host has chosen, for everybody who cannot change it: only the values, without any controls. */
export function Chosen({ game, scenarios }: { game: Game; scenarios: Scenario[] }) {
  const { t } = useTranslation()
  const scenario = scenarios.find((entry) => entry.id === game.scenario_id)
  const { offers_per_turn: offers, speed } = game.bots
  const limit = useLimit()
  return (
    <Fold name="chosen" title={t('lobby:chosen.title')} summary={<InShort game={game} />}>
      <Facts
        facts={{
          map: [t('lobby.map'), t(`names:map.${game.scenario_id}.name`)],
          player_count: [t('lobby.count'), game.player_count],
          vp_target: [t('lobby.target'), game.vp_target],
          turn_timeout_s: [t('lobby.turn_timeout_s'), limit(game.timers.turn_timeout_s)],
          decision_timeout_s: [t('lobby.decision_timeout_s'), limit(game.timers.decision_timeout_s)],
        }}
      />
      {scenario && <MapPreview scenario={scenario} players={game.player_count} />}
      {game.seats.some((seat) => seat.controller === 'bot') && (
        <>
          <h3 className="font-semibold">{t('lobby:chosen.bots')}</h3>
          <Facts
            facts={{
              offers_per_turn: [t('bots.offers'), offers || t('bots.none')],
              speed: [t('bots.speed'), t(`bots.${speed}`)],
              trade_wait_s: [t('bots.trade_wait'), t('game.seconds', { count: game.timers.trade_wait_s })],
            }}
          />
        </>
      )}
    </Fold>
  )
}

/** How a time limit is named. */
export function useLimit() {
  const { t } = useTranslation()
  return (seconds: number | null) =>
    seconds === null ? t('lobby.no_limit') : t('lobby.minutes', { count: seconds / 60 })
}

/** The map and the points, for the folded card. */
export function InShort({ game }: { game: Game }) {
  const { t } = useTranslation()
  return `${t(`names:map.${game.scenario_id}.name`)} · ${game.vp_target} ${t('game.vp')}`
}

/** The name of each value -> its label and what was chosen. */
function Facts({ facts }: { facts: Record<string, [label: string, value: string | number]> }) {
  return (
    <dl className="grid grid-cols-2 gap-x-5 gap-y-3 sm:grid-cols-3">
      {Object.entries(facts).map(([name, [label, value]]) => (
        <div key={name}>
          <dt>
            <small>{label}</small>
          </dt>
          <dd data-chosen={name} className="font-bold">
            {value}
          </dd>
        </div>
      ))}
    </dl>
  )
}
