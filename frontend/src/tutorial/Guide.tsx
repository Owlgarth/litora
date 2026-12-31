// The box that leads through the tutorial, and the golden frame around the thing that it talks about.
import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { api } from '../api/client'
import type { Lesson, View } from '../api/types'
import { nameOf } from '../game/parts'
import { Rich } from '../rules/Rich'
import { readOn, setLessons, useGame } from '../store/game'
import '../theme/guide.css'
import { lessonAt, placeNow } from './lessons'

const LOOK = 120 // ms between two looks at where the frame has to be
const SPACE = 6 // px between the frame and what it surrounds
const ARROW = 90 // px that the arrow needs above the frame

export const useLesson = () => {
  const lessons = useGame((state) => state.lessons)
  const read = useGame((state) => state.read)
  const seq = useGame((state) => state.view?.meta.seq ?? -1)
  return lessonAt(lessons, seq, read)
}

export function Guide({ view }: { view: View }) {
  const { t } = useTranslation()
  const { players, lessons, nudges, moments } = useGame()
  const { data } = useQuery({ queryKey: ['lessons'], queryFn: api.lessons, staleTime: Infinity })
  useEffect(() => {
    if (data) setLessons(data)
  }, [data])
  const lesson = useLesson()
  if (!lessons.length) return null

  const names = { bo: nameOf(players, 1), nils: nameOf(players, 2) }
  const step = lesson ? lessons.indexOf(lesson) + 1 : lessons.filter(({ seq }) => seq < view.meta.seq).length
  const text = lesson ? `tutorial:lesson.${lesson.name}` : 'tutorial:watch'
  // While something large lies over the map, nobody has to tap anything else.
  const covered = moments.some(({ kind }) => kind === 'dice' || kind === 'attack')
  const over = view.meta.phase === 'GAME_OVER'
  return (
    <>
      <section
        className={`guide panel${over ? ' over' : ''}`}
        aria-label={t('tutorial:name')}
        data-lesson={lesson?.name ?? 'watch'}
      >
        <div className="done" aria-hidden>
          <i style={{ width: `${(100 * step) / lessons.length}%` }} />
        </div>
        <small>
          {t('tutorial:progress', { step, all: lessons.length })}
          <Link to="/">{t('tutorial:leave')}</Link>
        </small>
        <div role="status" key={text}>
          <h2>{t(`${text}.title`, names)}</h2>
          <p>
            <Rich text={t(`${text}.text`, names)} />
          </p>
          {lesson?.command && (
            <p className="task">
              <Rich text={t(`${text}.do`, names)} />
            </p>
          )}
        </div>
        {nudges > 0 && (
          <p className="nudge" role="alert" key={nudges}>
            {t('tutorial:nudge')}
          </p>
        )}
        {lesson && !lesson.command && !over && (
          <button className="main" data-action="lesson_next" onClick={() => readOn(lesson)}>
            {t('tutorial:next')}
          </button>
        )}
        {over && <AfterVictory />}
      </section>
      {lesson && !covered && <Frame key={lesson.name} lesson={lesson} />}
    </>
  )
}

function AfterVictory() {
  const { t } = useTranslation()
  return (
    <div className="after">
      <Link className="main" to="/">
        {t('tutorial:home')}
      </Link>
      <Link to="/rules">{t('rules:title')}</Link>
    </div>
  )
}

/**
 * It follows its place: the map can be moved, windows open and close, and after each tap the next place counts. Nothing
 * tells the page about all of that, so it looks again and again. The frame takes no taps.
 */
function Frame({ lesson }: { lesson: Lesson }) {
  const frame = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const lay = () => {
      const element = frame.current
      if (!element) return
      const place = useGame.getState().sending ? null : placeNow(lesson)
      element.hidden = !place
      if (!place) return
      const { left, top, width, height } = place.getBoundingClientRect()
      element.style.transform = `translate(${left - SPACE}px, ${top - SPACE}px)`
      element.style.width = `${width + 2 * SPACE}px`
      element.style.height = `${height + 2 * SPACE}px`
      // At the top of the screen there is no room, and in an offer the arrow would hide what it is about.
      element.classList.toggle('from-below', top < ARROW || place.closest('.offer') !== null)
    }
    lay()
    const clock = window.setInterval(lay, LOOK)
    return () => window.clearInterval(clock)
  }, [lesson])
  return (
    <div ref={frame} className="guide-frame" aria-hidden hidden>
      <svg viewBox="0 0 24 24">
        <path d="M12 21 3 11h5V2h8v9h5Z" />
      </svg>
    </div>
  )
}
