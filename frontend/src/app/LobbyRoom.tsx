import { useMutation, useQuery } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { api, type BotEffort, type BotLevel, type GameChanges } from '../api/client'
import type { ColorKey, Features, Game, Scenario, Seat } from '../api/types'
import { BotSettings } from './BotSettings'
import { useSocial } from './account'
import { Choice } from './Choice'
import { Chosen, InShort } from './Chosen'
import { Fold } from './Fold'
import { MapPreview } from './MapPreview'
import { Page, Panel, Problem } from './Page'
import { colorOf } from './paint'
import { RoomFriends } from './RoomFriends'
import { RoomTalk } from './RoomTalk'
import { SeatIcons } from './SeatIcons'

const COLORS: ColorKey[] = [
  ...(['yellow', 'violet', 'magenta', 'black', 'lime', 'mint', 'turquoise', 'cyan'] as const),
  ...(['periwinkle', 'navy', 'plum', 'orchid', 'rose', 'coral', 'burgundy', 'olive'] as const),
]
const POINTS = Array.from({ length: 16 }, (_, i) => 10 + i)
const COUNTS = [3, 4, 5, 6] // the server takes a map that fits
const MINUTES = [2, 3, 5, 10]
const LEVELS: BotLevel[] = ['easy', 'medium']
const EFFORTS: BotEffort[] = ['low', 'medium', 'high', 'max']

/** Does one change at a time. The new room arrives over the live connection, not as the answer. */
type Work = { busy: boolean; run: (request: () => Promise<unknown>) => void }

export function LobbyRoom({ game }: { game: Game }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const scenarios = useQuery({ queryKey: ['scenarios'], queryFn: api.scenarios, staleTime: Infinity })
  const change = useMutation({ mutationFn: (request: () => Promise<unknown>) => request() })
  const leave = useMutation({ mutationFn: () => api.leaveGame(game.id), onSuccess: () => navigate('/') })
  const busy = change.isPending || leave.isPending
  const work = { busy, run: change.mutate }
  const wait = game.you_are_host ? 'ready' : 'wait'
  const social = useSocial()

  return (
    <Page ready={!scenarios.isPending && !social.isPending} title={t('lobby.title')}>
      {/* Left: who comes, the start and the chat. Right: friends and how the game will be. On a narrow screen, one after
          another, and the friends right under the code. */}
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <div className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-5">
          <div className="order-1 min-w-0">
            <Panel title={t('lobby.invite')}>
              <output
                data-invite={game.invite_code}
                className="text-4xl font-bold tracking-[0.2em] text-gold select-text"
              >
                {game.invite_code}
              </output>
              <p className="wrap-anywhere text-muted">
                {t('lobby.invite_help', { address: `${window.location.origin}/?join=${game.invite_code}` })}
              </p>
            </Panel>
          </div>
          <div className="order-3 flex flex-col gap-3 panel rounded-lg p-5">
            <p className="font-semibold">{t(game.can_start ? `lobby.${wait}` : 'lobby.fill_seats')}</p>
            <div className="flex gap-3">
              {game.you_are_host && (
                <button
                  className="main flex-1"
                  data-action="start_game"
                  disabled={busy || !game.can_start}
                  onClick={() => work.run(() => api.startGame(game.id))}
                >
                  {t('lobby.start')}
                </button>
              )}
              <button data-action="leave_game" disabled={busy} onClick={() => leave.mutate()}>
                {t('lobby.leave')}
              </button>
            </div>
            <Problem error={change.error ?? leave.error ?? scenarios.error} />
          </div>
          <div className="order-4 min-w-0">
            <RoomTalk game={game} />
          </div>
        </div>
        <div className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-5">
          <div className="order-2 min-w-0">
            <RoomFriends game={game} />
          </div>
          <div className="order-5 flex min-w-0 flex-col gap-5">
            <Players game={game} work={work} />
            {game.you_are_host && <BotSettings game={game} disabled={busy} folds />}
            {game.you_are_host ? (
              <Options game={game} work={work} scenarios={scenarios.data ?? []} />
            ) : (
              <Chosen game={game} scenarios={scenarios.data ?? []} />
            )}
          </div>
        </div>
      </div>
    </Page>
  )
}

function Players({ game, work }: { game: Game; work: Work }) {
  const { t } = useTranslation()
  // The service can go away or come back while people wait here.
  const features = useQuery({ queryKey: ['features'], queryFn: api.features, refetchInterval: 15_000 })
  const ai = features.data?.ai_bots
  const seated = game.seats.some((seat) => seat.difficulty === 'ai')
  // A server without such a service has no problem, unless somebody waits for it.
  const problem = ai?.reason && (seated || ai.reason !== 'off') ? ai.reason : null
  const mine = game.seats.find((seat) => seat.you)
  // Bots give way, so only the colours of other people are taken.
  const taken = game.seats.flatMap((seat) => (seat.controller === 'human' && !seat.you ? [seat.color_key] : []))
  // One open picker at a time: the seat number whose colour the host is choosing, or none. The state lives here, so
  // that no line keeps a picker after the bot on it is gone, because the `li` stays mounted, keyed by the seat.
  const [picking, setPicking] = useState<number | null>(null)
  return (
    <Fold name="players" title={t('lobby.players')} summary={<SeatIcons seats={game.seats} />}>
      <ul className="flex flex-col gap-2">
        {game.seats.map((seat) => (
          <SeatLine
            key={seat.seat}
            game={game}
            seat={seat}
            work={work}
            ai={ai}
            seated={seated}
            picking={picking}
            setPicking={setPicking}
          />
        ))}
      </ul>
      {game.you_are_host && problem && (
        <p className="text-bad" data-ai-problem={problem}>
          {t('ai.not_now', { reason: t(`ai.reason_${problem}`) })}
        </p>
      )}
      {seated && (
        <p className="text-muted" data-ai-info>
          {t('ai.privacy')}
        </p>
      )}
      <h3 className="font-semibold">{t('lobby.color')}</h3>
      <div className="flex flex-wrap gap-2">
        {COLORS.map((color) => (
          <button
            key={color}
            aria-label={t(`color.${color}`)}
            title={t(`color.${color}`)}
            aria-pressed={mine?.color_key === color}
            data-color={color}
            disabled={work.busy || taken.includes(color)}
            style={colorOf(color)}
            className="border-4 border-transparent aria-pressed:border-gold disabled:opacity-25"
            onClick={() => work.run(() => api.changeMine(game.id, { color_key: color }))}
          />
        ))}
      </div>
    </Fold>
  )
}

/** `seated`: at least one seat of the room has an AI bot. */
type LineProps = {
  game: Game
  seat: Seat
  work: Work
  ai: Features['ai_bots'] | undefined
  seated: boolean
  picking: number | null
  setPicking: (seat: number | null) => void
}

function SeatLine({ game, seat, work, ai, seated, picking, setPicking }: LineProps) {
  const { t } = useTranslation()
  // The AI stands in the list if it can play, and also, switched off, if only something is wrong at the moment.
  const offered = ai && ai.reason !== 'off'
  const levels: BotLevel[] = offered || seat.difficulty === 'ai' ? [...LEVELS, 'ai'] : LEVELS
  // A level without a text is no reason to show its key.
  const name = seat.difficulty && t(`level.${seat.difficulty}`, { defaultValue: '' })
  const level = name && seat.effort ? t('lobby.with_effort', { level: name, effort: t(`effort.${seat.effort}`) }) : name
  const button = (action: string, text: string, request: () => Promise<unknown>) => (
    <button data-action={action} disabled={work.busy} onClick={() => work.run(request)}>
      {text}
    </button>
  )
  // The colours that people keep, the host's own included: a bot cannot take one of them. `taken` in `Players`
  // leaves the host out, which is right for "Your colour" and wrong here.
  const kept = game.seats.flatMap((other) => (other.controller === 'human' ? [other.color_key] : []))
  return (
    <li
      data-seat={seat.seat}
      data-controller={seat.controller}
      className="flex min-h-11 flex-wrap items-center gap-x-2 gap-y-1"
    >
      {game.you_are_host && seat.controller === 'bot' ? (
        <button
          className="dot aria-expanded:border-gold"
          data-bot-color={seat.seat}
          aria-label={t('lobby.bot_color', { name: seat.name })}
          title={t('lobby.bot_color', { name: seat.name })}
          aria-expanded={picking === seat.seat}
          disabled={work.busy}
          onClick={() => setPicking(picking === seat.seat ? null : seat.seat)}
          style={seat.color_key ? colorOf(seat.color_key) : undefined}
        />
      ) : (
        <span
          className="size-6 rounded-full border border-line"
          style={seat.color_key ? colorOf(seat.color_key) : undefined}
        />
      )}
      <b className={seat.controller === 'open' ? 'text-muted' : ''}>{seat.name ?? t('lobby.open')}</b>
      {seat.you && <span className="text-good">{t('game.you')}</span>}
      {seat.controller === 'bot' && (
        <small>{level && !game.you_are_host ? t('game.bot_level', { level }) : t('game.bot')}</small>
      )}
      {seat.controller === 'human' && !seat.online && !seat.you && <small>{t('game.offline')}</small>}
      <span className="ml-auto flex flex-wrap justify-end gap-2">
        {seat.controller === 'open' &&
          button('take_seat', t('lobby.sit_here'), () => api.changeMine(game.id, { seat: seat.seat }))}
        {seat.controller === 'open' &&
          game.you_are_host &&
          button('add_bot', t('lobby.add_bot'), () => api.setSeat(game.id, seat.seat, 'bot'))}
        {seat.controller === 'bot' && game.you_are_host && (
          <select
            data-level={seat.seat}
            aria-label={t('lobby.level', { name: seat.name })}
            value={seat.difficulty ?? ''}
            disabled={work.busy}
            onChange={(event) => {
              const chosen = event.target.value as BotLevel
              work.run(() => api.setSeat(game.id, seat.seat, 'bot', chosen))
            }}
          >
            {levels.map((name) => (
              <option key={name} value={name} disabled={name === 'ai' && !ai?.available}>
                {t(`level.${name}`)}
              </option>
            ))}
          </select>
        )}
        {/* Every bot keeps this place free, so nothing moves when one of them becomes an AI bot. */}
        {seat.controller === 'bot' && game.you_are_host && (offered || seated) && (
          <label className={`flex items-center gap-1 ${seat.difficulty === 'ai' ? '' : 'invisible'}`}>
            <small>{t('lobby.effort')}</small>
            <select
              data-effort={seat.seat}
              aria-label={t('lobby.effort_of', { name: seat.name })}
              value={seat.effort ?? 'medium'}
              disabled={work.busy || !ai?.available}
              onChange={(event) => {
                const chosen = event.target.value as BotEffort
                work.run(() => api.setSeat(game.id, seat.seat, 'bot', 'ai', chosen))
              }}
            >
              {EFFORTS.map((effort) => (
                <option key={effort} value={effort}>
                  {t(`effort.${effort}`)}
                </option>
              ))}
            </select>
          </label>
        )}
        {seat.controller === 'bot' &&
          game.you_are_host &&
          button('remove_bot', t('lobby.remove_bot'), () => api.setSeat(game.id, seat.seat, 'open'))}
      </span>
      {game.you_are_host && seat.controller === 'bot' && picking === seat.seat && (
        <div
          className="my-2 flex w-full flex-wrap gap-2 pl-8"
          role="group"
          aria-label={t('lobby.bot_color', { name: seat.name })}
          data-picker={seat.seat}
        >
          {COLORS.map((color) => (
            <button
              key={color}
              data-bot-swatch={color}
              aria-label={t(`color.${color}`)}
              title={t(`color.${color}`)}
              aria-pressed={seat.color_key === color}
              disabled={work.busy || kept.includes(color)}
              style={colorOf(color)}
              className="border-4 border-transparent aria-pressed:border-gold disabled:opacity-25"
              onClick={() => {
                work.run(() => api.changeBotColor(game.id, seat.seat, color))
                setPicking(null)
              }}
            />
          ))}
        </div>
      )}
    </li>
  )
}

/** The host chooses. Everybody else sees `Chosen` instead. */
function Options({ game, work, scenarios }: { game: Game; work: Work; scenarios: Scenario[] }) {
  const { t } = useTranslation()
  const change = (changes: GameChanges) => work.run(() => api.changeGame(game.id, changes))
  const scenario = scenarios.find((entry) => entry.id === game.scenario_id)
  const limits = [
    { value: null, text: t('lobby.no_limit') },
    ...MINUTES.map((count) => ({ value: count * 60, text: t('lobby.minutes', { count }) })),
  ]
  const limit = (name: 'turn_timeout_s' | 'decision_timeout_s'): ReactNode => (
    <Choice
      label={t(`lobby.${name}`)}
      value={game.timers[name]}
      options={limits}
      disabled={work.busy}
      onChoose={(value) => change({ timers: { [name]: value } })}
    />
  )
  return (
    <Fold name="settings" title={t('lobby.settings')} summary={<InShort game={game} />}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Choice
          label={t('lobby.map')}
          value={game.scenario_id}
          options={scenarios.map(({ id, players: { min, max } }) => ({
            value: id as string,
            text: `${t(`names:map.${id}.name`)} (${min}-${max})`,
          }))}
          disabled={work.busy}
          onChoose={(scenario_id) => change({ scenario_id })}
        />
        <Choice
          label={t('lobby.count')}
          value={game.player_count}
          options={COUNTS.map((value) => ({ value, text: String(value) }))}
          disabled={work.busy}
          onChoose={(player_count) => change({ player_count })}
        />
        <Choice
          label={t('lobby.target')}
          value={game.vp_target}
          options={POINTS.map((value) => ({ value, text: String(value) }))}
          disabled={work.busy}
          onChoose={(vp_target) => change({ vp_target })}
        />
        {limit('turn_timeout_s')}
        {limit('decision_timeout_s')}
      </div>
      {scenario && <MapPreview scenario={scenario} players={game.player_count} />}
    </Fold>
  )
}
