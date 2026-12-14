import { VOCABS } from '@/lib/services/Vocabs'

/** Returns the key of the first configured vocabulary matching the iri, or 'UNKNOWN' */
export function iriToVocab(iri: string): string {
  for (const vocab in VOCABS) {
    if (VOCABS[vocab].iriPatterns.some((pattern) => pattern.test(iri))) {
      return vocab
    }
  }
  return 'UNKNOWN'
}

/** Returns the actual identifier of the concept designated by the iri */
export function extractIdentifier(iri: string, vocab: string): string {
  const config = VOCABS[vocab.toUpperCase()]
  const iriPattern = config?.iriPatterns.find((pattern) => pattern.test(iri))
  if (iriPattern) {
    const captured = iri.match(iriPattern)?.groups?.identifier
    if (!captured) return ''
    return config.computeIdentifier
      ? config.computeIdentifier(captured)
      : captured
  }
  const identifier = iri.match(RegExp('[A-Z0-9]+$'))
  return identifier ? identifier[0] : ''
}

/** Formats an identifier for display */
export function formatIdentifier(identifier: string, vocab: string): string {
  const displayIdentifier = VOCABS[vocab.toUpperCase()]?.displayIdentifier
  return displayIdentifier ? displayIdentifier(identifier) : identifier
}

/** Returns the url of the concept description page, falling back to the iri */
export function iriToPageUrl(iri: string, vocab: string): string {
  const pageUrl = VOCABS[vocab.toUpperCase()]?.pageUrl
  const identifier = extractIdentifier(iri, vocab)
  return pageUrl && identifier ? pageUrl(identifier, iri) : iri
}
