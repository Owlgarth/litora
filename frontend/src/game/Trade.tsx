import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Offer, View } from '../api/types'
import { CardIcon, type Card } from '../art/icons'
import { openDrawer, send, useGame } from '../store/game'
import { CardList, CardPicker, CARDS, nameOf, RESOURCES, seatColor, total, useCardName, type Pile } from './parts'

const GOOD_RATE = 3 // everybody has 4:1

/** The offers that I made, and those that I can still answer. */
export const offersOf = ({ offers, me }: View) =>
  offers.filter((offer) => offer.seat === me.seat || (offer.to.includes(me.seat) && !offer.declined.includes(me.seat)))
/** How many offers wait for my answer. */
export const waitingOffers = (view: View) =>
  offersOf(view).filter((offer) => offer.seat !== view.me.seat && !offer.accepted.includes(view.me.seat)).length

const without = (pile: Pile, other: Pile): Pile =>
  Object.fromEntries(Object.entries(pile).filter(([card]) => !other[card as Card]))

/** One table for offers to other players and for the bank. */
export function TradeTable({ view, repliesTo }: { view: View; repliesTo?: string }) {
  const { t } = useTranslation()
  const { legal, me, meta } = view
  const original = view.offers.find((offer) => offer.id === repliesTo)
  const [give, setGive] = useState<Pile>(original?.receive ?? {})
  const [get, setGet] = useState<Pile>(original?.give ?? {})
  const mine = meta.active === me.seat
  const rates = legal.bank_rates
  const offers = offersOf(view)
  const closed = !legal.trade
  const clear = () => {
    setGive({})
    setGet({})
  }
  return (
    <div className={`trade-view${closed ? ' closed' : ''}`}>
      {closed && (
        <p className="notice-bar" role="status">
          {t('trade.closed')}
        </p>
      )}
      <div className="composer" inert={closed}>
        <h3>{t('trade.give')}</h3>
        <div data-side="give">
          <CardPicker
            cards={CARDS.map((card) => ({ card, max: me.hand[card] ?? 0, note: <Rate rate={rates?.[card]} /> }))}
            value={give}
            onChange={(cards) => {
              setGive(cards)
              setGet(without(get, cards)) // a card type cannot be on both sides
            }}
          />
        </div>
        <h3>{t('trade.get')}</h3>
        <div data-side="get">
          <CardPicker
            cards={CARDS.map((card) => ({ card, max: Infinity }))}
            value={get}
            onChange={(cards) => {
              setGet(cards)
              setGive(without(give, cards))
            }}
          />
        </div>
        <div className="send">
          <ToPlayers view={view} give={give} get={get} original={original} onSent={clear} />
          {mine && <ToBank view={view} give={give} get={get} onSent={clear} />}
        </div>
      </div>
      <div className="offers" inert={closed}>
        <h3>{t('trade.open_offers')}</h3>
        {offers.length ? (
          offers.map((offer) => <OfferCard key={offer.id} offer={offer} view={view} />)
        ) : (
          <p>{t('trade.no_offers')}</p>
        )}
      </div>
    </div>
  )
}

function Rate({ rate }: { rate?: number }) {
  const { t } = useTranslation()
  if (!rate) return null
  return <small className={`rate${rate <= GOOD_RATE ? ' good' : ''}`}>{t('trade.rate', { rate })}</small>
}

type Sides = { view: View; give: Pile; get: Pile; onSent: () => void }

function ToPlayers({ view, give, get, original, onSent }: Sides & { original?: Offer }) {
  const { t } = useTranslation()
  const { players, sending } = useGame()
  const { legal, me, meta } = view
  const mine = meta.active === me.seat
  const others = view.players.map(({ seat }) => seat).filter((seat) => seat !== me.seat)
  const [left, setLeft] = useState<number[]>([]) // whom I left out
  // In the turn of somebody else, only this player can be asked.
  const seats = mine ? others : [meta.active]
  const to = mine ? seats.filter((seat) => !left.includes(seat)) : seats

  let why = ''
  if (!legal.trade) why = t('trade.not_now')
  else if (legal.trade.max_open_offers_reached) why = t('trade.too_many')
  else if (!total(give) || !total(get)) why = t('trade.choose_both')
  else if (!to.length) why = t('trade.choose_who')
  const propose = () => {
    send({ kind: 'propose_trade', give, receive: get, to, ...(original && !mine ? { replies_to: original.id } : {}) })
    onSent()
  }
  return (
    <div>
      <div className="to" role="group" aria-label={t('trade.goes_to')}>
        {seats.map((seat) => (
          <button
            key={seat}
            aria-pressed={to.includes(seat)}
            onClick={() => mine && setLeft(left.includes(seat) ? left.filter((one) => one !== seat) : [...left, seat])}
          >
            <i className="dot-seat" style={{ background: seatColor(seat) }} />
            {nameOf(players, seat)}
          </button>
        ))}
      </div>
      <button className="main" data-action="propose_trade" disabled={why !== '' || sending !== null} onClick={propose}>
        {t(original ? 'trade.send_change' : 'trade.send')}
      </button>
      <small>{why}</small>
    </div>
  )
}

function ToBank({ view, give, get, onSent }: Sides) {
  const { t } = useTranslation()
  const cardName = useCardName()
  const sending = useGame((state) => state.sending)
  const rates = view.legal.bank_rates
  const given = CARDS.filter((card) => give[card])
  const uneven = given.find((card) => (give[card] ?? 0) % (rates?.[card] ?? 1))
  const groups = given.reduce((sum, card) => sum + (give[card] ?? 0) / (rates?.[card] ?? 1), 0)
  const missing = CARDS.find((card) => (get[card] ?? 0) > (view.bank.cards[card] ?? 0))

  let why = ''
  if (!rates) why = t('trade.not_now')
  else if (!given.length) why = t('trade.choose_give')
  else if (uneven) why = t('trade.uneven', { card: cardName(uneven), rate: rates[uneven] })
  else if (total(get) !== groups) why = t('trade.bank_gives', { count: groups })
  else if (missing) why = t('note.shortage', { card: cardName(missing) })
  return (
    <div>
      <p className="bank-name">{t('trade.bank')}</p>
      <button
        className="main"
        data-action="bank_trade"
        disabled={why !== '' || sending !== null}
        onClick={() => {
          send({ kind: 'bank_trade', give, receive: get })
          onSent()
        }}
      >
        {t('trade.with_bank')}
      </button>
      <small>{why || t('trade.at_once')}</small>
    </div>
  )
}

/** My open offers above the bottom bar. */
export function OfferTray({ view }: { view: View }) {
  const offers = offersOf(view)
  const targets = view.legal.exchange_targets ?? []
  if (!offers.length && !targets.length) return null
  return (
    <div className="offer-tray">
      {targets.length > 0 && <Exchange view={view} targets={targets} />}
      {offers.map((offer) => (
        <OfferCard key={offer.id} offer={offer} view={view} />
      ))}
    </div>
  )
}

/** After a Barter Fleet: 1 resource for 1 commodity, once with each opponent. */
function Exchange({ view, targets }: { view: View; targets: number[] }) {
  const { t } = useTranslation()
  const cardName = useCardName()
  const { players, sending } = useGame()
  const { hand, seat } = view.me
  const mine = RESOURCES.filter((card) => hand[card])
  const [wanted, setWanted] = useState<Card | null>(null)
  const resource = wanted && hand[wanted] ? wanted : mine[0]
  if (!resource) return null
  return (
    <article className="offer panel" data-exchange style={{ borderColor: seatColor(seat) }}>
      <h3>{t('names:card.commodity_exchange')}</h3>
      <div className="row" role="group" aria-label={t('trade.give')}>
        {mine.map((card) => (
          <button
            key={card}
            aria-label={cardName(card)}
            title={cardName(card)}
            aria-pressed={resource === card}
            onClick={() => setWanted(card)}
          >
            <CardIcon card={card} />
          </button>
        ))}
      </div>
      <ul>
        {targets.map((target) => (
          <li key={target}>
            <button
              className="main"
              data-action="commodity_exchange_offer"
              disabled={sending !== null}
              onClick={() => send({ kind: 'commodity_exchange_offer', target, resource })}
            >
              {t('trade.offer_to', { name: nameOf(players, target) })}
            </button>
          </li>
        ))}
      </ul>
    </article>
  )
}

function OfferCard({ offer, view }: { offer: Offer; view: View }) {
  const { t } = useTranslation()
  const { players, sending } = useGame()
  const { me, legal } = view
  const mine = offer.seat === me.seat
  const busy = sending !== null || !legal.trade
  const name = nameOf(players, offer.seat)
  // An offer names what its maker gives. Everything here is seen from my side.
  const [iGive, iGet] = mine ? [offer.give, offer.receive] : [offer.receive, offer.give]
  let title = t('trade.offers', { name })
  if (mine) title = t('trade.your_offer')
  else if (offer.replies_to) title = t('trade.wants_change', { name })
  return (
    <article
      className={`offer panel${mine ? '' : ' incoming'}`}
      data-offer={offer.id}
      style={{ borderColor: seatColor(offer.seat) }}
    >
      <h3>
        {title}
        {mine && (
          <button
            className="round"
            data-action="cancel_trade"
            aria-label={t('trade.take_back')}
            title={t('trade.take_back')}
            disabled={busy}
            onClick={() => send({ kind: 'cancel_trade', offer_id: offer.id })}
          >
            ✕
          </button>
        )}
      </h3>
      <div className="deal">
        <span>
          <small>{t('trade.give')}</small>
          <span className="deal-cards">
            <CardList cards={iGive} size={22} />
          </span>
        </span>
        <em>⇄</em>
        <span>
          <small>{t('trade.get')}</small>
          <span className="deal-cards">
            <CardList cards={iGet} size={22} />
          </span>
        </span>
      </div>
      {mine ? (
        <Answers offer={offer} view={view} busy={busy} />
      ) : (
        <MyAnswer offer={offer} view={view} busy={busy} name={name} iGive={iGive} />
      )}
    </article>
  )
}

/** Who said yes or no to my offer. In my turn, I choose one of those who said yes. */
function Answers({ offer, view, busy }: { offer: Offer; view: View; busy: boolean }) {
  const { t } = useTranslation()
  const players = useGame((state) => state.players)
  return (
    <ul>
      {offer.to.map((seat) => {
        const name = nameOf(players, seat)
        if (offer.accepted.includes(seat) && view.meta.active === view.me.seat) {
          return (
            <li key={seat}>
              <button
                className="main"
                data-action="confirm_trade"
                disabled={busy}
                onClick={() => send({ kind: 'confirm_trade', offer_id: offer.id, with_seat: seat })}
              >
                {t('trade.with', { name })}
              </button>
            </li>
          )
        }
        const said = offer.accepted.includes(seat) ? 'says_yes' : offer.declined.includes(seat) ? 'says_no' : 'thinks'
        return (
          <li key={seat} className={said === 'says_no' ? 'no' : ''}>
            <i className="dot-seat" style={{ background: seatColor(seat) }} />
            {name}
            <small>{t(`trade.${said}`)}</small>
          </li>
        )
      })}
    </ul>
  )
}

type MyAnswerProps = { offer: Offer; view: View; busy: boolean; name: string; iGive: Pile }

function MyAnswer({ offer, view, busy, name, iGive }: MyAnswerProps) {
  const { t } = useTranslation()
  const { me, meta } = view
  const respond = (response: 'accept' | 'decline') => send({ kind: 'respond_trade', offer_id: offer.id, response })
  if (offer.accepted.includes(me.seat)) {
    return (
      <div className="row">
        <p>{t('trade.you_said_yes', { name })}</p>
        <button data-action="respond_trade" disabled={busy} onClick={() => respond('decline')}>
          {t('trade.take_back')}
        </button>
      </div>
    )
  }
  const lack: Pile = Object.fromEntries(
    CARDS.map((card) => [card, Math.max(0, (iGive[card] ?? 0) - (me.hand[card] ?? 0))]),
  )
  const mine = meta.active === me.seat
  return (
    <>
      {total(lack) > 0 && (
        <div className="deal-cards why">
          <small>{t('trade.you_lack')}</small>
          <CardList cards={lack} />
        </div>
      )}
      <div className="row">
        {/* In my turn, my yes is enough: the other side has already agreed. */}
        <button
          className="main"
          data-action="respond_trade"
          disabled={busy || total(lack) > 0}
          onClick={() => respond('accept')}
        >
          {mine ? t('trade.with', { name }) : t('trade.accept')}
        </button>
        <button data-action="respond_trade" disabled={busy} onClick={() => respond('decline')}>
          {t('trade.no')}
        </button>
        {!mine && (
          <button disabled={busy} onClick={() => openDrawer({ tab: 'trade', repliesTo: offer.id })}>
            {t('trade.change')}
          </button>
        )}
      </div>
    </>
  )
}
