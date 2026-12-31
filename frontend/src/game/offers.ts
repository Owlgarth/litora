import { useEffect, useRef } from 'react'
import type { Offer, View } from '../api/types'
import { useSettings } from '../settings'
import { sendQuietly, useGame } from '../store/game'
import { CARDS } from './parts'

const READ = 2500 // milliseconds, to see that everybody has said no

/** An offer of somebody else that I have not answered. */
const isOpen = (offer: Offer, { me }: View) =>
  offer.seat !== me.seat &&
  offer.to.includes(me.seat) &&
  !offer.accepted.includes(me.seat) &&
  !offer.declined.includes(me.seat)

/** An offer names what its maker gives and gets. What the maker gets, I have to pay. */
const canPay = (offer: Offer, { me }: View) => CARDS.every((card) => (me.hand[card] ?? 0) >= (offer.receive[card] ?? 0))

/** Offers that the person does not want to see at all. A suggested change of my own offer is an answer to me, so
    "refuse all" leaves it. If I cannot pay for it, it is as useless as any other. */
function useUnwanted(view: View) {
  const refusing = useGame((state) => state.refusing)
  const unpayable = useSettings((state) => state.refuseUnpayable)
  return (offer: Offer) =>
    isOpen(offer, view) && ((refusing && !offer.replies_to) || (unpayable && !canPay(offer, view)))
}

export const isRefused = (offer: Offer) => offer.to.every((seat) => offer.declined.includes(seat))

/** The offers that I made, and those that I can still answer. The newest one comes first. */
export function useOffers(view: View): Offer[] {
  const unwanted = useUnwanted(view)
  const { offers, me } = view
  return offers
    .filter((offer) => offer.seat === me.seat || (offer.to.includes(me.seat) && !offer.declined.includes(me.seat)))
    .filter((offer) => !unwanted(offer))
    .reverse()
}

/** What nobody has to tap: say no to what the person does not want, and take back what everybody has refused. */
export function useTidyOffers(view: View) {
  const unwanted = useUnwanted(view)
  const answered = useRef(new Set<string>())
  const { offers, me, legal } = view
  const open = Boolean(legal.trade)
  const no = offers
    .filter(unwanted)
    .map((offer) => offer.id)
    .join(' ')

  useEffect(() => {
    if (!no || !open) return
    for (const id of no.split(' '))
      if (!answered.current.has(id))
        if (sendQuietly({ kind: 'respond_trade', offer_id: id, response: 'decline' })) answered.current.add(id)
  }, [no, open, view])

  const refused = offers
    .filter((offer) => offer.seat === me.seat && isRefused(offer))
    .map((offer) => offer.id)
    .join(' ')
  useEffect(() => {
    if (!refused || !open) return
    const clock = window.setTimeout(() => {
      for (const id of refused.split(' ')) sendQuietly({ kind: 'cancel_trade', offer_id: id })
    }, READ)
    return () => window.clearTimeout(clock)
  }, [refused, open])
}
