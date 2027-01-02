import { useEffect, useMemo, useState, type MouseEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'
import type { View } from '../api/types'
import { Board } from '../board/Board'
import { piecesOf } from '../board/FlatBoard'
import type { BoardMap } from '../board/geometry'
import type { Ghost, PlaceBox } from '../board/marks'
import { useSolid } from '../board/solid'
import { AskBar, cancel, WardenBar } from '../game/AskBar'
import { AskHere, BuildHere } from '../game/AtPlace'
import { Bottom, Tabs } from '../game/Bottom'
import { BuildView, ImproveView, InfoView, WardensView } from '../game/Build'
import { CardsView } from '../game/CardsView'
import { seatColors } from '../game/colors'
import { BackToSheet, DecisionSheet, sheetOf, StealWindow } from '../game/Decisions'
import { DiceStats } from '../game/DiceStats'
import { GameInfo } from '../game/GameInfo'
import { HelpMark, HelpWindow, WhatIsThis } from '../game/Help'
import { logged, LogWindow } from '../game/Log'
import { AwayBar, Menu } from '../game/Menu'
import { actingAt, IDLE } from '../game/mode'
import { Moments } from '../game/Moments'
import { Players } from '../game/Players'
import { questionOf } from '../game/question'
import { useTidyOffers } from '../game/offers'
import { offersByPlace } from '../game/quick'
import { Summary } from '../game/Summary'
import { Messages } from '../game/Messages'
import { Tools, Top } from '../game/TopBar'
import { OfferTray, TradeTable } from '../game/Trade'
import { useSettings } from '../settings'
import { Guide, useLesson } from '../tutorial/Guide'
import { onlyTheLesson } from '../tutorial/lessons'
import type { TopicName } from '../rules/topics'
import { choose, openDrawer, openGame, openSide, run, setMode, useGame, type Tab } from '../store/game'
import '../theme/board.css'
import '../theme/screen.css'
import '../theme/windows.css'
import { LobbyRoom } from './LobbyRoom'
import { Page, Panel } from './Page'

const TAP_SLOP = 8 // px; a longer drag moves the map
const TAB_TOPIC: Record<Tab, TopicName> = {
  build: 'costs',
  info: 'costs',
  wardens: 'wardens',
  improve: 'improve',
  trade: 'trade',
  cards: 'progress',
}

/** `/game/:id`: the waiting room before the start, and the game after it. The live connection says which. */
export function GamePage() {
  const { id = '' } = useParams()
  const { t } = useTranslation()
  const { status, online, lobby, view, map, problem } = useGame()
  useEffect(() => openGame(id), [id])

  if (status === 'refused') {
    return (
      <Page ready>
        <Panel title={t(`errors:${problem?.code}`)}>
          <Link to="/" className="self-start py-2 underline">
            {t('menu.home')}
          </Link>
        </Panel>
      </Page>
    )
  }
  if (status === 'lobby' && lobby) {
    return (
      <>
        {!online && (
          <p role="status" className="bg-alarm p-2 text-center font-semibold text-white">
            {t('game.reconnecting')}
          </p>
        )}
        <LobbyRoom key={lobby.id} game={lobby} />
      </>
    )
  }
  if (status === 'playing' && view && map) return <Table view={view} map={map} />
  return <Page ready={false}>{null}</Page>
}

/** The game screen. */
function Table({ view, map }: { view: View; map: BoardMap }) {
  const { t } = useTranslation()
  const { game, online, players, mode, chosen, drawer, side, sending, moments, log, notes } = useGame()
  const { style, tile, piece, padding, scenery, confirm, talk, assistant } = useSettings()
  const loading = useSolid((solid) => solid.state === 'loading')
  useTidyOffers(view)
  const [focus, setFocus] = useState<number | null>(null)
  const [read, setRead] = useState(view.meta.seq) // the last event before the log was closed
  const [heard, setHeard] = useState(0) // the last message before the window of the messages was closed
  const [sideBefore, setSideBefore] = useState(side)
  const [place, setPlace] = useState<string | null>(null) // where something in the log happened
  const [hint, setHint] = useState<Ghost['kind'] | null>(null) // what the mouse points at in the box at a place
  const [asked, setAsked] = useState<{ at: string; seq: number } | null>(null) // what is this on the map?
  const [closed, setClosed] = useState(false) // the result
  const [recenter, setRecenter] = useState(0)
  const [lookedAway, setLookedAway] = useState<string | null>(null) // from the sheet with this decision
  const [pressed, setPressed] = useState({ x: 0, y: 0 })
  const pieces = useMemo(() => piecesOf(view), [view])
  const { me, meta, board, legal } = view
  const messages = notes.filter((note) => note.kind === 'talk')
  const lastMessage = messages.at(-1)?.id ?? 0
  // While a command is on its way, the old question must not be answered again.
  const away = players.some((player) => player.seat === me.seat && player.can_return)
  // First the person sees how the attack ended.
  const attacked = moments.some((moment) => moment.kind === 'attack')
  const silent = sending !== null || away || attacked
  const stealing = silent ? undefined : legal.decisions.find(({ kind }) => kind === 'choose_steal_victim')
  const lesson = useLesson()
  const question = useMemo(
    () => (silent ? null : onlyTheLesson(questionOf(view, map, mode), lesson)),
    [silent, view, map, mode, lesson],
  )
  const sheet = away || attacked ? undefined : sheetOf(view)
  const hidden = sheet !== undefined && sheet.id === lookedAway
  const forced = away || legal.decisions.length > 0 || Boolean(question?.forced)
  // What stood in a window until it closed has been seen.
  if (side !== sideBefore) {
    setSideBefore(side)
    if (side === 'log' || sideBefore === 'log') setRead(meta.seq)
    if (side === 'talk' || sideBefore === 'talk') setHeard(lastMessage)
  }

  useEffect(() => {
    if (!place) return
    const end = window.setTimeout(() => setPlace(null), 2000)
    return () => window.clearTimeout(end)
  }, [place])

  const over = meta.phase === 'GAME_OVER'
  const myTurn = !over && meta.active === me.seat
  const waits = !over && !myTurn && legal.decisions.length > 0
  useEffect(() => {
    document.title = myTurn ? t('title.your_turn') : waits ? t('title.waits_for_you') : t('app.name')
    return () => {
      document.title = t('app.name')
    }
  }, [t, myTurn, waits])

  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      const open = useGame.getState()
      // The trade table under a window is not to be seen, so Escape does not close it.
      if (open.side) openSide(null)
      else if (open.drawer) openDrawer(null)
      else cancel(question)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [question])

  const pick = (id: string) => {
    if (!question) return
    const step = question.pick(id)
    // Moving on to the next question changes nothing yet, so it needs no second tap.
    const ask = question.confirm || (confirm && !('mode' in step))
    if (question.choices?.(id).length || ask) choose(id)
    else run(step)
  }
  const select = (seat: number | null, at?: string) => {
    setAsked(at && calm ? { at, seq: meta.seq } : null)
    const warden = board.knights.find((knight) => knight.vertex === at && knight.owner === me.seat)
    if (warden && !forced) {
      setAsked(null)
      openDrawer(null)
      setMode({ kind: 'warden', at: warden.vertex })
    } else {
      if (mode.kind === 'warden' || mode.kind === 'place') setMode(IDLE)
      setFocus(seat)
    }
  }
  // Without a question, a tap on a place asks what to build there, and a tap on a ship moves it.
  const offers = useMemo(() => offersByPlace(view), [view])
  const calm = !silent && !question && !forced
  const spots = useMemo(
    () => (calm ? [...offers.keys(), ...Object.keys(legal.move_ship ?? {})] : []),
    [calm, offers, legal.move_ship],
  )
  const here = calm && mode.kind === 'place' ? offers.get(mode.at) : undefined
  const openSpot = (at: string) => {
    openDrawer(null)
    setAsked(null)
    setHint(null)
    // One of my ships that can move: the map shows at once where it can go.
    setMode(legal.move_ship?.[at] ? { kind: 'move_ship', from: at } : { kind: 'place', at })
  }

  let ghost: Ghost | null = null
  let box: PlaceBox | null = null
  if (question && chosen) {
    const kind = question.ghostAt?.(chosen) ?? question.ghost
    ghost = { kind, at: chosen, seat: me.seat, level: question.level }
    box = { at: chosen, content: <AskHere question={question} chosen={chosen} /> }
  } else if (here && mode.kind === 'place') {
    ghost = hint && { kind: hint, at: mode.at, seat: me.seat }
    box = { at: mode.at, content: <BuildHere view={view} offers={here} onHint={setHint} /> }
  } else if (assistant && calm && !drawer && mode === IDLE && asked?.seq === meta.seq) {
    box = { at: asked.at, content: <WhatIsThis view={view} map={map} at={asked.at} /> }
  }
  const seaClick = (event: MouseEvent) => {
    const dragged = Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) > TAP_SLOP
    if (dragged || (event.target as Element).closest('[data-id]')) return
    setAsked(null)
    cancel(question)
  }

  return (
    <div
      className="game"
      style={seatColors(players, me.seat)}
      data-ready={online && !sending && !moments.length && !loading}
      data-phase={meta.phase}
      data-seq={meta.seq}
    >
      <main className={`map${side || drawer?.tab === 'trade' ? ' with-side' : ''}`}>
        <div
          className="board"
          role="presentation"
          onPointerDownCapture={({ clientX, clientY }) => setPressed({ x: clientX, y: clientY })}
          onClick={seaClick}
        >
          <Board
            map={map}
            hexes={board.hexes}
            harbors={board.harbors}
            robber={board.robber}
            pirate={board.pirate}
            merchant={board.merchant}
            pieces={pieces}
            style={style}
            sizes={{ tile, piece, padding, scenery }}
            targets={question?.targets}
            ghost={ghost}
            chosen={actingAt(mode)}
            focus={focus}
            fresh={place ? [place] : undefined}
            place={place}
            recenter={recenter}
            test={game?.is_test}
            onPick={pick}
            spots={spots}
            box={box}
            onSpot={openSpot}
            onSelect={select}
          />
        </div>
        <Top view={view} />
        <Players view={view} focus={focus} onFocus={setFocus} />
        {game?.is_tutorial && <Guide view={view} />}
        <Tools
          side={side}
          news={side === 'log' ? 0 : logged(log).filter((event) => event.seq > read).length}
          messages={
            side === 'talk' || !talk
              ? 0
              : messages.filter((note) => note.fresh && note.id > heard && note.seat !== me.seat).length
          }
        />
        {side === 'log' && <LogWindow view={view} onShow={setPlace} />}
        {side === 'talk' && <Messages view={view} />}
        {side === 'dice' && game && <DiceStats game={game} view={view} />}
        {side === 'info' && game && <GameInfo game={game} view={view} />}
        {side === 'help' && <HelpWindow view={view} />}
        {over && closed && (
          <button className="result main" onClick={() => setClosed(false)}>
            {t('summary.title')}
          </button>
        )}
        {sheet && hidden && <BackToSheet decision={sheet} onBack={() => setLookedAway(null)} />}
        {sheet && (
          <DecisionSheet
            key={sheet.id}
            decision={sheet}
            view={view}
            hidden={hidden}
            onLook={() => setLookedAway(sheet.id)}
          />
        )}
        {stealing && <StealWindow decision={stealing} view={view} />}
        {away && game && <AwayBar game={game} />}
        {drawer && (
          <section
            className={`drawer panel${drawer.tab === 'trade' ? ' beside-map' : ''}`}
            data-drawer={drawer.tab}
            hidden={drawer.tab === 'trade' && side !== null}
          >
            <h2>
              {drawer.tab === 'trade' && t('tab.trade')}
              {drawer.tab === 'cards' && t('player.progress')}
              {drawer.tab !== 'trade' && drawer.tab !== 'cards' && <Tabs tab={drawer.tab} />}
              <HelpMark topic={TAB_TOPIC[drawer.tab]} />
              <button className="round" aria-label={t('game.close')} onClick={() => openDrawer(null)}>
                ✕
              </button>
            </h2>
            {drawer.tab === 'cards' && <CardsView view={view} />}
            {drawer.tab === 'build' && <BuildView view={view} />}
            {drawer.tab === 'wardens' && <WardensView view={view} />}
            {drawer.tab === 'improve' && <ImproveView view={view} />}
            {drawer.tab === 'trade' && (
              <TradeTable key={drawer.repliesTo ?? ''} view={view} repliesTo={drawer.repliesTo} />
            )}
            {drawer.tab === 'info' && <InfoView view={view} />}
          </section>
        )}
        {!over && (!drawer || drawer.tab === 'trade') && !question && !sheet && mode.kind !== 'warden' && (
          <OfferTray view={view} />
        )}
        {side === 'menu' && game && <Menu game={game} view={view} onWhole={() => setRecenter((times) => times + 1)} />}
        <Moments view={view} />
        {over && !closed && !moments.length && <Summary view={view} game={game} onClose={() => setClosed(true)} />}
      </main>
      <Bottom
        view={view}
        busy={forced || (attacked && !drawer) || moments.some(({ kind }) => kind === 'dice')}
        onCancel={question?.forced ? undefined : () => cancel(question)}
      >
        {question && <AskBar question={question} view={view} />}
        {!question && mode.kind === 'warden' && !forced && <WardenBar view={view} map={map} at={mode.at} />}
      </Bottom>
    </div>
  )
}
