import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { getFeatures } from '../api/client'

export function StartPage() {
  const { t } = useTranslation()
  const { isPending, isError } = useQuery({
    queryKey: ['features'],
    queryFn: getFeatures,
    retry: false,
  })

  const serverMessage = isPending ? t('server.connecting') : isError ? t('server.failed') : t('server.connected')
  const serverColor = isPending ? '' : isError ? 'text-bad' : 'text-good'

  return (
    <main data-ready={!isPending} className="flex min-h-dvh items-center justify-center p-6">
      <div className="flex flex-col items-center gap-4 rounded-2xl bg-paper p-8 text-center shadow-lg">
        <h1 className="text-4xl font-bold">{t('app.name')}</h1>
        <p className="text-muted">{t('app.tagline')}</p>
        <p role="status" className={serverColor}>
          {serverMessage}
        </p>
      </div>
    </main>
  )
}
