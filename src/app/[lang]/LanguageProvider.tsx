'use client'
import { I18nProvider } from '@lingui/react'
import { i18n } from '@lingui/core'
import { useEffect, useSyncExternalStore } from 'react'

type Props = {
  children: React.ReactNode
  messages: Record<string, string>
  locale: string
}

export const LanguageProvider = ({ children, messages, locale }: Props) => {
  // Re-render when Lingui activates a locale; render nothing until one is active
  const activeLocale = useSyncExternalStore(
    (onChange) => i18n.on('change', onChange),
    () => i18n.locale,
    () => i18n.locale,
  )
  const ready = !!activeLocale

  useEffect(() => {
    i18n.load(locale, messages)
    i18n.activate(locale)
  }, [locale, messages])

  if (!ready) return null

  return <I18nProvider i18n={i18n}>{children}</I18nProvider>
}
