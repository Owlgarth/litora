import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Laurel, Shield } from '../art/icons'
import { pace } from '../settings'
import { closeMoment, openDrawer, useGame } from '../store/game'
import type { AttackMoment } from './moment'
import { nameOf, seatColor } from './parts'

const SUSPENSE = 2300 // ms until the result is shown

/** The attack of the Raiders. It stays until the person goes on. */
export function AttackBox({ moment }: { moment: AttackMoment }) {
  const { t } = useTranslation()
  const players = useGame((state) => state.players)
  const [shown, setShown] = useState(() => pace(SUSPENSE) === 0)
  useEffect(() => {
    if (shown) return
    const next = window.setTimeout(() => setShown(true), pace(SUSPENSE))
    return () => window.clearTimeout(next)
  }, [shown])
  const { strength, contributions, won, losing, rewarded, drawing } = moment
  const defence = contributions.reduce((sum, count) => sum + count, 0)
  const most = Math.max(1, ...contributions)
  const lineOf = (seat: number) => {
    if (losing.includes(seat)) return { look: 'low', text: t('attack.loses') }
    if (rewarded === seat) return { look: 'high', text: t('names:piece.defender_token') }
    if (drawing.includes(seat)) return { look: 'high', text: t('attack.card') }
    return { look: '', text: '' }
  }
  return (
    <div className="veil still" data-moment="attack">
      <section className={`attack${shown ? ' shown' : ''}`} role="dialog" aria-modal aria-label={t('attack.title')}>
        <h2>{t('attack.title')}</h2>
        <button className="picture" aria-label={t('attack.skip')} onClick={() => setShown(true)}>
          <Scene burning={!won} />
        </button>
        <div className="versus">
          <p>
            <b className={shown && !won ? 'wins' : ''}>{strength}</b>
            <small>{t('attack.raiders')}</small>
          </p>
          <em>{t('attack.against')}</em>
          <p>
            <b className={shown && won ? 'wins' : ''}>{defence}</b>
            <small>{t('attack.defence')}</small>
          </p>
        </div>
        <ul>
          {contributions.map((count, seat) => {
            const { look, text } = lineOf(seat)
            return (
              <li key={seat} className={look} data-line={seat}>
                <i className="dot-seat" style={{ background: seatColor(seat) }} />
                <b className="truncate" title={nameOf(players, seat)}>
                  {nameOf(players, seat)}
                </b>
                <span className="bar">
                  <i
                    style={{ '--w': `${(100 * count) / most}%`, background: seatColor(seat) } as React.CSSProperties}
                  />
                </span>
                <Shield />
                <b>{count}</b>
                <small>
                  {shown && rewarded === seat && <Laurel />}
                  {shown && text}
                </small>
              </li>
            )
          })}
        </ul>
        <div className="verdict" role="status">
          {shown && <Verdict moment={moment} />}
        </div>
      </section>
    </div>
  )
}

/** While a tab is open, the attack waits. Only this line says so, above the tab. */
export function AttackWaits() {
  const { t } = useTranslation()
  return (
    <section className="beside" data-moment="attack_waits" role="status">
      <b>{t('dice.raiders_attack')}</b>
      <button className="main" onClick={() => openDrawer(null)}>
        {t('attack.skip')}
      </button>
    </section>
  )
}

function Verdict({ moment }: { moment: AttackMoment }) {
  const { t } = useTranslation()
  const players = useGame((state) => state.players)
  const { won, losing, rewarded, drawing } = moment
  const names = (seats: number[]) => ({ names: seats.map((seat) => nameOf(players, seat)).join(', ') })
  let result = t('attack.nobody')
  if (!won) result = losing.length ? t('attack.lost_cities', names(losing)) : t('attack.no_city')
  else if (rewarded !== null) result = t('attack.laurel', names([rewarded]))
  else if (drawing.length) result = t('attack.draws', names(drawing))
  return (
    <>
      <p>
        <b>{t(won ? 'attack.won' : 'attack.lost')}</b> {result}
      </p>
      <p>
        {t('attack.rest')} {moment.first && t('attack.first')}
      </p>
      <button className="main" data-action="close_moment" onClick={() => closeMoment(moment.id)}>
        {t('game.go_on')}
      </button>
    </>
  )
}

const Ship = ({ x, y, size }: { x: number; y: number; size: number }) => (
  <g transform={`translate(${x} ${y}) scale(${size})`}>
    <path d="M-34 8H34L24 24H-24Z" fill="#5a3a26" />
    <path d="M0 8V-42" />
    <path d="M3-38Q30-22 30 3H3Z" fill="#2b2430" />
    <path d="M-3-32Q-24-16-25 3H-3Z" fill="#4a3a52" />
    <path d="M0-42-14-37 0-32Z" fill="#c8392b" />
  </g>
)
const House = ({ x, y }: { x: number; y: number }) => (
  <g transform={`translate(${x} ${y})`}>
    <path d="M-15 0V-18H15V0Z" fill="#f3dfb3" />
    <path d="M-20-17 0-34 20-17Z" fill="#b9512f" />
    <path d="M-5 0V-11H5V0Z" fill="#6b4a2f" />
  </g>
)
const Flame = ({ x, y }: { x: number; y: number }) => (
  <g transform={`translate(${x} ${y})`} stroke="none">
    <path d="M-13 0C-20-16-6-20-6-36 4-28 2-20 8-26 18-12 14-4 11 0Z" fill="#e2571e" />
    <path d="M-6 0C-9-9-1-11 0-20 7-12 7-4 5 0Z" fill="#ffd23f" />
  </g>
)

/** The fleet sails in from the left towards the coast on the right. */
function Scene({ burning }: { burning: boolean }) {
  return (
    <svg className="scene" viewBox="0 0 600 170" aria-hidden stroke="#38271a" strokeWidth="2" strokeLinejoin="round">
      <path d="M0 0H600V170H0Z" fill="#b9d3d3" stroke="none" />
      <circle cx="96" cy="38" r="20" fill="#f1c558" stroke="none" />
      <path d="M0 96H600V170H0Z" fill="#2a6673" stroke="none" />
      <path d="M0 118q25-9 50 0t50 0 50 0 50 0 50 0 50 0 50 0 50 0 50 0V170H0Z" fill="#3f8c94" stroke="none" />
      <path d="M392 170Q410 116 462 100L600 82V170Z" fill="#e6cf98" />
      <path d="M446 170Q462 122 510 110L600 98V170Z" fill="#7fae57" />
      <g className="fleet" fill="none">
        <Ship x={110} y={104} size={0.8} />
        <Ship x={205} y={126} size={1.05} />
        <Ship x={310} y={106} size={0.85} />
      </g>
      <House x={500} y={132} />
      <House x={552} y={122} />
      <House x={538} y={154} />
      {burning && (
        <g className="fire">
          <Flame x={500} y={106} />
          <Flame x={552} y={96} />
        </g>
      )}
    </svg>
  )
}
