// A small button with a symbol and no words. Pointing at it says its name and what it does, holding a finger on it too.
import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type PointerEvent, type ReactNode } from 'react'

const HOLD = 450 // milliseconds until a touch counts as holding
const READ = 2500 // and how long the box stays after the finger has gone

// `about` is also an attribute of HTML, with another meaning. `data-*` attributes go to the button.
type Props = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'title' | 'about'> & {
  name: string
  /** What it does, below the name in the box. */
  about?: ReactNode
}

export function HintButton({ name, about, className = '', children, onClick, ...button }: Props) {
  const id = useId()
  const [held, setHeld] = useState(false)
  const holding = useRef(false) // this touch was a hold, so it is not a tap
  const clock = useRef(0)
  useEffect(() => () => window.clearTimeout(clock.current), [])

  const down = ({ pointerType }: PointerEvent) => {
    holding.current = false
    window.clearTimeout(clock.current)
    setHeld(false)
    if (pointerType === 'mouse') return
    clock.current = window.setTimeout(() => {
      holding.current = true
      setHeld(true)
    }, HOLD)
  }
  const up = () => {
    window.clearTimeout(clock.current)
    if (holding.current) clock.current = window.setTimeout(() => setHeld(false), READ)
  }

  return (
    <button
      aria-label={name}
      aria-describedby={about ? id : undefined}
      {...button}
      className={`hinted${held ? ' held' : ''} ${className}`}
      onPointerDown={down}
      onPointerUp={up}
      onPointerCancel={up}
      onContextMenu={(event) => event.preventDefault()}
      onClick={(event) => (holding.current ? (holding.current = false) : onClick?.(event))}
    >
      {children}
      <span className="tip panel" role="tooltip">
        <strong>{name}</strong>
        {about && <span id={id}>{about}</span>}
      </span>
    </button>
  )
}
