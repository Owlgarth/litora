import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation } from 'react-router'
import { Page } from '../app/Page'
import { TutorialButton } from '../app/TutorialButton'
import { Glyph } from '../art/icons'
import { NAMES, TOPICS, TopicBody } from './topics'

/** `/rules`: the whole rulebook, for the screen and for paper. Nobody has to sign in to read it. */
export function RulesPage() {
  const { t } = useTranslation()
  const { hash } = useLocation()
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView()
  }, [hash])
  useEffect(() => {
    // The name of the page is also the name of the PDF file.
    document.title = `${t('app.name')} - ${t('rules:title')}`
    return () => {
      document.title = t('app.name')
    }
  }, [t])
  return (
    <Page ready title={t('rules:title')}>
      <div className="rules book">
        <header className="book-head">
          <p>{t('rules:lead')}</p>
          <div className="book-buttons">
            <TutorialButton />
            <button data-action="print" onClick={() => window.print()}>
              {t('rules:print')}
            </button>
          </div>
        </header>
        <nav aria-label={t('rules:contents')}>
          <h2>{t('rules:contents')}</h2>
          <ol>
            {NAMES.map((topic) => (
              <li key={topic}>
                <a href={`#${topic}`}>
                  <Glyph name={TOPICS[topic].symbol} size={22} />
                  {t(`rules:topic.${topic}.title`)}
                </a>
              </li>
            ))}
          </ol>
        </nav>
        {NAMES.map((topic) => (
          <article key={topic} id={topic} className={`topic ${topic}`}>
            <h2>
              <Glyph name={TOPICS[topic].symbol} size={34} />
              {t(`rules:topic.${topic}.title`)}
            </h2>
            <TopicBody topic={topic} />
          </article>
        ))}
      </div>
    </Page>
  )
}
