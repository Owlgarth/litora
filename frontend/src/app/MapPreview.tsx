import { useMemo } from 'react'
import type { Scenario } from '../api/types'
import { boardMap } from '../board/geometry'
import { FlatBoard } from '../board/FlatBoard'
import { useSettings } from '../settings'

/** Land, sea and harbor places. Everything else is unknown before the start. */
export function MapPreview({ scenario }: { scenario: Scenario }) {
  const style = useSettings((settings) => settings.style)
  const map = useMemo(() => boardMap(scenario.shape), [scenario])
  const hexes = useMemo(
    () => scenario.shape.hexes.map(({ id }) => ({ id, terrain: null, number: null, island: null })),
    [scenario],
  )
  const harbors = useMemo(() => scenario.harbors.map((edge) => ({ edge, type: null })), [scenario])
  return (
    // Only a picture: without pointer events, the page can be scrolled over it.
    <div className="pointer-events-none overflow-hidden rounded-xl [&_text]:[text-anchor:middle]">
      <FlatBoard map={map} hexes={hexes} harbors={harbors} style={style} />
    </div>
  )
}
