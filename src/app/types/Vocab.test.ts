import { Vocab } from '@/types/Vocab'
import { VOCABS } from '@/lib/services/Vocabs'

let mockAvailableVocabs = 'jel,aat,acm,mesh'

jest.mock('@/utils/runtimeEnv', () => ({
  getRuntimeEnv: () => ({
    NEXT_PUBLIC_AVAILABLE_VOCABS: mockAvailableVocabs,
  }),
}))

describe('Vocab type test', () => {
  it('Vocab.fromString test with known vocab', () => {
    const v = 'jel'
    expect(Vocab.fromString(v).getValue()).toEqual('jel')
  })

  it('Vocabs.fromString test with unknown vocab', () => {
    const v = '???'
    expect(() => Vocab.fromString(v).getValue()).toThrow(
      `${v} is not an available vocab`,
    )
  })

  it('Vocabs.getVocabs test with known vocabs', () => {
    const v = 'jel'
    expect(Vocab.getVocabsFromNames([v])).toEqual([Vocab.fromString('jel')])
  })

  it('Vocabs.getVocabs test with known and unknown vocabs', () => {
    const v = 'jel'
    expect(Vocab.getVocabsFromNames([v, '???'])).toEqual([
      Vocab.fromString('jel'),
    ])
  })

  it('Vocabs.iriToIdentifiers test with known vocab', () => {
    const v1 = 'jel'
    const iri1 = 'http://zbw.eu/beta/external_identifiers/jel#P4C35'
    const match1 = iri1.match(VOCABS[v1.toUpperCase()].iriPatterns[0])
    const expected1 = match1?.groups?.identifier ?? ''

    const v2 = 'acm'
    const iri2 = 'https://dl.acm.org/10010583.10010633.10010650'
    const match2 = iri2.match(VOCABS[v2.toUpperCase()].iriPatterns[0])
    const expected2 = match2?.groups?.identifier.replace(/\./g, ' - ') ?? ''

    expect(Vocab.iriToIdentifier(iri1, v1)).toEqual(expected1)
    expect(Vocab.iriToIdentifier(iri2, v2)).toEqual(expected2)
  })

  it('Vocabs.iriToIdentifiers test with available unconfigured vocab', () => {
    const mockedHas = jest.spyOn(Vocab, 'has').mockImplementation(() => true)

    const v1 = '???'
    const iri1 = 'http://whatever.com/???#P4C35'
    const expected1 = 'P4C35'

    const v2 = '???'
    const iri2 = 'http://whatever.com/???/P4C35'
    const expected2 = 'P4C35'

    expect(Vocab.iriToIdentifier(iri1, v1)).toEqual(expected1)
    expect(Vocab.iriToIdentifier(iri2, v2)).toEqual(expected2)

    mockedHas.mockRestore()
  })

  it('Vocabs.iriToIdentifiers test with unavailable vocab', () => {
    const mockedHas = jest.spyOn(Vocab, 'has').mockImplementation(() => false)

    const v = '???'
    const iri = 'http://whatever.com/???#P4C35'

    expect(Vocab.iriToIdentifier(iri, v)).toEqual('')

    mockedHas.mockRestore()
  })
})

describe('Vocab.iriToVocab', () => {
  it('returns the vocabulary matching the iri', () => {
    expect(
      Vocab.iriToVocab('http://zbw.eu/beta/external_identifiers/jel#J24'),
    ).toEqual('JEL')
  })

  it('tests every iri pattern of a vocabulary', () => {
    const patterns = VOCABS['IDREF'].iriPatterns
    patterns.push(RegExp('^https://example\\.org/idref/(?<identifier>[0-9]+)$'))
    try {
      expect(Vocab.iriToVocab('https://example.org/idref/123')).toEqual('IDREF')
    } finally {
      patterns.pop()
    }
  })

  it('returns UNKNOWN for an unconfigured iri', () => {
    expect(Vocab.iriToVocab('http://example.com/vocab/xyz')).toEqual('UNKNOWN')
  })
})

describe('Vocab.extractIdentifier', () => {
  it('returns the captured identifier', () => {
    expect(
      Vocab.extractIdentifier(
        'https://dl.acm.org/10010583.10010633.10010650',
        'ACM',
      ),
    ).toEqual('10010583.10010633.10010650')
  })

  it('tests every iri pattern of a vocabulary', () => {
    const patterns = VOCABS['IDREF'].iriPatterns
    patterns.push(RegExp('^https://example\\.org/idref/(?<identifier>[0-9]+)$'))
    try {
      expect(
        Vocab.extractIdentifier('https://example.org/idref/123', 'IDREF'),
      ).toEqual('123')
    } finally {
      patterns.pop()
    }
  })

  it('computes the ELSST identifier', () => {
    expect(
      Vocab.extractIdentifier('https://elsst.cessda.eu/id/6/abc-def', 'ELSST'),
    ).toEqual('urn:ddi:int.cessda.elsst:abc-def:6')
  })

  it('returns an empty string when no identifier is captured', () => {
    expect(
      Vocab.extractIdentifier('https://elsst.cessda.eu/id/6/', 'ELSST'),
    ).toEqual('')
  })

  it('falls back to the iri suffix for an unconfigured vocabulary', () => {
    expect(
      Vocab.extractIdentifier('http://whatever.com/vocab/P4C35', '???'),
    ).toEqual('P4C35')
  })
})

describe('Vocab.formatIdentifier', () => {
  it('returns the identifier unchanged by default', () => {
    expect(Vocab.formatIdentifier('J.24', 'JEL')).toEqual('J.24')
  })

  it('replaces dots for ACM', () => {
    expect(Vocab.formatIdentifier('10010583.10010633', 'ACM')).toEqual(
      '10010583 - 10010633',
    )
  })
})

describe('Vocab.iriToPageUrl', () => {
  it('builds the AAT page url', () => {
    expect(
      Vocab.iriToPageUrl('http://vocab.getty.edu/aat/300046021', 'AAT'),
    ).toEqual('https://www.getty.edu/research/vocabularies/aat/300046021')
  })

  it('returns the ACM classification page', () => {
    expect(
      Vocab.iriToPageUrl('https://dl.acm.org/10010583.10010633', 'ACM'),
    ).toEqual('https://dl.acm.org/ccs')
  })

  it('builds the EuroSciVoc page url with the encoded iri', () => {
    const iri =
      'http://data.europa.eu/8mn/euroscivoc/0a1b2c3d-4e5f-6a7b-8c9d-0e1f2a3b4c5d'
    expect(Vocab.iriToPageUrl(iri, 'EUROSCIVOC')).toEqual(
      'https://op.europa.eu/fr/web/eu-vocabularies/concept/-/resource?uri=' +
        'http%3A%2F%2Fdata.europa.eu%2F8mn%2Feuroscivoc%2F0a1b2c3d-4e5f-6a7b-8c9d-0e1f2a3b4c5d',
    )
  })

  it('builds the JEL page url with the encoded iri', () => {
    expect(
      Vocab.iriToPageUrl(
        'http://zbw.eu/beta/external_identifiers/jel#J24',
        'JEL',
      ),
    ).toEqual(
      'https://zbw.eu/beta/skosmos/jel/en/page/?uri=' +
        'http%3A%2F%2Fzbw.eu%2Fbeta%2Fexternal_identifiers%2Fjel%23J24',
    )
  })

  it('falls back to the iri for a vocabulary without page url', () => {
    const iri = 'http://www.wikidata.org/entity/Q789'
    expect(Vocab.iriToPageUrl(iri, 'WIKIDATA')).toEqual(iri)
  })

  it('falls back to the iri for an unknown vocabulary', () => {
    const iri = 'http://example.com/vocab/xyz'
    expect(Vocab.iriToPageUrl(iri, 'UNKNOWN')).toEqual(iri)
  })

  it('falls back to the iri when no identifier is captured', () => {
    const iri = 'http://vocab.getty.edu/aat'
    expect(Vocab.iriToPageUrl(iri, 'AAT')).toEqual(iri)
  })
})

describe('Vocab.getVocabs', () => {
  afterEach(() => {
    mockAvailableVocabs = 'jel,aat,acm,mesh'
  })

  it('ignores vocabularies missing from VOCABS', () => {
    expect(Vocab.getVocabs()).toEqual(['jel', 'aat', 'acm'])
  })

  it('ignores vocabularies that are not searchable', () => {
    mockAvailableVocabs = 'JEL,idref,wikidata,abes,elsst'
    expect(Vocab.getVocabs()).toEqual(['jel', 'elsst'])
    expect(Vocab.has('idref')).toBe(false)
  })
})
