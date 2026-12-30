import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Emoji, Target } from '../api/types'
import { react, reactionKey, useGame } from '../store/game'
import { EMOJI_NAMES, EMOJIS, TONES } from './emojis'
import { nameOf, seatColor } from './parts'

const ROOM = 150 // px, what the box with the emojis needs above a line

type Props = { target: Target; id: number; open: boolean; onOpen: (open: boolean) => void }

/** The emojis on one line of the table, and the button for my own. */
export function Reactions({ target, id, open, onOpen }: Props) {
  const { t } = useTranslation()
  const [below, setBelow] = useState(false)
  const key = reactionKey(target, id)
  const { players, seat: me } = useGame()
  const given = useGame((state) => state.reactions[key]) ?? {}
  const by = (emoji: Emoji) =>
    Object.keys(given)
      .map(Number)
      .filter((seat) => given[seat] === emoji)
  return (
    <span className="reactions">
      {EMOJI_NAMES.filter((emoji) => by(emoji).length).map((emoji) => (
        <button
          key={emoji}
          className="given"
          data-given={emoji}
          aria-pressed={given[me] === emoji}
          title={by(emoji)
            .map((seat) => nameOf(players, seat))
            .join(', ')}
          onClick={() => react(target, id, emoji)}
        >
          {EMOJIS[emoji]}
          {by(emoji).map((seat) => (
            <i key={seat} className="dot-seat" style={{ background: seatColor(seat) }} />
          ))}
        </button>
      ))}
      <button
        className="more"
        data-react={key}
        aria-label={t('table.react')}
        aria-expanded={open}
        onClick={({ currentTarget }) => {
          const list = currentTarget.closest('.log')?.getBoundingClientRect().top ?? 0
          setBelow(currentTarget.getBoundingClientRect().top - list < ROOM)
          onOpen(!open)
        }}
      >
        ☺
      </button>
      {open && (
        <EmojiPicker
          below={below}
          chosen={given[me]}
          onPick={(emoji) => {
            react(target, id, emoji)
            onOpen(false)
          }}
        />
      )}
    </span>
  )
}

type PickerProps = { chosen?: Emoji; below?: boolean; onPick: (emoji: Emoji) => void }

export function EmojiPicker({ chosen, below, onPick }: PickerProps) {
  const { t } = useTranslation()
  return (
    <span className={`picker${below ? ' below' : ''}`} role="group" aria-label={t('table.react')}>
      {Object.entries(TONES).map(([tone, emojis]) => (
        <span key={tone} className="tone" data-tone={tone} title={t(`table.tone_${tone}`)}>
          {emojis.map((emoji) => (
            <button
              key={emoji}
              type="button"
              data-emoji={emoji}
              aria-label={t(`table.emoji_${emoji}`)}
              title={t(`table.emoji_${emoji}`)}
              aria-pressed={chosen === emoji}
              onClick={() => onPick(emoji)}
            >
              {EMOJIS[emoji]}
            </button>
          ))}
        </span>
      ))}
    </span>
  )
}
