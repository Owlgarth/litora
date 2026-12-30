import { useEffect, useMemo, useState, type MouseEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'
import type { View } from '../api/types'
import { Board } from '../board/Board'
import { piecesOf } from '../board/FlatBoard'
import type { BoardMap } from '../board/geometry'
import type { Ghost, PlaceBox } from '../board/marks'
import { canShow3D, chooseBoard, useShown, useSolid } from '../board/solid'
import { AskBar, cancel, WardenBar } from '../game/AskBar'
import { AskHere, BuildHere } from '../game/AtPlace'
import { Bottom, Tabs } from '../game/Bottom'
import { BuildView, ImproveView, InfoView, WardensView } from '../game/Build'
import { CardsView } from '../game/CardsView'
import { seatColors } from '../game/colors'
import { BackToSheet, DecisionSheet, sheetOf, StealWindow } from '../game/Decisions'
import { DiceStats } from '../game/DiceStats'
import { logged } from '../game/Log'
import { AwayBar, Menu } from '../game/Menu'
import { actingAt, IDLE } from '../game/mode'
import { Moments } from '../game/Moments'
import { Players } from '../game/Players'
import { questionOf } from '../game/question'
import { useTidyOffers } from '../game/offers'
import { offersByPlace } from '../game/quick'
import { Summary } from '../game/Summary'
import { Table as TableTalk } from '../game/Table'
import { Tools, Top, type Side } from '../game/TopBar'
import { OfferTray, TradeTable } from '../game/Trade'
import { useSettings } from '../settings'
import { choose, openDrawer, openGame, run, setMode, useGame } from '../store/game'
import '../theme/board.css'
import '../theme/screen.css'
import '../theme/windows.css'
import { LobbyRoom } from './LobbyRoom'
import { Page, Panel } from './Page'

const TAP_SLOP = 8 // px; a longer drag moves the map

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
        <LobbyRoom game={lobby} />
      </>
    )
  }
  if (status === 'playing' && view && map) return <Table view={view} map={map} />
  return <Page ready={false}>{null}</Page>
}

/** The game screen. */
function Table({ view, map }: { view: View; map: BoardMap }) {
  const { t } = useTranslation()
  const { game, online, players, mode, chosen, drawer, sending, moments, log, notes } = useGame()
  const { style, confirm } = useSettings()
  const shown = useShown()
  const loading = useSolid((solid) => solid.state === 'loading')
  useTidyOffers(view)
  const [focus, setFocus] = useState<number | null>(null)
  const [menu, setMenu] = useState(false)
  const [side, setSide] = useState<Side | null>(null)
  const [read, setRead] = useState(view.meta.seq) // the last event before the log was closed
  const [heard, setHeard] = useState(0) // the last message before the log was closed
  const [place, setPlace] = useState<string | null>(null) // where something in the log happened
  const [hint, setHint] = useState<Ghost['kind'] | null>(null) // what the mouse points at in the box at a place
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
  const question = useMemo(() => (silent ? null : questionOf(view, map, mode)), [silent, view, map, mode])
  const sheet = away || attacked ? undefined : sheetOf(view)
  const hidden = sheet !== undefined && sheet.id === lookedAway
  const forced = away || legal.decisions.length > 0 || Boolean(question?.forced)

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
      if (menu) setMenu(false)
      else if (useGame.getState().drawer) openDrawer(null)
      else cancel(question)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [question, menu])

  const pick = (id: string) => {
    if (!question) return
    const step = question.pick(id)
    // Moving on to the next question changes nothing yet, so it needs no second tap.
    const ask = question.confirm || (confirm && !('mode' in step))
    if (question.choices?.(id).length || ask) choose(id)
    else run(step)
  }
  const select = (seat: number | null, at?: string) => {
    const warden = board.knights.find((knight) => knight.vertex === at && knight.owner === me.seat)
    if (warden && !forced) {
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
  }
  const seaClick = (event: MouseEvent) => {
    const dragged = Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) > TAP_SLOP
    if (!dragged && !(event.target as Element).closest('[data-id]')) cancel(question)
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
            targets={question?.targets}
            ghost={ghost}
            chosen={actingAt(mode)}
            focus={focus}
            fresh={place ? [place] : undefined}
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
        <Tools
          side={side}
          news={side === 'log' ? 0 : logged(log).filter((event) => event.seq > read).length}
          messages={
            side === 'log'
              ? 0
              : messages.filter((note) => note.fresh && note.id > heard && note.seat !== me.seat).length
          }
          onMenu={() => setMenu(!menu)}
          onSide={(wanted) => {
            setSide(side === wanted ? null : wanted)
            if (side === 'log' || wanted === 'log') {
              setRead(meta.seq)
              setHeard(lastMessage)
            }
          }}
          onWhole={() => setRecenter((times) => times + 1)}
        >
          {canShow3D() && (
            <button
              data-action="switch_board"
              aria-label={t(shown === '3d' ? 'board.to_flat' : 'board.to_3d')}
              title={t(shown === '3d' ? 'board.to_flat' : 'board.to_3d')}
              onClick={() => chooseBoard(shown === '3d' ? 'flat' : '3d')}
            >
              {t(shown === '3d' ? 'menu.board_flat' : 'menu.board_3d')}
            </button>
          )}
        </Tools>
        {drawer?.tab !== 'trade' && side === 'log' && <TableTalk view={view} onShow={setPlace} />}
        {drawer?.tab !== 'trade' && side === 'dice' && game && <DiceStats game={game} view={view} />}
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
          <section className={`drawer panel${drawer.tab === 'trade' ? ' beside-map' : ''}`} data-drawer={drawer.tab}>
            <h2>
              {drawer.tab === 'trade' && t('tab.trade')}
              {drawer.tab === 'cards' && t('player.progress')}
              {drawer.tab !== 'trade' && drawer.tab !== 'cards' && <Tabs tab={drawer.tab} />}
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
        {menu && game && <Menu game={game} view={view} onClose={() => setMenu(false)} />}
        <Moments view={view} />
        {over && !closed && !moments.length && <Summary view={view} onClose={() => setClosed(true)} />}
      </main>
      <Bottom
        view={view}
        busy={forced || (attacked && !drawer) || moments.some(({ kind }) => kind === 'dice')}
        onCancel={question?.forced ? undefined : () => cancel(question)}
      >
        {question && <AskBar question={question} />}
        {!question && mode.kind === 'warden' && !forced && <WardenBar view={view} map={map} at={mode.at} />}
      </Bottom>
    </div>
  )
}
