import type { Emoji } from '../api/types'

/** The picture of each reaction. The server knows only the words. */
export const EMOJIS: Record<Emoji, string> = {
  laugh: '😄',
  deal: '🤝',
  clap: '👏',
  wow: '😮',
  sad: '😢',
  angry: '😠',
}
export const EMOJI_NAMES = Object.keys(EMOJIS) as Emoji[]
