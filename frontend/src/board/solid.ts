// What the 3D board is doing now, and what happens if it does not work. The flat board is always there instead.
import { create } from 'zustand'
import { useSettings } from '../settings'

/** `off`: the flat board was chosen. `missing`: this device cannot do it. `stopped`: it worked or could work, but not now. */
type Solid = { state: 'off' | 'loading' | 'on' | 'missing' | 'stopped'; attempt: number }

let possible: boolean | null = null
/** Asked only once: each question needs a drawing context, and a device has few of them. */
export function canShow3D(): boolean {
  if (possible === null) {
    const context = document.createElement('canvas').getContext('webgl2')
    possible = context !== null
    context?.getExtension('WEBGL_lose_context')?.loseContext()
  }
  return possible
}

const first = () => (canShow3D() ? 'loading' : 'missing')
/** Not saved: each visit starts again. Only the choice itself is a setting. */
export const useSolid = create<Solid>()(() => ({
  state: useSettings.getState().board === '3d' ? first() : 'off',
  attempt: 0,
}))

const JUST_NOW = 5000 // ms
let lost = false // the device took the graphics memory away
let backAt = -Infinity // when the page became visible again

export const start = () => useSolid.setState({ state: first() })
export const drawn = () => useSolid.setState(({ state }) => (state === 'loading' ? { state: 'on' } : {}))
const retry = () => {
  lost = false
  backAt = -Infinity
  useSolid.setState(({ attempt }) => ({ state: 'loading', attempt: attempt + 1 }))
}

export function stop(reason: 'failed' | 'lost') {
  // Some devices tell a page only when it is back that its memory is gone.
  if (reason === 'lost' && performance.now() - backAt < JUST_NOW) return retry()
  // In the background, a mistake while starting has the same cause.
  lost = reason === 'lost' || document.hidden
  useSolid.setState({ state: 'stopped' })
}

// A tablet takes the graphics memory of pages in the background. Nobody should have to know that, so try once again.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return
  if (lost && useSolid.getState().state === 'stopped') retry()
  else backAt = performance.now()
})

/** Which board is on the screen, or will be in a moment. */
export const useShown = () => useSolid(({ state }) => (state === 'on' || state === 'loading' ? '3d' : 'flat'))

export function chooseBoard(board: 'flat' | '3d') {
  if (board === '3d' && !canShow3D()) return
  if (board === '3d' && useSolid.getState().state === 'stopped') retry()
  useSettings.getState().change({ board })
}
