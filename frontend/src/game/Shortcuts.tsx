// The four small buttons at the bottom left. Three show how far I am with each improvement, the fourth opens the window
// with everything that I can build, recruit and improve. Each lights up when something is possible.
import { useTranslation } from 'react-i18next'
import type { View } from '../api/types'
import { Glyph } from '../art/icons'
import { openDrawer, useGame } from '../store/game'
import { LEVELS, whyNotImprove } from './Build'
import { HintButton } from './Hint'
import { keyOf } from './keys'
import type { Now } from './now'
import { Price, TRACK_CARD, TRACKS, type Pile } from './parts'
import type { Track } from './mode'

/** What is bought or started in the window. Progress cards have their own place. */
const IN_THE_WINDOW = /^(build|recruit|activate|promote|improve|move)_/

export function Shortcuts({ view, now }: { view: View; now: Now[] }) {
  const { t } = useTranslation()
  const tab = useGame((state) => state.drawer?.tab)
  const open = tab !== undefined && tab !== 'trade' && tab !== 'cards'
  const possible = now.filter(({ id }) => IN_THE_WINDOW.test(id))
  return (
    <nav className="shortcuts" aria-label={t('now.window')}>
      {TRACKS.map((track) => (
        <TrackButton key={track} view={view} track={track} entry={now.find(({ id }) => id === `improve_${track}`)} />
      ))}
      <HintButton
        className={`shortcut panel${possible.length ? ' on' : ''}`}
        name={t('now.window')}
        about={
          possible.length ? (
            <>
              {t('now.possible', { count: possible.length })}
              <b>{possible.map(({ text }) => t(text)).join(', ')}</b>
            </>
          ) : (
            t('now.nothing')
          )
        }
        data-everything
        data-possible={possible.length}
        aria-expanded={open}
        onClick={() => openDrawer(open ? null : { tab: 'build' })}
      >
        <Glyph name="overview" size={32} />
        {possible.length > 0 && <em>{possible.length}</em>}
      </HintButton>
    </nav>
  )
}

/** One improvement: its symbol, the level that I have reached, and a mark if the next one can be bought now. */
function TrackButton({ view, track, entry }: { view: View; track: Track; entry?: Now }) {
  const { t } = useTranslation()
  const open = useGame((state) => state.drawer?.tab === 'improve')
  const level = view.players[view.me.seat]?.levels[track] ?? 0
  const next = level < LEVELS.length ? level + 1 : null
  const why = whyNotImprove(view, track)
  const price: Pile | null = next ? { [TRACK_CARD[track]]: next } : null
  return (
    <HintButton
      className={`shortcut track-shortcut panel ${track}${entry ? ' on' : ''}`}
      name={t(`names:track.${track}`)}
      about={
        <>
          <b>{t('improve.reached', { level, all: LEVELS.length })}</b>
          {next && <span>{t('improve.next', { name: t(`names:level.${track}.${next}`) })}</span>}
          {price && <Price cost={price} hand={view.me.hand} have />}
          <em className={why ? 'why' : 'good'}>{why ? t(why) : t('now.can_improve')}</em>
          <small>{t('now.key', { key: keyOf(`improve_${track}`) })}</small>
        </>
      }
      data-tab="improve"
      data-level={level}
      aria-expanded={open}
      onClick={() => openDrawer(open ? null : { tab: 'improve' })}
    >
      <Glyph name={track} size={28} />
      <b>{level}</b>
      {entry && <em>{entry.tag ? t(`now.${entry.tag}`) : '▲'}</em>}
    </HintButton>
  )
}
