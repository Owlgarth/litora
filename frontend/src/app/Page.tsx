import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { ApiError } from '../api/client'
import { AUTHORS } from '../art/glyphs'
import { LanguageChoice } from './LanguageChoice'
import { Notifications } from './Notifications'

/** The frame of all pages outside of a game. `ready` means that everything on the page is there. */
export function Page({ ready, title, children }: { ready: boolean; title?: string; children: ReactNode }) {
  const { t } = useTranslation()
  return (
    <div data-ready={ready} className="mx-auto flex min-h-full max-w-6xl flex-col gap-5 p-5">
      <header className="relative flex flex-wrap items-baseline gap-x-4 text-gold">
        <Link to="/" className="font-title text-5xl font-bold">
          {t('app.name')}
        </Link>
        {title ? <h1 className="font-title text-2xl font-bold">{title}</h1> : <p>{t('app.tagline')}</p>}
        <div className="ml-auto flex items-stretch gap-4 self-center text-ink">
          <Notifications />
          <LanguageChoice />
        </div>
      </header>
      <main className="flex flex-col gap-5">{children}</main>
      <footer className="mt-auto text-center">
        <small>{t('start.credits', { names: AUTHORS.join(', ') })}</small>
      </footer>
    </div>
  )
}

export function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-3 panel rounded-lg p-5">
      <h2 className="font-title text-2xl font-bold text-gold">{title}</h2>
      {children}
    </section>
  )
}

/** Why something did not work, or nothing. */
export function Problem({ error }: { error: unknown }) {
  const { t } = useTranslation()
  if (!error) return null
  const code = error instanceof ApiError ? error.code : 'INTERNAL'
  return (
    <p role="alert" data-problem={code} className="font-semibold text-bad">
      {t(`errors:${code}`)}
    </p>
  )
}
