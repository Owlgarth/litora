// Everything on the map that can be tapped or that points at something, for both boards. The boards only say how a mark
// lies on their ground.
import { useLayoutEffect, useMemo, useRef, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { View } from '../api/types'
import { ART, type Style } from '../art/pictures'
import { placeOf, type BoardMap, type Point } from './geometry'
import { HarborMarks, type Harbor } from './harbors'
import { pose, type Piece, type PieceKind } from './pieces'
import type { Scale, Sizes } from './sizes'

export type Hex = View['board']['hexes'][number]
/** A place that can be tapped. `path`: a line, `spot`: a Crossing, `push`: a Crossing with a Warden, `hex`: a whole Tile. */
export type Target = { id: string; look: 'path' | 'spot' | 'push' | 'hex'; seats?: number[]; faint?: boolean }
export type Ghost = { kind: PieceKind | 'robber' | 'pirate' | 'mark'; at: string; seat: number; level?: number }
/** A box that belongs to a place. */
export type PlaceBox = { at: string; content: ReactNode }

/** What both boards get. They know no rules: they draw it and report taps by ID. */
export type BoardProps = {
  map: BoardMap
  hexes: Hex[]
  harbors: Harbor[]
  style: Style
  /** Without it, the sizes that are the default. */
  sizes?: Sizes
  pieces?: Piece[]
  robber?: string | null
  pirate?: string | null
  merchant?: { hex: string; owner: number } | null
  targets?: Target[]
  ghost?: Ghost | null
  /** A ring around the piece that was chosen. */
  chosen?: string | null
  /** Hexes that light up, and places where something new was built. */
  glow?: string[]
  fresh?: string[]
  /** Only the pieces of this player keep their full colour. */
  focus?: number | null
  /** Change it to show the whole map again. */
  recenter?: number
  /** A place that was asked for in the log. */
  place?: string | null
  /** Places that can be tapped although nothing was asked. They are visible only under the mouse. */
  spots?: string[]
  /** It stays at its place while the map moves. */
  box?: PlaceBox | null
  /** A test game: the 3D board can say what a picture costs. */
  test?: boolean
  onPick?: (id: string) => void
  onSpot?: (id: string) => void
  onHover?: (seat: number | null) => void
  onSelect?: (seat: number | null, at?: string) => void
}

export const hexPath = (radius: number) =>
  `M${[0, 1, 2, 3, 4, 5]
    .map((i) => {
      const angle = Math.PI / 6 + (i * Math.PI) / 3
      return `${(Math.cos(angle) * radius).toFixed(3)},${(Math.sin(angle) * radius).toFixed(3)}`
    })
    .join('L')}Z`
export const TILE = hexPath(ART)

type Props = Pick<
  BoardProps,
  'map' | 'hexes' | 'harbors' | 'targets' | 'ghost' | 'chosen' | 'fresh' | 'spots' | 'onPick' | 'onSpot'
> & {
  pieces: Piece[]
  scale: Scale
  /** How far out at sea the marker of a harbor lies, see `harborPlace`. */
  harborOut: number
  /** The `transform` of something that lies on the ground at this point. The angle is in degrees. */
  lay: (point: Point, angle: number, id: string) => string
  /** Where tap areas overlap: which mark was meant by this click. Without it, the one that lies on top. */
  meant?: (event: MouseEvent, id: string) => string
  /** All tap areas are circles, because the board lays them itself. */
  round?: boolean
  /** Whether the click that is handled now was a tap, and not the end of a drag. */
  wasTap: () => boolean
}

export function Marks({ map, hexes, pieces, targets = [], ghost, chosen, fresh = [], spots = [], ...props }: Props) {
  const { harbors, harborOut, scale, lay, meant, round, wasTap, onPick, onSpot } = props
  // A ring around a piece is as large as the piece. It stays easy to see.
  const around = (radius: number) => radius * Math.min(1.2, Math.max(0.75, scale.piece))
  const { t } = useTranslation()
  const byId = useMemo(() => new Map(hexes.map((hex) => [hex.id, hex])), [hexes])
  const label = (id: string) => {
    const names = (map.hexes.has(id) ? [id] : ((map.vertices.get(id) ?? map.edges.get(id))?.hexes ?? []))
      .map((name) => byId.get(name))
      .map((hex) => (hex?.terrain ? `${t(`names:terrain.${hex.terrain}`)} ${hex.number ?? ''}`.trim() : ''))
      .filter(Boolean)
    const kind = map.hexes.has(id) ? 'hex' : map.vertices.has(id) ? 'vertex' : 'edge'
    return `${t(`names:board.${kind}`)}: ${names.join(', ') || t('names:terrain.sea')}`
  }
  const press = (id: string, action?: (id: string) => void) => ({
    role: 'button',
    tabIndex: 0,
    onClick: (event: MouseEvent) => {
      event.stopPropagation()
      if (wasTap()) action?.(meant ? meant(event, id) : id)
    },
    onKeyDown: (event: KeyboardEvent) => {
      if (event.key !== 'Enter' && event.key !== ' ') return
      event.preventDefault()
      action?.(id)
    },
  })
  /** Where a mark lies. The numbers stay in the page, so that a board can lay it again when its camera moves. */
  const ground = (id: string, asPath = map.edges.has(id), kind: PieceKind = 'road') => {
    const { x, y, angle } = asPath ? pose(map, kind, id) : { ...(placeOf(map, id) ?? { x: 0, y: 0 }), angle: 0 }
    return { transform: lay({ x, y }, angle, id), 'data-lay': `${id} ${x} ${y} ${angle}` }
  }
  const markAt = ghost?.kind === 'mark' ? ghost.at : null
  const markPoint = markAt && (map.edges.has(markAt) ? pose(map, 'ship', markAt) : placeOf(map, markAt))
  return (
    <>
      {/* First, so that every place that can be tapped lies on top of them. */}
      <HarborMarks {...{ map, harbors, lay, wasTap }} out={harborOut} size={scale.sign} />
      {fresh.map((id) => (
        <g key={id} {...ground(id, false)}>
          <circle className="flat-fresh" r=".5" />
        </g>
      ))}
      {chosen && !ghost && <circle className="flat-chosen" r={around(0.34)} {...ground(chosen, false)} />}
      {spots.map((id) => {
        const used = pieces.some((piece) => piece.at === id)
        const path = map.edges.has(id) && !used // on a used Path there is a ship
        return (
          <g
            key={id}
            className="flat-spot"
            data-spot={id}
            {...ground(id, map.edges.has(id), used ? 'ship' : 'road')}
            aria-label={label(id)}
            {...press(id, onSpot)}
            tabIndex={-1} // the drawer offers the same to the keyboard
          >
            {path ? (
              <>
                {round ? (
                  <circle className="hit" r=".24" />
                ) : (
                  <rect className="hit" x="-.3" y="-.17" width=".6" height=".34" rx=".1" />
                )}
                <rect className="hint" x="-.27" y="-.075" width=".54" height=".15" rx=".05" />
              </>
            ) : (
              <>
                <circle className="hit" r=".24" />
                <circle className={used ? 'hint around' : 'hint'} r={used ? around(0.19) : 0.19} />
              </>
            )}
          </g>
        )
      })}
      {!ghost &&
        targets.map(({ id, look, seats = [], faint }) => (
          <g
            key={id}
            className={`flat-target ${look}${faint ? ' faint' : ''}`}
            data-target={id}
            {...ground(id, look === 'path')}
            aria-label={label(id)}
            {...press(id, onPick)}
          >
            {look === 'hex' && <path d={TILE} transform={`scale(${scale.land})`} />}
            {look !== 'hex' && <circle className="hit" r=".34" />}
            {look === 'path' && <rect x="-.27" y="-.075" width=".54" height=".15" rx=".05" />}
            {look === 'spot' && <circle className="ring" r=".19" />}
            {look === 'push' && <circle className="ring" r={around(0.36)} />}
            {seats.map((seat, i) => (
              <circle
                key={seat}
                className="seat"
                cx={(i - (seats.length - 1) / 2) * 0.33}
                cy="-.42"
                r=".14"
                style={{ fill: `var(--seat-${seat})` }}
              />
            ))}
          </g>
        ))}
      {markAt && markPoint && (
        <circle
          className="flat-chosen"
          r={around(0.42)}
          transform={lay(markPoint, 0, markAt)}
          data-lay={`${markAt} ${markPoint.x} ${markPoint.y} 0`}
        />
      )}
    </>
  )
}

type Room = { width: number; height: number; left: number; right: number }

/**
 * The box at a place. It stands above it, or below it if there is no space, and never leaves the free part of the map.
 * `where` gives the pixel of the place inside of the board and the distance to keep. Call `layBox` when the camera moves.
 */
export function usePlaceBox(
  box: PlaceBox | null | undefined,
  where: (at: string) => (Point & { gap: number }) | null,
  room: () => Room | null,
) {
  const element = useRef<HTMLDivElement>(null)
  const layBox = () => {
    const spot = box && where(box.at)
    const space = room()
    if (!spot || !space || !element.current) return
    const { offsetWidth: w, offsetHeight: h } = element.current
    const within = (value: number, low: number, high: number) => Math.max(low, Math.min(value, high))
    const { x, y, gap } = spot
    const left = within(x - w / 2, space.left, space.width - w - space.right)
    const top = y - gap - h >= 8 ? y - gap - h : within(y + gap, 8, space.height - h - 8)
    element.current.style.transform = `translate(${left}px, ${top}px)`
  }
  useLayoutEffect(() => {
    layBox()
    window.addEventListener('resize', layBox)
    return () => window.removeEventListener('resize', layBox)
  })
  const content = box && (
    <div ref={element} className="at-place" role="presentation" onClick={(event) => event.stopPropagation()}>
      {box.content}
    </div>
  )
  return { layBox, content }
}
