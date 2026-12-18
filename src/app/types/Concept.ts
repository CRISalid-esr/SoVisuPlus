import { Literal } from '@/types/Literal'
import {
  ConceptLabelWithRelations as DbConceptLabel,
  ConceptWithRelations as DbConcept,
} from '@/prisma-schema/extended-client'
import {
  extractIdentifier,
  formatIdentifier,
  iriToPageUrl,
  iriToVocab,
} from '@/utils/vocabIri'

interface ConceptJson {
  uid: string
  uri: string | null
  prefLabels: Array<Literal>
  altLabels: Array<Literal>
}

class Concept {
  constructor(
    public uid: string,
    public prefLabels: Array<Literal> = [],
    public altLabels: Array<Literal> = [],
    public uri: string | null = null,
  ) {
    this.prefLabels = Concept.onePrefLabelPerLanguage(prefLabels)
  }

  /** SKOS allows a single preferred label per language: keeps the first one */
  private static onePrefLabelPerLanguage(labels: Array<Literal>) {
    const languages = new Set<string>()
    return labels.filter((label) => {
      const language = label.language?.toString() ?? ''
      if (languages.has(language)) return false
      languages.add(language)
      return true
    })
  }

  static toJson(concept: Concept): ConceptJson {
    return {
      uid: concept.uid,
      uri: concept.uri,
      prefLabels: concept.prefLabels,
      altLabels: concept.altLabels,
    }
  }

  static fromObject(concept: ConceptJson): Concept {
    const altLabels = concept.altLabels.map(Literal.fromObject)
    const prefLabels = concept.prefLabels.map(Literal.fromObject)

    return new Concept(concept.uid, prefLabels, altLabels, concept.uri)
  }

  static fromDbConcept(concept: DbConcept): Concept {
    return new Concept(
      concept.uid,
      concept.labels
        .filter((label: DbConceptLabel) => label.type === 'PREF')
        .map((label: DbConceptLabel) => Literal.fromDbLiteral(label)),
      concept.labels
        .filter((label: DbConceptLabel) => label.type === 'ALT')
        .map((label: DbConceptLabel) => Literal.fromDbLiteral(label)),
      concept.uri,
    )
  }

  getVocabulary(): string | null {
    if (!this.uri) {
      return null
    }
    return iriToVocab(this.uri)
  }

  getIdentifier(): string {
    if (!this.uri) return ''

    const vocab = this.getVocabulary()
    if (!vocab || vocab == 'UNKNOWN') return ''
    return extractIdentifier(this.uri, vocab)
  }

  displayIdentifier(): string {
    const vocab = this.getVocabulary()
    if (!vocab) return ''
    return formatIdentifier(this.getIdentifier(), vocab)
  }

  getPageUrl(): string | null {
    if (!this.uri) return null
    return iriToPageUrl(this.uri, this.getVocabulary() ?? 'UNKNOWN')
  }
}

export { Concept }
export type { ConceptJson }
