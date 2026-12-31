import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Glyph, GlyphAt } from '../art/icons'
import { pace } from '../settings'
import { closeMoment, openDrawer, useGame } from '../store/game'
import { HelpMark } from './Help'
import type { AttackMoment } from './moment'
import { nameOf, seatPaint } from './parts'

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
      <section
        className={`attack panel${shown ? ' shown' : ''}`}
        role="dialog"
        aria-modal
        aria-label={t('attack.title')}
      >
        <h2>
          {t('attack.title')} <HelpMark topic="raiders" />
        </h2>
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
                <i className="dot-seat" style={seatPaint(seat)} />
                <b className="truncate" title={nameOf(players, seat)}>
                  {nameOf(players, seat)}
                </b>
                <span className="bar">
                  <i style={{ ...seatPaint(seat), '--w': `${(100 * count) / most}%` } as React.CSSProperties} />
                </span>
                <Glyph name="shield" size={18} />
                <b>{count}</b>
                <small>
                  {shown && rewarded === seat && <Glyph name="laurel" size={20} />}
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
    <section className="beside panel" data-moment="attack_waits" role="status">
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

/** The fleet sails in from the left towards the coast on the right, in the evening light. */
function Scene({ burning }: { burning: boolean }) {
  return (
    <svg className="scene" viewBox="0 0 600 170" aria-hidden>
      <defs>
        <linearGradient id="dusk" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1c2c3f" />
          <stop offset=".6" stopColor="#8c5648" />
          <stop offset="1" stopColor="#e0a35c" />
        </linearGradient>
        <linearGradient id="deep" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#6b5a58" />
          <stop offset=".35" stopColor="#1f4553" />
          <stop offset="1" stopColor="#10272f" />
        </linearGradient>
      </defs>
      <path d="M0 0H600V104H0Z" fill="url(#dusk)" />
      <circle cx="232" cy="100" r="26" fill="#f6cf86" opacity=".9" />
      <path d="M0 104H600V170H0Z" fill="url(#deep)" />
      <path d="M180 112H284M196 120H268M210 129H256" stroke="#f6cf86" strokeWidth="2" opacity=".5" />
      <path d="M372 170Q396 122 446 104Q520 78 600 74V170Z" fill="#14201f" />
      <g className="fleet">
        <g fill="#241d24">
          <GlyphAt name="raiders" x={330} y={86} size={54} />
          <GlyphAt name="raiders" x={86} y={90} size={62} />
        </g>
        <g fill="#120e13">
          <GlyphAt name="raiders" x={196} y={108} size={98} />
        </g>
      </g>
      <g fill="#0a1212">
        <GlyphAt name="settlement" x={474} y={82} size={50} />
        <GlyphAt name="city" x={546} y={56} size={74} />
      </g>
      {burning && (
        <g className="fire" fill="#f08a34">
          <GlyphAt name="flame" x={474} y={48} size={46} />
          <GlyphAt name="flame" x={530} y={18} size={52} />
          <GlyphAt name="flame" x={568} y={30} size={40} />
        </g>
      )}
    </svg>
  )
}
