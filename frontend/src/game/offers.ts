import { useEffect, useRef } from 'react'
import type { Offer, View } from '../api/types'
import { sendQuietly, useGame } from '../store/game'

const READ = 2500 // milliseconds, to see that everybody has said no

/** An offer of somebody else that I have not answered. A suggested change of my own offer is an answer to me. */
const isNew = (offer: Offer, { me }: View) =>
  offer.seat !== me.seat &&
  !offer.replies_to &&
  offer.to.includes(me.seat) &&
  !offer.accepted.includes(me.seat) &&
  !offer.declined.includes(me.seat)

export const isRefused = (offer: Offer) => offer.to.every((seat) => offer.declined.includes(seat))

/** The offers that I made, and those that I can still answer. The newest one comes first. */
export function useOffers(view: View): Offer[] {
  const refusing = useGame((state) => state.refusing)
  const { offers, me } = view
  return offers
    .filter((offer) => offer.seat === me.seat || (offer.to.includes(me.seat) && !offer.declined.includes(me.seat)))
    .filter((offer) => !refusing || !isNew(offer, view))
    .reverse()
}

/** What nobody has to tap: say no as long as the person wants no offers, and take back what everybody has refused. */
export function useTidyOffers(view: View) {
  const refusing = useGame((state) => state.refusing)
  const answered = useRef(new Set<string>())
  const { offers, me, legal } = view
  const open = Boolean(legal.trade)

  useEffect(() => {
    if (!refusing || !open) return
    for (const offer of offers)
      if (isNew(offer, view) && !answered.current.has(offer.id))
        if (sendQuietly({ kind: 'respond_trade', offer_id: offer.id, response: 'decline' }))
          answered.current.add(offer.id)
  }, [refusing, open, offers, view])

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
