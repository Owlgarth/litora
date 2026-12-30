import type { Emoji } from '../api/types'

/** The picture of each reaction. The server and the bots know only the words, and what each one means to them. */
export const EMOJIS: Record<Emoji, string> = {
  deal: '🤝',
  heart: '❤️',
  cheers: '🍻',
  thanks: '🙏',
  clap: '👏',
  smile: '😊',
  laugh: '😄',
  wink: '😉',
  cool: '😎',
  wow: '😮',
  think: '🤔',
  sad: '😢',
  angry: '😠',
  revenge: '😤',
  swords: '⚔️',
  devil: '😈',
  watching: '👀',
  down: '👎',
}
/** One row each: for a player, neither, and against a player. */
export const TONES = {
  friendly: ['deal', 'heart', 'cheers', 'thanks', 'clap', 'smile'],
  open: ['laugh', 'wink', 'cool', 'wow', 'think', 'sad'],
  hostile: ['angry', 'revenge', 'swords', 'devil', 'watching', 'down'],
} as const satisfies Record<string, readonly Emoji[]>
export const EMOJI_NAMES = Object.values(TONES).flat()
