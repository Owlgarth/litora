import { useTranslation } from 'react-i18next'
import { LANGUAGES, type Language } from '../i18n/languages'
import { useSettings } from '../settings'

/** The language of this device. Everybody in a game can have another one. */
export function LanguageChoice() {
  const { t } = useTranslation()
  const { language, change } = useSettings()
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label={t('menu.language')}>
      {(Object.keys(LANGUAGES) as Language[]).map((name) => (
        <button
          key={name}
          type="button"
          lang={name}
          data-language={name}
          aria-pressed={language === name}
          onClick={() => change({ language: name })}
        >
          {LANGUAGES[name]}
        </button>
      ))}
    </div>
  )
}
