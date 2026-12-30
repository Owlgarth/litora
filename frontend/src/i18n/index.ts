import i18next from 'i18next'
import { initReactI18next } from 'react-i18next'
import { useSettings } from '../settings'

// Every file of every language: ./uk/names.json is the part "names" of "uk".
const files = import.meta.glob<Record<string, unknown>>('./*/*.json', { eager: true, import: 'default' })
const resources: Record<string, Record<string, Record<string, unknown>>> = {}
for (const [path, texts] of Object.entries(files)) {
  const [, language = '', part = ''] = /^\.\/(\w+)\/(\w+)\.json$/.exec(path) ?? []
  resources[language] = { ...resources[language], [part]: texts }
}

void i18next.use(initReactI18next).init({
  lng: useSettings.getState().language,
  fallbackLng: 'en',
  defaultNS: 'ui',
  resources,
  interpolation: { escapeValue: false },
})

const show = (language: string) => {
  document.documentElement.lang = language
}
show(i18next.language)
useSettings.subscribe(({ language }) => {
  if (language === i18next.language) return
  void i18next.changeLanguage(language)
  show(language)
})

export default i18next
