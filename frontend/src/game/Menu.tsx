import { useMutation, useQuery } from '@tanstack/react-query'
import { Fragment, useState, type FormEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { api } from '../api/client'
import type { Game, View } from '../api/types'
import { BotSettings } from '../app/BotSettings'
import { LanguageChoice } from '../app/LanguageChoice'
import { Problem } from '../app/Page'
import { STYLES } from '../art/pictures'
import { hasScenery, SIZES } from '../board/sizes'
import { canShow3D, chooseBoard, useShown, useSolid } from '../board/solid'
import { CardIcon, Glyph, type EventFace } from '../art/icons'
import { useSettings, type Motion } from '../settings'
import { useGame } from '../store/game'
import { CARDS, nameOf, useCardName, WindowHead } from './parts'

const MOTIONS: Motion[] = ['normal', 'fast', 'off']

type Props = { game: Game; view: View; onWhole: () => void }

/** The settings, and what else is done rarely. */
export function Menu({ game, view, onWhole }: Props) {
  const { t } = useTranslation()
  const settings = useSettings()
  const { style, motion, confirm, talk, assistant, change } = settings
  const shown = useShown()
  // Only the 3D board builds scenery, and only some styles have any.
  const sizes = [
    'tile',
    'piece',
    'padding',
    ...(shown === '3d' && hasScenery(style) ? ['scenery' as const] : []),
  ] as const
  return (
    <section className="sheet menu panel" data-open-menu data-window="menu">
      <WindowHead title={t('menu.title')} />
      <h3>{t('menu.language')}</h3>
      <LanguageChoice />
      <ChooseMap onWhole={onWhole} />
      <h3>{t('menu.style')}</h3>
      <div className="row">
        {STYLES.map((name) => (
          <button key={name} aria-pressed={style === name} onClick={() => change({ style: name })}>
            {t(`menu.style_${name}`)}
          </button>
        ))}
      </div>
      {sizes.map((of) => (
        <Fragment key={of}>
          <h3>{t(`menu.${of}`)}</h3>
          <div className="row">
            {SIZES.map((size) => (
              <button
                key={size}
                data-action={`${of}_${size}`}
                aria-pressed={settings[of] === size}
                onClick={() => change({ [of]: size })}
              >
                {size}
              </button>
            ))}
          </div>
        </Fragment>
      ))}
      <h3>{t('menu.motion')}</h3>
      <div className="row">
        {MOTIONS.map((name) => (
          <button key={name} aria-pressed={motion === name} onClick={() => change({ motion: name })}>
            {t(`menu.motion_${name}`)}
          </button>
        ))}
      </div>
      <label className="flex min-h-11 items-center gap-2">
        <input type="checkbox" checked={confirm} onChange={(event) => change({ confirm: event.target.checked })} />
        {t('menu.confirm')}
      </label>
      <label className="flex min-h-11 items-center gap-2">
        <input
          type="checkbox"
          data-action="show_talk"
          checked={talk}
          onChange={(event) => change({ talk: event.target.checked })}
        />
        {t('table.show')}
      </label>
      <label className="flex min-h-11 items-center gap-2">
        <input
          type="checkbox"
          data-action="show_assistant"
          checked={assistant}
          onChange={(event) => change({ assistant: event.target.checked })}
        />
        {t('rules:assistant')}
      </label>
      <Link to="/" className="py-2 underline">
        {t('menu.home')}
      </Link>
      {!game.is_tutorial && <Bots game={game} view={view} />}
      <Report game={game} />
      {!game.is_tutorial && <Leaving game={game} view={view} />}
      {game.is_test && <Testing game={game} view={view} />}
    </section>
  )
}

function ChooseMap({ onWhole }: { onWhole: () => void }) {
  const { t } = useTranslation()
  const shown = useShown()
  const state = useSolid((solid) => solid.state)
  const missing = !canShow3D()
  const note = missing ? 'missing' : state === 'loading' || state === 'stopped' ? state : null
  return (
    <>
      <h3>{t('menu.board')}</h3>
      <div className="row">
        {(['flat', '3d'] as const).map((board) => (
          <button
            key={board}
            data-action={`board_${board}`}
            aria-pressed={shown === board}
            aria-disabled={board === '3d' && missing}
            onClick={() => chooseBoard(board)}
          >
            {t(`menu.board_${board}`)}
          </button>
        ))}
        <button className="whole" data-action="recenter" onClick={onWhole}>
          <Glyph name="whole" size={20} />
          {t('board.recenter')}
        </button>
      </div>
      {note && (
        <p role="status" data-board-note={note} className={note === 'loading' ? '' : 'bad'}>
          {t(`menu.board_${note}`)}
        </p>
      )}
    </>
  )
}

/** The host and the settings can change while the game runs. */
export const useFreshGame = (game: Game) =>
  useQuery({ queryKey: ['game', game.id], queryFn: () => api.game(game.id), staleTime: 0 }).data ?? game

function Bots({ game, view }: { game: Game; view: View }) {
  const now = useFreshGame(game)
  const none = !view.players.some((player) => player.controller === 'bot')
  return none || view.meta.phase === 'GAME_OVER' ? null : <BotSettings game={now} disabled={false} />
}

function Report({ game }: { game: Game }) {
  const { t } = useTranslation()
  const [text, setText] = useState('')
  const report = useMutation({ mutationFn: () => api.report(game.id, text.trim()), onSuccess: () => setText('') })
  const submit = (event: FormEvent) => {
    event.preventDefault()
    report.mutate()
  }
  return (
    <details>
      <summary className="cursor-pointer py-2">{t('menu.report')}</summary>
      <form className="grid gap-2" onSubmit={submit}>
        <textarea
          aria-label={t('menu.report')}
          className="py-2"
          rows={3}
          maxLength={2000}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <button type="submit" disabled={!text.trim() || report.isPending}>
          {t('menu.send')}
        </button>
        {report.isSuccess && !text && (
          <p role="status" className="good">
            {t('decide.done')}
          </p>
        )}
        <Problem error={report.error} />
      </form>
    </details>
  )
}

/** Giving up, ending the game, and a bot for somebody who is away. */
function Leaving({ game, view }: { game: Game; view: View }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const players = useGame((state) => state.players)
  const [asked, setAsked] = useState<'leave' | 'end' | null>(null)
  const now = useFreshGame(game)
  const work = useMutation({ mutationFn: (request: () => Promise<unknown>) => request() })
  const leave = useMutation({ mutationFn: () => api.leaveGame(game.id), onSuccess: () => navigate('/') })
  const busy = work.isPending || leave.isPending
  if (view.meta.phase === 'GAME_OVER' || view.players[view.me.seat]?.resigned) return null

  const away = players.filter(
    ({ seat, controller, online }) => seat !== view.me.seat && controller === 'human' && !online,
  )
  const sure = () => {
    if (asked === 'leave') leave.mutate()
    else work.mutate(() => api.endGame(game.id))
    setAsked(null)
  }
  return (
    <>
      {away.map(({ seat, name }) => (
        <button
          key={seat}
          data-give={seat}
          disabled={busy}
          onClick={() => work.mutate(() => api.giveToBot(game.id, seat))}
        >
          {t('menu.give_to_bot', { name })}
        </button>
      ))}
      {asked ? (
        <>
          <p>{t(`menu.ask_${asked}`)}</p>
          <div className="row">
            <button className="main" data-sure={asked} disabled={busy} onClick={sure}>
              {t(`menu.${asked}`)}
            </button>
            <button onClick={() => setAsked(null)}>{t('ask.cancel')}</button>
          </div>
        </>
      ) : (
        <div className="row">
          <button data-ask="leave" disabled={busy} onClick={() => setAsked('leave')}>
            {t('menu.leave')}
          </button>
          {now.you_are_host && (
            <button data-ask="end" disabled={busy} onClick={() => setAsked('end')}>
              {t('menu.end')}
            </button>
          )}
        </div>
      )}
      <Problem error={work.error ?? leave.error} />
    </>
  )
}

// --- Only in test games ---

const NUMBERS = [1, 2, 3, 4, 5, 6]
const EVENTS: EventFace[] = ['ship', 'science', 'trade', 'politics']

function Testing({ game, view }: { game: Game; view: View }) {
  const { t } = useTranslation()
  const cardName = useCardName()
  const players = useGame((state) => state.players)
  const [seat, setSeat] = useState(view.me.seat)
  const [roll, setRoll] = useState({ marked: 6, plain: 6, event: 'science' as EventFace })
  const situations = useQuery({ queryKey: ['situations'], queryFn: api.situations })
  const change = useMutation({
    mutationFn: ({ name, data }: { name: string; data: Record<string, unknown> }) =>
      api.changeTestGame(game.id, name, data),
  })
  const button = (test: string, text: ReactNode, name: string, data: Record<string, unknown>, label?: string) => (
    <button
      key={test}
      data-test={test}
      aria-label={label}
      title={label}
      disabled={change.isPending}
      onClick={() => change.mutate({ name, data })}
    >
      {text}
    </button>
  )
  const number = (die: 'marked' | 'plain') => (
    <select
      aria-label={t(`names:dice.${die}_die`)}
      data-die={die}
      value={roll[die]}
      onChange={(event) => setRoll({ ...roll, [die]: Number(event.target.value) })}
    >
      {NUMBERS.map((value) => (
        <option key={value}>{value}</option>
      ))}
    </select>
  )
  return (
    <section className="grid gap-2.5" data-testing>
      <h2>{t('test.title')}</h2>
      <div className="row">
        {number('marked')}
        {number('plain')}
        <select
          aria-label={t('names:dice.event_die')}
          data-die="event"
          value={roll.event}
          onChange={(event) => setRoll({ ...roll, event: event.target.value as EventFace })}
        >
          {EVENTS.map((face) => (
            <option key={face} value={face}>
              {t(`names:dice.${face}`)}
            </option>
          ))}
        </select>
      </div>
      {button('next_roll', t('test.next_roll'), 'next_roll', roll)}
      <label className="flex items-center gap-2">
        {t('test.player')}
        <select
          className="flex-1"
          data-test-seat
          value={seat}
          onChange={(event) => setSeat(Number(event.target.value))}
        >
          {view.players.map((player) => (
            <option key={player.seat} value={player.seat}>
              {nameOf(players, player.seat)}
            </option>
          ))}
        </select>
      </label>
      {button('give_all', t('test.give_all'), 'give_cards', {
        seat,
        cards: Object.fromEntries(CARDS.map((card) => [card, 2])),
      })}
      <div className="row">
        {CARDS.map((card) =>
          button(
            `give_${card}`,
            <CardIcon card={card} />,
            'give_cards',
            { seat, cards: { [card]: 1 } },
            cardName(card),
          ),
        )}
      </div>
      {button('wake', t('test.wake'), 'knights', { seat, active: true })}
      {button('raiders', t('test.raiders'), 'raiders', { position: view.barbarians.length - 1 })}
      <div className="row">
        {button('pause_bots', t('test.pause'), 'pause_bots', { on: true })}
        {button('resume_bots', t('test.go_on'), 'pause_bots', { on: false })}
      </div>
      {change.isError && (
        <p role="alert" className="bad">
          {t('test.refused')}
        </p>
      )}
      <details>
        <summary className="cursor-pointer py-2">{t('test.other')}</summary>
        <ul>
          {situations.data?.map(({ name }) => (
            <li key={name}>
              <Link to={`/test/${name}`} className="block py-1.5 underline">
                {name}
              </Link>
            </li>
          ))}
        </ul>
      </details>
    </section>
  )
}

/** A bot plays for me, for example because I was away for too long. */
export function AwayBar({ game }: { game: Game }) {
  const { t } = useTranslation()
  const back = useMutation({ mutationFn: () => api.takeBack(game.id) })
  return (
    <section className="ask panel" data-away>
      <p>
        <b>{t('game.bot_plays')}</b>
      </p>
      <button className="main" data-action="take_back" disabled={back.isPending} onClick={() => back.mutate()}>
        {t('game.take_back')}
      </button>
      <Problem error={back.error} />
    </section>
  )
}
