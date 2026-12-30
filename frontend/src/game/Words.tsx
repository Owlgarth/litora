import { useTranslation } from 'react-i18next'
import type { Message } from '../store/game'

type Props = { message: Pick<Message, 'text' | 'ready'> }

/** What somebody has said, as plain text. Everybody reads a ready sentence in their own language. */
export function Words({ message: { text, ready } }: Props) {
  const { t } = useTranslation()
  return ready ? t(`table.${ready}`) : text
}
