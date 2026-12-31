// A harbor says in words what it does: under the mouse, and on a touch screen after a tap. Both boards use these marks.
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { CardIcon, Glyph, type Card } from '../art/icons'
import type { BoardMap, Point } from './geometry'

export type Harbor = { edge: string; type: string | null }

/** Where the marker of a harbor lies: `out` of the way from its Path to the middle of the sea Tile behind it. */
export function harborPlace(map: BoardMap, id: string, out: number) {
  const edge = map.edges.get(id)
  const sea = edge?.hexes.find((hex) => map.hexes.get(hex)?.sea)
  const middle = sea && map.hexes.get(sea)
  if (!edge || !middle) return null
  /** The direction from the land to the sea. */
  const away = { x: middle.x - edge.x, y: middle.y - edge.y }
  return { x: edge.x + away.x * out, y: edge.y + away.y * out, away }
}

type Shown = { edge: string; type: string; mark: DOMRect; away: Point; into: Element }

type Props = {
  map: BoardMap
  harbors: Harbor[]
  out: number
  /** How large the signs are drawn. */
  size: number
  lay: (point: Point, angle: number, id: string) => string
  wasTap: () => boolean
}

export function HarborMarks({ map, harbors, out, size, lay, wasTap }: Props) {
  const { t } = useTranslation()
  const [shown, setShown] = useState<Shown | null>(null)
  // It goes away with the next tap somewhere else, and when the map moves.
  useEffect(() => {
    if (!shown) return
    const always = () => setShown(null)
    const end = (event: Event) => {
      if (!(event.target as Element).closest?.('.harbor-mark')) always()
    }
    window.addEventListener('pointerdown', end, true)
    window.addEventListener('wheel', always, true)
    window.addEventListener('resize', always)
    return () => {
      window.removeEventListener('pointerdown', end, true)
      window.removeEventListener('wheel', always, true)
      window.removeEventListener('resize', always)
    }
  }, [shown])

  return (
    <>
      {harbors.map(({ edge, type }) => {
        const place = harborPlace(map, edge, out)
        // In a game, every harbor has its type. Without one, there is nothing to say.
        if (!place || !type) return null
        const { x, y, away } = place
        const show = (mark: Element) => {
          const into = mark.closest('.game') ?? document.body
          setShown({ edge, type, mark: mark.getBoundingClientRect(), away, into })
        }
        const mouse = (event: PointerEvent) => event.pointerType === 'mouse'
        return (
          <g
            key={edge}
            className={`harbor-mark${shown?.edge === edge ? ' on' : ''}`}
            data-harbor-mark={type}
            data-lay={`${edge} ${x} ${y} 0`}
            transform={lay({ x, y }, 0, edge)}
            role="button"
            tabIndex={-1} // the trade window says the rates to the keyboard
            aria-label={`${t(`harbor.${type}.name`)}: ${t(`harbor.${type}.deal`)}`}
            onPointerEnter={(event) => mouse(event) && show(event.currentTarget)}
            onPointerLeave={(event) => mouse(event) && setShown(null)}
            // While the map is dragged, the box would stay behind.
            onPointerMove={(event) => event.buttons > 0 && !wasTap() && setShown(null)}
            onClick={(event) => {
              event.stopPropagation()
              if (!wasTap()) return
              // A second tap takes it away again.
              const touched = (event.nativeEvent as globalThis.PointerEvent).pointerType !== 'mouse'
              if (touched && shown?.edge === edge) setShown(null)
              else show(event.currentTarget)
            }}
            onKeyDown={(event) => event.key === 'Enter' && show(event.currentTarget)}
          >
            <circle className="hit" r=".4" />
            <circle className="ring" r={0.35 * size} />
          </g>
        )
      })}
      {shown && createPortal(<HarborTip {...shown} />, shown.into)}
    </>
  )
}

const GAP = 8 // px between the marker and its box, and between the box and the edge of the screen

/** It stands on the sea side of the marker, so that it covers no place where the harbor can be built on. */
function HarborTip({ type, mark, away }: Shown) {
  const { t } = useTranslation()
  const box = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const element = box.current
    if (!element) return
    const { offsetWidth: w, offsetHeight: h } = element
    const [width, height] = [window.innerWidth, window.innerHeight]
    const within = (value: number, high: number) => Math.max(GAP, Math.min(value, high))
    const middle = { x: mark.left + mark.width / 2, y: mark.top + mark.height / 2 }
    let x = middle.x - w / 2
    let y = middle.y - h / 2
    const sideways = away.x > 0 ? mark.right + GAP : mark.left - GAP - w
    const fits = sideways >= GAP && sideways + w <= width - GAP
    // The boxes above and below the map have their own places, and this one stays off them.
    const beside = (part: string) => {
      const rect = document.querySelector(part)?.getBoundingClientRect()
      return rect && middle.x + w > rect.left && middle.x - w < rect.right ? rect : undefined
    }
    const up = away.y < 0
    const room = up
      ? mark.top - GAP - h >= (beside('.map > header')?.bottom ?? 0) + GAP
      : mark.bottom + GAP + h <= (beside('.desk')?.top ?? height) - GAP
    if (fits && (Math.abs(away.y) < 0.1 || !room)) x = sideways
    else {
      y = up ? mark.top - GAP - h : mark.bottom + GAP
      // Not straight above or below: a little to the side of the sea.
      x += Math.sign(Math.round(away.x * 10)) * w * 0.3
    }
    element.style.transform = `translate(${within(x, width - w - GAP)}px, ${within(y, height - h - GAP)}px)`
  })
  return (
    <div ref={box} className="harbor-tip panel" role="tooltip" data-harbor-tip={type}>
      {type === 'generic' ? <Glyph name="harbor" size={38} /> : <CardIcon card={type as Card} size={38} />}
      <strong>{t(`harbor.${type}.name`)}</strong>
      <span>{t(`harbor.${type}.deal`)}</span>
    </div>
  )
}
