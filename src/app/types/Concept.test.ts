import type { ConceptJson } from '@/types/Concept'
import { Concept } from '@/types/Concept'
import { Literal } from '@/types/Literal'
import { describe, expect, it } from '@jest/globals'

describe('Concept.toJson', () => {
  it('should parse Concept to ConceptJson correctly ', () => {
    const input: Concept = new Concept(
      'http://www.wikidata.org/entity/Q3054749',
      [new Literal('Question du Sens', 'fr')],
      [new Literal('meaning', 'en'), new Literal('Sens', 'en')],
      null,
    )

    const concept = Concept.toJson(input)

    expect(concept.uid).toBe('http://www.wikidata.org/entity/Q3054749')
    expect(concept.uri).toBe(null)

    expect(concept.prefLabels).toHaveLength(1)
    expect(concept.prefLabels[0].value).toBe('Question du Sens')
    expect(concept.prefLabels[0].language).toBe('fr')

    expect(concept.altLabels).toHaveLength(2)
    expect(concept.altLabels.map((l) => l.value)).toEqual(
      expect.arrayContaining(['meaning', 'Sens']),
    )
  })
})

describe('Concept.fromObject', () => {
  it('should parse labels array into altLabels and prefLabels correctly', () => {
    const input: ConceptJson = {
      uid: 'http://www.wikidata.org/entity/Q3054749',
      uri: null,
      prefLabels: [new Literal('Question du Sens', 'fr')],
      altLabels: [new Literal('meaning', 'en'), new Literal('Sens', 'en')],
    }

    const concept = Concept.fromObject(input)

    expect(concept.uid).toBe('http://www.wikidata.org/entity/Q3054749')
    expect(concept.uri).toBe(null)

    expect(concept.prefLabels).toHaveLength(1)
    expect(concept.prefLabels[0].value).toBe('Question du Sens')
    expect(concept.prefLabels[0].language).toBe('fr')

    expect(concept.altLabels).toHaveLength(2)
    expect(concept.altLabels.map((l) => l.value)).toEqual(
      expect.arrayContaining(['meaning', 'Sens']),
    )
  })
})

describe('Concept.getVocabulary', () => {
  it('should return WIKIDATA for a Wikidata URI', () => {
    const concept = new Concept(
      'uid',
      [],
      [],
      'http://www.wikidata.org/entity/Q123',
    )
    expect(concept.getVocabulary()).toBe('WIKIDATA')
  })

  it('should return IDREF for an IDREF URI', () => {
    const concept = new Concept('uid', [], [], 'http://www.idref.fr/123456789')
    expect(concept.getVocabulary()).toBe('IDREF')
  })

  it('should return JEL for a ZBW JEL URI', () => {
    const concept = new Concept(
      'uid',
      [],
      [],
      'http://zbw.eu/beta/external_identifiers/jel#J12',
    )
    expect(concept.getVocabulary()).toBe('JEL')
  })

  it('should return ABES for an ABES URI', () => {
    const concept = new Concept(
      'uid',
      [],
      [],
      'http://hub.abes.fr/subject/abc123',
    )
    expect(concept.getVocabulary()).toBe('ABES')
  })

  it('should return UNKNOWN for an unrecognized URI', () => {
    const concept = new Concept('uid', [], [], 'http://example.com/unknown/123')
    expect(concept.getVocabulary()).toBe('UNKNOWN')
  })

  it('should return null when uri is null', () => {
    const concept = new Concept('uid', [], [], null)
    expect(concept.getVocabulary()).toBeNull()
  })
})

describe('Concept.getIdentifier', () => {
  it('should extract Wikidata identifier', () => {
    const concept = new Concept(
      'uid',
      [],
      [],
      'http://www.wikidata.org/entity/Q789',
    )
    expect(concept.getIdentifier()).toBe('Q789')
  })

  it('should extract IDREF identifier', () => {
    const concept = new Concept(
      'uid',
      [],
      [],
      'http://www.idref.fr/040661474/id',
    )
    expect(concept.getIdentifier()).toBe('040661474')
  })

  it('should extract JEL identifier', () => {
    const concept = new Concept(
      'uid',
      [],
      [],
      'http://zbw.eu/beta/external_identifiers/jel#J24',
    )
    expect(concept.getIdentifier()).toBe('J24')
  })

  it('should extract ABES identifier', () => {
    const concept = new Concept(
      'uid',
      [],
      [],
      'http://hub.abes.fr/cairn/periodical/reco/2020/issue_reco712/D33CDC7CE2EF45D0E053120B220A6050/subject/modeledeschmeidler',
    )
    expect(concept.getIdentifier()).toBe('modeledeschmeidler')
  })

  it('should return empty string for unknown vocabulary', () => {
    const concept = new Concept('uid', [], [], 'http://example.com/vocab/xyz')
    expect(concept.getIdentifier()).toBe('')
  })

  it('should return empty string if uri is null', () => {
    const concept = new Concept('uid', [], [], null)
    expect(concept.getIdentifier()).toBe('')
  })

  it('should return empty string if uri format does not match expected pattern', () => {
    const concept = new Concept(
      'uid',
      [],
      [],
      'http://www.wikidata.org/wrong/Q999',
    )
    expect(concept.getIdentifier()).toBe('')
  })
})

describe('Concept.displayIdentifier', () => {
  it('formats the ACM identifier', () => {
    const concept = new Concept(
      'uid',
      [],
      [],
      'https://dl.acm.org/10010583.10010633',
    )
    expect(concept.displayIdentifier()).toBe('10010583 - 10010633')
  })

  it('returns an empty string if uri is null', () => {
    const concept = new Concept('uid', [], [], null)
    expect(concept.displayIdentifier()).toBe('')
  })
})

describe('Concept.getPageUrl', () => {
  it('returns the description page url', () => {
    const concept = new Concept(
      'uid',
      [],
      [],
      'http://vocab.getty.edu/aat/300046021',
    )
    expect(concept.getPageUrl()).toBe(
      'https://www.getty.edu/research/vocabularies/aat/300046021',
    )
  })

  it('falls back to the uri for an unknown vocabulary', () => {
    const concept = new Concept('uid', [], [], 'http://example.com/vocab/xyz')
    expect(concept.getPageUrl()).toBe('http://example.com/vocab/xyz')
  })

  it('returns null if uri is null', () => {
    const concept = new Concept('uid', [], [], null)
    expect(concept.getPageUrl()).toBeNull()
  })
})

describe('Concept constructor', () => {
  it('keeps the first preferred label of each language', () => {
    const concept = new Concept(
      'uid',
      [
        new Literal('Pref A', 'en'),
        new Literal('Pref B', 'en'),
        new Literal('Pref C', 'fr'),
      ],
      [new Literal('Alt A', 'en'), new Literal('Alt B', 'en')],
    )
    expect(concept.prefLabels.map((label) => label.value)).toEqual([
      'Pref A',
      'Pref C',
    ])
    expect(concept.altLabels).toHaveLength(2)
  })
})
