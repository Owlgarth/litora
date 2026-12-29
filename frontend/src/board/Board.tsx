// The board that the player has chosen. The 3D one is large, so it is loaded only when somebody wants it.
import { Component, useEffect, useState, type ComponentType, type ReactNode } from 'react'
import { useSettings } from '../settings'
import { FlatBoard } from './FlatBoard'
import type { BoardProps } from './marks'
import { drawn, start, stop, useSolid } from './solid'

type Solid = ComponentType<BoardProps & { onDrawn: () => void; onLost: () => void }>
const lost = () => stop('lost')

export function Board(props: BoardProps) {
  const chosen = useSettings((settings) => settings.board) === '3d'
  const { state, attempt } = useSolid()
  const [Board3D, setBoard3D] = useState<Solid | null>(null)
  useEffect(() => {
    if (!chosen) return
    let needed = true
    start()
    if (useSolid.getState().state === 'loading')
      import('./three/Board3D').then(
        (file) => needed && setBoard3D(() => file.default),
        () => needed && stop('failed'), // for example, because the server has a new version
      )
    return () => {
      needed = false
      useSolid.setState({ state: 'off' })
    }
  }, [chosen, attempt])
  const works = chosen && (state === 'loading' || state === 'on')
  return (
    <>
      {/* Until the first picture is there, the flat board stays, so nobody sees an empty map. */}
      {!(works && state === 'on') && <FlatBoard {...props} />}
      {works && Board3D && (
        <Safety key={attempt}>
          <Board3D {...props} onDrawn={drawn} onLost={lost} />
        </Safety>
      )}
    </>
  )
}

/** A mistake while drawing in 3D must not take the game away. */
class Safety extends Component<{ children: ReactNode }, { broken: boolean }> {
  override state = { broken: false }
  static getDerivedStateFromError() {
    return { broken: true }
  }
  override componentDidCatch() {
    stop('failed')
  }
  override render() {
    return !this.state.broken && this.props.children
  }
}
