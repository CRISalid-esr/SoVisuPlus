import { useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'

/**
 * Reads the outcome of an identifier login redirect from the URL
 * (`?success=<key>` or `?error=<key>`), only when the key belongs to the
 * given identifier (e.g. `hal_`, `orcid_`).
 */
export const readUrlFeedback = (
  searchParams: URLSearchParams,
  prefix: string,
): { success: boolean; key: string } | null => {
  const success = searchParams.get('success')
  const error = searchParams.get('error')
  if (success && !success.startsWith(prefix)) return null
  if (error && !error.startsWith(prefix)) return null
  if (success) return { success: true, key: success }
  if (error) return { success: false, key: error }
  return null
}

/**
 * Calls `onFeedback` with the login redirect outcome once per URL (and
 * `enabled`) change. Runs during render, so the caller shows the feedback in
 * the same render instead of after an effect.
 */
export const useUrlFeedback = (
  prefix: string,
  enabled: boolean,
  onFeedback: (success: boolean, key: string) => void,
) => {
  const searchParams = useSearchParams()
  const urlKey = `${enabled}:${searchParams.toString()}`
  const [handledUrlKey, setHandledUrlKey] = useState<string | null>(null)
  if (urlKey !== handledUrlKey) {
    setHandledUrlKey(urlKey)
    const feedback = enabled ? readUrlFeedback(searchParams, prefix) : null
    if (feedback) onFeedback(feedback.success, feedback.key)
  }
}

/**
 * Returns a function removing the login redirect outcome from the URL, for
 * when the feedback is dismissed.
 */
export const useClearUrlFeedback = () => {
  const router = useRouter()
  return () => {
    const url = new URL(window.location.href)
    if (!url.searchParams.has('success') && !url.searchParams.has('error')) {
      return
    }
    url.searchParams.delete('success')
    url.searchParams.delete('error')
    router.replace(`${url.pathname}${url.search}`, { scroll: false })
  }
}
