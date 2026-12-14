/**
 * Parse a website URL, keeping only http(s) links so a value can never
 * inject another scheme (e.g. javascript:). Credentials are dropped
 * so they are neither stored, sent to the site nor exposed in the page.
 */
export const safeWebsiteUrl = (
  value: string | null | undefined,
): URL | null => {
  if (!value) return null
  try {
    const url = new URL(value.trim())
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
    url.username = ''
    url.password = ''
    return url
  } catch {
    return null
  }
}
