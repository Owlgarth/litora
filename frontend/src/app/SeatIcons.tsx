import { useTranslation } from 'react-i18next'
import type { Seat } from '../api/types'
import { DARK } from '../game/colors'

/** Who sits in the room, in short: a person, a bot or an empty place for each seat, in the colour of the player. */
export function SeatIcons({ seats }: { seats: Seat[] }) {
  const { t } = useTranslation()
  const who = ({ name, controller }: Seat) =>
    controller === 'open' ? t('lobby.open') : controller === 'bot' ? `${name} (${t('game.bot')})` : name
  return (
    <span role="img" aria-label={seats.map(who).join(', ')} className="flex gap-2">
      {seats.map((seat) => (
        <svg key={seat.seat} data-seat-icon={seat.controller} viewBox="0 0 24 24" className="size-6" {...paint(seat)}>
          <title>{who(seat)}</title>
          {seat.controller === 'open' && <circle cx="12" cy="12" r="9" strokeDasharray="3.5 3.5" />}
          {seat.controller === 'human' && (
            <>
              <circle cx="12" cy="7.5" r="4.5" />
              <path d="M3 22c0-5.5 4-8 9-8s9 2.5 9 8z" />
            </>
          )}
          {seat.controller === 'bot' && (
            <>
              <path d="M12 7V2.5" />
              <rect x="3" y="7" width="18" height="14" rx="3" />
              <path d="M8.5 12v3M15.5 12v3" stroke="var(--mark)" strokeWidth="2.5" />
            </>
          )}
        </svg>
      ))}
    </span>
  )
}

const paint = ({ color_key: color }: Seat) => {
  if (!color) return { fill: 'none', stroke: 'var(--color-muted)', strokeWidth: 1.5 }
  // A dark figure would disappear on the dark panel, so it gets a light line.
  const dark = DARK.includes(color)
  return {
    fill: `var(--player-${color})`,
    stroke: dark ? `var(--edge-${color})` : `var(--player-${color})`,
    strokeWidth: 1.5,
    style: { '--mark': dark ? '#fff' : '#201b26' } as object,
  }
}
