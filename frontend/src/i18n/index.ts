import i18next from 'i18next'
import { initReactI18next } from 'react-i18next'
import cards from './en/cards.json'
import errors from './en/errors.json'
import log from './en/log.json'
import names from './en/names.json'
import ui from './en/ui.json'

void i18next.use(initReactI18next).init({
  lng: 'en',
  fallbackLng: 'en',
  defaultNS: 'ui',
  resources: { en: { ui, names, cards, errors, log } },
  interpolation: { escapeValue: false },
})

export default i18next
