// The bar with everything that can be bought. Each button always stands at the same place: lit if it is possible now,
// dark if not. Pointing at it says what it brings, what is missing, and why it cannot be used.
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import type { View } from '../api/types'
import { Glyph } from '../art/icons'
import type { GlyphName } from '../art/glyphs'
import { openDrawer, useGame } from '../store/game'
import { LEVELS, whyNotBuild, whyNotImprove, whyNotWarden } from './Build'
import type { Now } from './now'
import { CardList, CARDS, PRICES, Price, TRACK_CARD, TRACKS, type Pile } from './parts'
import { useOffers } from './offers'

type Entry = {
  /** The same as in the list of what is possible now. */
  id: string
  symbol: GlyphName
  /** The keys of the name and of the sentence that says what it brings. */
  text: string
  help: string
  price?: Pile
  why: string | null
  /** The level that was reached. Only improvements have one. */
  level?: number
  look?: string
}

const BUILD = [
  { what: 'road', symbol: 'road' },
  { what: 'ship', symbol: 'ship' },
  { what: 'settlement', symbol: 'settlement' },
  { what: 'city', symbol: 'city' },
  { what: 'city_wall', symbol: 'rampart' },
] as const

function entriesOf(view: View): Entry[][] {
  const levels = view.players[view.me.seat]?.levels
  return [
    [
      ...BUILD.map(({ what, symbol }) => ({
        id: `build_${what}`,
        symbol,
        text: `names:piece.${what}`,
        help: `help.${what}`,
        price: PRICES[what],
        why: whyNotBuild(view, what),
      })),
      {
        id: 'recruit_knight',
        symbol: 'recruit',
        text: 'names:piece.knight',
        help: 'help.knight',
        price: PRICES.recruit,
        why: whyNotWarden(view, 'recruit'),
      },
    ],
    TRACKS.map((track) => {
      const level = levels?.[track] ?? 0
      const next = Math.min(level + 1, LEVELS.length)
      return {
        id: `improve_${track}`,
        symbol: track,
        text: `names:level.${track}.${next}`,
        help: `improve.ability_${track}`,
        price: level < LEVELS.length ? { [TRACK_CARD[track]]: next } : undefined,
        why: whyNotImprove(view, track),
        level,
        look: track,
      }
    }),
  ]
}

/** `now`: what is possible. `busy`: something else has to be answered first. */
export function Commands({ view, now, busy }: { view: View; now: Now[]; busy: boolean }) {
  const { t } = useTranslation()
  const { drawer, sending } = useGame()
  const { seat } = view.me
  const waiting = useOffers(view).filter((offer) => offer.seat !== seat && !offer.accepted.includes(seat)).length
  useKeys()
  const groups = entriesOf(view)
  const all = groups.flat()
  return (
    <div className="bar panel" role="toolbar" aria-label={t('game.actions')}>
      {groups.map((group, i) => (
        <div key={i} className="group">
          {group.map((entry) => {
            const possible = now.find(({ id }) => id === entry.id)
            const key = all.indexOf(entry) + 1
            return (
              <button
                key={entry.id}
                className={`slot ${entry.look ?? ''}${possible ? ' on' : ''}`}
                data-now={possible?.command}
                data-key={key}
                aria-disabled={!possible}
                disabled={sending !== null}
                onClick={possible?.run}
              >
                <span className="face">
                  <Glyph name={entry.symbol} size={46} />
                  <kbd>{key}</kbd>
                  {possible?.tag && <em>{t(`now.${possible.tag}`)}</em>}
                  {entry.level !== undefined && <Level level={entry.level} />}
                </span>
                <b>{t(entry.text)}</b>
                <span className="cost">{entry.price && <Coins price={entry.price} />}</span>
                <Tip entry={entry} view={view} />
              </button>
            )
          })}
        </div>
      ))}
      <div className="group">
        <button
          className={`slot${busy ? '' : ' on'}`}
          data-tab="trade"
          data-key="t"
          aria-expanded={drawer?.tab === 'trade'}
          disabled={busy}
          onClick={() => openDrawer(drawer?.tab === 'trade' ? null : { tab: 'trade' })}
        >
          <span className="face">
            <Glyph name="exchange" size={42} />
            <kbd>{t('now.trade_key')}</kbd>
            {waiting > 0 && <sup>{waiting}</sup>}
          </span>
          <b>{t('tab.trade')}</b>
          <span className="cost">
            <small>{t('now.trade_with')}</small>
          </span>
          <span className="tip panel" role="tooltip">
            <strong>{t('tab.trade')}</strong>
            <span>{t('help.trade')}</span>
          </span>
        </button>
      </div>
    </div>
  )
}

/** The price as seals: one for each card. */
const Coins = ({ price }: { price: Pile }) => {
  const count = CARDS.reduce((sum, card) => sum + (price[card] ?? 0), 0)
  // More than five do not fit side by side.
  return <CardList cards={price} size={count > 4 ? 15 : 18} each={count <= 5} />
}

const Level = ({ level }: { level: number }) => (
  <span className="level">
    {LEVELS.map((step) => (
      <i key={step} className={step <= level ? 'done' : ''} />
    ))}
  </span>
)

function Tip({ entry, view }: { entry: Entry; view: View }) {
  const { t } = useTranslation()
  const { text, help, price, why } = entry
  return (
    <span className="tip panel" role="tooltip">
      <strong>{t(text)}</strong>
      <span>{t(help)}</span>
      {price && <Price cost={price} hand={view.me.hand} have />}
      {why && <small className="why">{t(why)}</small>}
    </span>
  )
}

/** The numbers 1 to 9 and T press the buttons of the bar. */
function useKeys() {
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.repeat) return
      if ((event.target as Element).closest('input, select, textarea, [role="dialog"]')) return
      if (document.querySelector('.veil')) return // a window lies over the bar
      const button = (key: string) =>
        document.querySelector<HTMLButtonElement>(`.slot[data-key="${CSS.escape(key.toLowerCase())}"]`)
      // With Ukrainian letters, the key T writes another one. Then its place on the keyboard counts.
      const pressed = button(event.key) ?? button(event.code.replace(/^(Key|Digit)/, ''))
      pressed?.click()
    }
    window.addEventListener('keydown', press)
    return () => window.removeEventListener('keydown', press)
  }, [])
}
