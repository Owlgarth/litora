import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { api, type BotChanges } from '../api/client'
import type { Game } from '../api/types'
import { Choice } from './Choice'
import { Fold } from './Fold'
import { Panel, Problem } from './Page'

const OFFERS = [0, 1, 2] as const // for each turn
const SPEEDS = ['fast', 'normal', 'slow'] as const
const WAITS = [15, 30, 45, 60] as const // seconds

type Props = { game: Game; disabled: boolean; folds?: boolean }

/** How all bots of a game play. The host changes it, in the waiting room (`folds`) and while the game runs. */
export function BotSettings({ game, disabled, folds }: Props) {
  const { t } = useTranslation()
  const queries = useQueryClient()
  const { mutate, isPending, error } = useMutation({
    mutationFn: (changes: BotChanges) => api.changeBots(game.id, changes),
    // A waiting room gets the change over the live connection. A running game has to be read again.
    onSettled: () => queries.invalidateQueries({ queryKey: ['game', game.id] }),
  })
  const off = disabled || isPending || !game.you_are_host
  const content = (
    <>
      {!game.you_are_host && <p className="text-muted">{t('lobby.host_only')}</p>}
      {/* Side by side in the waiting room, below each other in the narrow menu */}
      <div className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] items-start gap-3">
        <div className="flex flex-col gap-1">
          <Choice
            name="offers_per_turn"
            label={t('bots.offers')}
            value={game.bots.offers_per_turn}
            options={OFFERS.map((value) => ({ value, text: value ? String(value) : t('bots.none') }))}
            disabled={off}
            onChoose={(offers_per_turn) => mutate({ offers_per_turn })}
          />
          <small className="text-muted">{t('bots.offers_help')}</small>
        </div>
        <Choice
          name="speed"
          label={t('bots.speed')}
          value={game.bots.speed}
          options={SPEEDS.map((value) => ({ value, text: t(`bots.${value}`) }))}
          disabled={off}
          onChoose={(speed) => mutate({ speed })}
        />
        <Choice
          name="trade_wait_s"
          label={t('bots.trade_wait')}
          value={game.timers.trade_wait_s}
          options={WAITS.map((count) => ({ value: count as number, text: t('game.seconds', { count }) }))}
          disabled={off}
          onChoose={(trade_wait_s) => mutate({ trade_wait_s: trade_wait_s as BotChanges['trade_wait_s'] })}
        />
      </div>
      <Problem error={error} />
    </>
  )
  return folds ? (
    <Fold name="bots" title={t('bots.title')} summary={t(`bots.${game.bots.speed}`)}>
      {content}
    </Fold>
  ) : (
    <Panel title={t('bots.title')}>{content}</Panel>
  )
}
