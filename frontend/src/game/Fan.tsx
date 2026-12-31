// My progress cards at the bottom left. They lie over each other like cards in a hand: pointing at one, or reaching it
// with the keyboard, brings it to the front with its text above. A tap opens the window with all of them.
import { Fragment, useId, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import type { View } from '../api/types'
import { Art, type ArtName } from '../art/Art'
import { Glyph } from '../art/icons'
import { openDrawer, useGame } from '../store/game'
import { deckOf } from './CardsView'

export function Fan({ view, busy }: { view: View; busy: boolean }) {
  const { t } = useTranslation()
  const id = useId()
  const open = useGame((state) => state.drawer?.tab === 'cards')
  const { progress } = view.me
  const press = () => openDrawer(open ? null : { tab: 'cards' })
  const playable = new Set(view.legal.playable_cards.map((card) => card.card_id))
  if (!progress.length)
    return (
      <div className="fan">
        <button className="mini none" data-tab="cards" aria-expanded={open} disabled={busy} onClick={press}>
          <Glyph name="progress" size={40} />
          <b>{t('now.progress')}</b>
        </button>
      </div>
    )
  return (
    <div className="fan held" style={{ '--cards': progress.length } as CSSProperties}>
      {progress.map(({ card_id: card, card_type: type }, place) => (
        <Fragment key={card}>
          {/* The button is only the part of the card that shows. It never moves, so the hand cannot flicker. */}
          <button
            className={`held-card ${deckOf(type)}${playable.has(card) ? ' on' : ''}`}
            style={{ '--place': place } as CSSProperties}
            data-tab="cards"
            data-held={type}
            aria-expanded={open}
            aria-describedby={id + card}
            disabled={busy}
            onClick={press}
          >
            <span className="face">
              <Art name={type as ArtName} />
              <b>{t(`names:card.${type}`)}</b>
            </span>
          </button>
          <p className="held-text panel" id={id + card}>
            {t(`cards:${type}`)}
          </p>
        </Fragment>
      ))}
    </div>
  )
}
