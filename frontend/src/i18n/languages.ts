/** Every language by its own name, which is the same in all of them. */
export const LANGUAGES = { en: 'English', uk: 'Українська', pl: 'Polski' } as const
export type Language = keyof typeof LANGUAGES

export const isLanguage = (word: unknown): word is Language => typeof word === 'string' && word in LANGUAGES

/** The first language of the browser that we have. */
export const languageOfBrowser = (): Language =>
  navigator.languages.map((name) => name.slice(0, 2).toLowerCase()).find(isLanguage) ?? 'en'
