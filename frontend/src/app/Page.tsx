import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { ApiError } from '../api/client'

/** The frame of all pages outside of a game. `ready` means that everything on the page is there. */
export function Page({ ready, title, children }: { ready: boolean; title?: string; children: ReactNode }) {
  const { t } = useTranslation()
  return (
    <div data-ready={ready} className="mx-auto flex min-h-full max-w-6xl flex-col gap-5 p-5">
      <header className="flex flex-wrap items-baseline gap-x-4 text-paper">
        <Link to="/" className="text-4xl font-bold">
          {t('app.name')}
        </Link>
        {title ? <h1 className="text-xl font-semibold">{title}</h1> : <p>{t('app.tagline')}</p>}
      </header>
      <main className="flex flex-col gap-5">{children}</main>
    </div>
  )
}

export function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-3 rounded-2xl bg-paper p-5 shadow-lg">
      <h2 className="text-lg font-bold">{title}</h2>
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
