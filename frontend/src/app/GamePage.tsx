import { useEffect, useMemo, useState, type MouseEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'
import type { View } from '../api/types'
import { InkFilter } from '../art/Art'
import { FlatBoard, piecesOf } from '../board/FlatBoard'
import type { BoardMap } from '../board/geometry'
import { AskBar, cancel } from '../game/AskBar'
import { BuildView, InfoView } from '../game/Build'
import { seatColors } from '../game/colors'
import { BackToSheet, DecisionSheet, sheetOf } from '../game/Decisions'
import { Footer } from '../game/Footer'
import { AwayBar, Menu } from '../game/Menu'
import { Moments } from '../game/Moments'
import { Players } from '../game/Players'
import { questionOf } from '../game/question'
import { TopBar } from '../game/TopBar'
import { OfferTray, TradeTable } from '../game/Trade'
import { useSettings } from '../settings'
import { choose, openDrawer, openGame, run, useGame } from '../store/game'
import '../theme/game.css'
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
          <p role="status" className="bg-bad p-2 text-center font-semibold text-white">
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
  const { game, online, players, mode, chosen, drawer, sending, moments } = useGame()
  const { style, confirm } = useSettings()
  const [focus, setFocus] = useState<number | null>(null)
  const [menu, setMenu] = useState(false)
  const [recenter, setRecenter] = useState(0)
  const [lookedAway, setLookedAway] = useState<string | null>(null) // from the sheet with this decision
  const [pressed, setPressed] = useState({ x: 0, y: 0 })
  const pieces = useMemo(() => piecesOf(view), [view])
  const { me, meta, board, legal } = view
  // While a command is on its way, the old question must not be answered again.
  const away = players.some((player) => player.seat === me.seat && player.can_return)
  const silent = sending !== null || away
  const question = useMemo(() => (silent ? null : questionOf(view, map, mode)), [silent, view, map, mode])
  const sheet = away ? undefined : sheetOf(view)
  const hidden = sheet !== undefined && sheet.id === lookedAway
  const forced = away || legal.decisions.length > 0 || Boolean(question?.forced)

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
    if (question.choices?.(id).length || (confirm && !('mode' in step))) choose(id)
    else run(step)
  }
  const choices = (chosen && question?.choices?.(chosen)) || []
  const ghost =
    question && chosen ? { kind: question.ghostAt?.(chosen) ?? question.ghost, at: chosen, seat: me.seat } : null
  const seaClick = (event: MouseEvent) => {
    const dragged = Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) > TAP_SLOP
    if (!dragged && !(event.target as Element).closest('[data-id]')) cancel(question)
  }

  return (
    <div
      className="game"
      style={seatColors(players, me.seat)}
      data-ready={online && !sending && !moments.length}
      data-phase={meta.phase}
      data-seq={meta.seq}
    >
      <TopBar view={view} onMenu={() => setMenu(!menu)} />
      <main className="map">
        <div
          className="board"
          role="presentation"
          onPointerDownCapture={({ clientX, clientY }) => setPressed({ x: clientX, y: clientY })}
          onClick={seaClick}
        >
          <FlatBoard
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
            chosen={mode.kind === 'move_ship' ? mode.from : null}
            focus={focus}
            recenter={recenter}
            onPick={pick}
            onConfirm={question && chosen && !choices.length ? () => run(question.pick(chosen)) : undefined}
            onCancel={() => cancel(question)}
            onSelect={setFocus}
          />
        </div>
        <Players view={view} focus={focus} onFocus={setFocus} />
        <div className="view">
          <button
            aria-label={t('board.recenter')}
            title={t('board.recenter')}
            onClick={() => setRecenter((times) => times + 1)}
          >
            ⌖
          </button>
        </div>
        {question && <AskBar question={question} view={view} />}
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
        {away && game && <AwayBar game={game} />}
        {drawer && (
          <section className="drawer" data-drawer={drawer.tab}>
            <h2>
              {t(`tab.${drawer.tab}`)}
              <button className="round" aria-label={t('game.close')} onClick={() => openDrawer(null)}>
                ✕
              </button>
            </h2>
            {drawer.tab === 'build' && <BuildView view={view} />}
            {drawer.tab === 'trade' && (
              <TradeTable key={drawer.repliesTo ?? ''} view={view} repliesTo={drawer.repliesTo} />
            )}
            {drawer.tab === 'info' && <InfoView view={view} />}
          </section>
        )}
        {!drawer && !question && !sheet && <OfferTray view={view} />}
        {menu && game && <Menu game={game} view={view} onClose={() => setMenu(false)} />}
        <Moments view={view} />
      </main>
      <Footer view={view} busy={forced || moments[0]?.kind === 'dice'} />
      <InkFilter />
    </div>
  )
}
