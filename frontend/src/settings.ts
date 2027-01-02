import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { STYLES, type Style } from './art/pictures'
import { isSize, type Size } from './board/sizes'
import { isLanguage, languageOfBrowser, type Language } from './i18n/languages'

export type Motion = 'normal' | 'fast' | 'off'
type Settings = {
  language: Language
  board: 'flat' | '3d'
  style: Style
  /** The sizes on the map: of the Tiles, of the pieces, of the sand around each landscape, and of its scenery in 3D. */
  tile: Size
  piece: Size
  padding: Size
  scenery: Size
  motion: Motion
  confirm: boolean
  talk: boolean
  /** Whether an offer that asks for cards that I do not have gets a No without a tap. */
  refuseUnpayable: boolean
  /** Question marks beside the things of the game, each with an explanation. */
  assistant: boolean
}
type Store = Settings & { change: (values: Partial<Settings>) => void }

const matches = (query: string) => window.matchMedia(query).matches

/** What each device remembers for itself. */
export const useSettings = create<Store>()(
  persist(
    (set) => ({
      language: languageOfBrowser(),
      board: 'flat',
      style: 'Miniature',
      tile: 'M',
      piece: 'L',
      padding: 'L',
      scenery: 'L',
      motion: matches('(prefers-reduced-motion: reduce)') ? 'off' : 'normal',
      confirm: matches('(pointer: coarse)'),
      talk: true, // whether the messages of the others are shown
      refuseUnpayable: false,
      assistant: true,
      change: (values) => set(values),
    }),
    {
      name: 'litora.settings',
      version: 1,
      // Before version 1, "Drawn" was what everybody got. Now that is "Miniature".
      migrate: (old, version) => {
        const saved = old as Store
        return version < 1 && saved.style === 'Drawn' ? { ...saved, style: 'Miniature' as const } : saved
      },
      // What was saved before a setting existed, or is not one of its values, gives the default.
      merge: (stored, current) => {
        const saved = { ...current, ...(stored as Partial<Settings>) }
        const size = (value: unknown, otherwise: Size) => (isSize(value) ? value : otherwise)
        // A style that is gone, such as the former "Engraved", gives the default too.
        const style = STYLES.includes(saved.style) ? saved.style : current.style
        const [tile, piece] = [size(saved.tile, current.tile), size(saved.piece, current.piece)]
        const [padding, scenery] = [size(saved.padding, current.padding), size(saved.scenery, current.scenery)]
        return { ...saved, style, tile, piece, padding, scenery }
      },
    },
  ),
)

// ?lang=uk&board=3d&style=Blocks&tile=XL&piece=M&padding=M&scenery=XL&motion=off&confirm=true&assistant=false: for pictures and
// tests. Later visits keep it.
const wanted = new URLSearchParams(window.location.search)
const language = wanted.get('lang')
const board = wanted.get('board')
const style = STYLES.find((name) => name === wanted.get('style'))
const tile = wanted.get('tile')
const piece = wanted.get('piece')
const padding = wanted.get('padding')
const scenery = wanted.get('scenery')
const motion = wanted.get('motion')
const confirm = wanted.get('confirm')
const assistant = wanted.get('assistant')
useSettings.setState({
  ...(isLanguage(language) ? { language } : {}),
  ...(board === 'flat' || board === '3d' ? { board } : {}),
  ...(style ? { style } : {}),
  ...(isSize(tile) ? { tile } : {}),
  ...(isSize(piece) ? { piece } : {}),
  ...(isSize(padding) ? { padding } : {}),
  ...(isSize(scenery) ? { scenery } : {}),
  ...(motion === 'normal' || motion === 'fast' || motion === 'off' ? { motion } : {}),
  ...(confirm ? { confirm: confirm === 'true' } : {}),
  ...(assistant ? { assistant: assistant === 'true' } : {}),
})

const RATE: Record<Motion, number> = { normal: 1, fast: 2, off: 0 }
export const rate = () => RATE[useSettings.getState().motion]
/** The length of a movement in milliseconds. Times for reading are not movements and stay the same. */
export const pace = (ms: number) => (rate() ? ms / rate() : 0)

const show = (value: Motion) => {
  document.documentElement.dataset.motion = value
}
show(useSettings.getState().motion)
useSettings.subscribe((state) => show(state.motion))
document.addEventListener('animationstart', (event) => {
  // The styles have the normal speed. `show` is a text to read.
  if (rate() <= 1 || event.animationName === 'show' || !(event.target instanceof Element)) return
  for (const animation of event.target.getAnimations()) animation.playbackRate = rate()
})
