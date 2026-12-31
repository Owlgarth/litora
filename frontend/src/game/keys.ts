// The numbers 1 to 9 build, recruit and improve, and T opens the trade. They work while every window is closed.
import { useEffect } from 'react'
import { openDrawer, useGame } from '../store/game'
import type { Now } from './now'

/** What the keys 1 to 9 start, by the name in the list of what is possible now. */
const KEYS = [
  'build_road',
  'build_ship',
  'build_settlement',
  'build_city',
  'build_city_wall',
  'recruit_knight',
  'improve_science',
  'improve_trade',
  'improve_politics',
]

export const keyOf = (id: string) => KEYS.indexOf(id) + 1

/** `busy`: something else has to be answered first. `asks`: a question about the map is open. */
export function useKeys(now: Now[], busy: boolean, asks: boolean) {
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.repeat || asks) return
      if ((event.target as Element).closest('input, select, textarea, [role="dialog"]')) return
      if (document.querySelector('.veil')) return // a window lies over the game
      // With Ukrainian letters, the key T writes another one. Then its place on the keyboard counts.
      const keys = [event.key.toLowerCase(), event.code.replace(/^(Key|Digit)/, '').toLowerCase()]
      if (keys.includes('t')) {
        if (!busy) openDrawer(useGame.getState().drawer?.tab === 'trade' ? null : { tab: 'trade' })
        return
      }
      const id = KEYS[Number(keys.find((key) => /^[1-9]$/.test(key))) - 1]
      if (id && !useGame.getState().sending) now.find((entry) => entry.id === id)?.run()
    }
    window.addEventListener('keydown', press)
    return () => window.removeEventListener('keydown', press)
  }, [now, busy, asks])
}
