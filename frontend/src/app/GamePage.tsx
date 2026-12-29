import { useEffect, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'
import type { View } from '../api/types'
import { InkFilter } from '../art/Art'
import { FlatBoard, piecesOf } from '../board/FlatBoard'
import type { BoardMap } from '../board/geometry'
import { seatColors } from '../game/colors'
import { useSettings } from '../settings'
import { openGame, useGame } from '../store/game'
import '../theme/game.css'
import { LobbyRoom } from './LobbyRoom'
import { Page, Panel } from './Page'

/** `/game/:id`: the waiting room before the start, and the game after it. The live connection says which. */
export function GamePage() {
  const { id = '' } = useParams()
  const { t } = useTranslation()
  const { status, online, lobby, view, map, refusal } = useGame()
  useEffect(() => openGame(id), [id])

  if (status === 'refused') {
    return (
      <Page ready>
        <Panel title={t(`errors:${refusal}`)}>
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
        {!online && <NoConnection />}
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
  const online = useGame((state) => state.online)
  const players = useGame((state) => state.players)
  const style = useSettings((settings) => settings.style)
  const pieces = useMemo(() => piecesOf(view), [view])
  const { me, meta, board } = view
  return (
    <div className="game" style={seatColors(players, me.seat)} data-ready={online} data-seq={meta.seq}>
      <header>
        <Link to="/" aria-label={t('menu.home')} className="text-2xl font-bold">
          {t('app.name')}
        </Link>
        <div className="task">
          <b>{t('game.turn', { turn: meta.turn })}</b>
          {!online && (
            <small role="status" className="bad">
              {t('game.reconnecting')}
            </small>
          )}
        </div>
      </header>
      <main className="map">
        <div className="board">
          <FlatBoard
            map={map}
            hexes={board.hexes}
            harbors={board.harbors}
            robber={board.robber}
            pirate={board.pirate}
            merchant={board.merchant}
            pieces={pieces}
            style={style}
          />
        </div>
      </main>
      <InkFilter />
    </div>
  )
}

function NoConnection() {
  const { t } = useTranslation()
  return (
    <p role="status" className="bg-bad p-2 text-center font-semibold text-white">
      {t('game.reconnecting')}
    </p>
  )
}
