import { VOCABS } from '@/lib/services/Vocabs'
import { getRuntimeEnv } from '@/utils/runtimeEnv'

export class Vocab {
  private readonly value: string

  private constructor(value: string) {
    this.value = value
  }

  public getValue(): string {
    return this.value
  }

  public static getVocabs() {
    const env =
      typeof window === 'undefined'
        ? process.env.NEXT_PUBLIC_AVAILABLE_VOCABS
        : getRuntimeEnv().NEXT_PUBLIC_AVAILABLE_VOCABS
    return (
      env
        ?.split(',')
        .map((v) => v.toLowerCase())
        .filter((v) => VOCABS[v.toUpperCase()]?.searchable) || []
    )
  }

  public static has(name: string) {
    const vocab = Vocab.getVocabs()?.find(
      (vocab) => vocab === name.toLowerCase(),
    )
    return vocab !== undefined
  }

  public static fromString(name: string): Vocab {
    const isVocab = Vocab.has(name.toLowerCase())
    if (!isVocab) {
      throw new Error(`${name} is not an available vocab`)
    } else {
      return new Vocab(name)
    }
  }

  public static getVocabsFromNames(names: string[]) {
    return names
      .map((name) => {
        try {
          return Vocab.fromString(name)
        } catch (error) {
          console.error(error)
        }
      })
      .filter((vocab) => vocab !== undefined)
  }

  public static validVocabIri(iri: string, vocab: string) {
    if (this.has(vocab)) {
      return !!VOCABS[vocab.toUpperCase()]?.iriPatterns.find((pattern) =>
        pattern.test(iri),
      )
    } else {
      return false
    }
  }

  public static iriToIdentifier(iri: string, vocab: string) {
    if (this.has(vocab)) {
      return Vocab.formatIdentifier(Vocab.extractIdentifier(iri, vocab), vocab)
    } else {
      return ''
    }
  }

  /** Returns the key of the first configured vocabulary matching the iri, or 'UNKNOWN' */
  public static iriToVocab(iri: string): string {
    for (const vocab in VOCABS) {
      if (VOCABS[vocab].iriPatterns.some((pattern) => pattern.test(iri))) {
        return vocab
      }
    }
    return 'UNKNOWN'
  }

  /** Returns the actual identifier of the concept designated by the iri */
  public static extractIdentifier(iri: string, vocab: string): string {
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
  public static formatIdentifier(identifier: string, vocab: string): string {
    const displayIdentifier = VOCABS[vocab.toUpperCase()]?.displayIdentifier
    return displayIdentifier ? displayIdentifier(identifier) : identifier
  }

  /** Returns the url of the concept description page, falling back to the iri */
  public static iriToPageUrl(iri: string, vocab: string): string {
    const pageUrl = VOCABS[vocab.toUpperCase()]?.pageUrl
    const identifier = Vocab.extractIdentifier(iri, vocab)
    return pageUrl && identifier ? pageUrl(identifier, iri) : iri
  }
}
