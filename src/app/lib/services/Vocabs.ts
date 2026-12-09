/**The configuration metadata file for controlled vocabularies handled in the application
 * key : vocabulary acronym
 * value:
 *  searchable : whether the vocabulary is implemented by the vocabulary search api (cvs).
 *    A non searchable vocabulary is ignored by the search, even if listed in NEXT_PUBLIC_AVAILABLE_VOCABS.
 *  iriPatterns: array of vocabulary iri pattern. Should include a named group identifier.
 *  computeIdentifier : optional, computes the actual identifier from the captured identifier group
 *  displayIdentifier : optional, formats the identifier for display (identity by default)
 *  pageUrl : optional, builds the url of the concept description page from its identifier or its iri.
 *    Values injected into the url must be encoded with encodeURIComponent. Falls back to the iri when missing.
 *  icon : icon path
 *  name : Full vocabulary name
 *  org : organization name maintained the vocabulary
 *  url : url of the vocabulary
 * Currently supported : AAT, ABES, ACM, IDREF, JEL, WIKIDATA **/
export const VOCABS: Record<
  string,
  {
    searchable: boolean
    iriPatterns: RegExp[]
    computeIdentifier?: (captured: string) => string
    displayIdentifier?: (identifier: string) => string
    pageUrl?: (identifier: string, iri: string) => string
    icon: string
    name: string
    org: string
    url: string
  }
> = {
  ['AAT']: {
    searchable: true,
    iriPatterns: [
      RegExp(
        '^http://vocab\\.getty\\.edu/aat(?:/(?<identifier>[0-9]+))?(?:/.*)*$',
      ),
    ],
    icon: '/icons/aat-vocab.gif',
    name: 'Art & Architecture Thesaurus',
    org: 'Getty Research Institute',
    url: 'https://www.getty.edu/research/vocabularies/aat',
    pageUrl: (identifier) =>
      'https://www.getty.edu/research/vocabularies/aat/' +
      encodeURIComponent(identifier),
  },
  ['ABES']: {
    searchable: false,
    iriPatterns: [
      RegExp(
        '^http://hub\\.abes\\.fr(?:/(?!subject)[^/]*)*(?:/subject/(?<identifier>[^/]+))?(?:/[^/]*)*$',
      ),
    ],
    icon: '/icons/abes-vocab.png',
    name: 'Scienceplus',
    org: "ABES : Agence bibliographique de l'enseignement supérieur",
    url: 'http://hub.abes.fr',
  },
  ['ACM']: {
    searchable: true,
    iriPatterns: [
      RegExp('^https://dl\\.acm\\.org(?:/(?<identifier>[0-9.]+))?(?:/.*)*$'),
    ],
    icon: '/icons/acm-vocab.svg',
    name: 'Computing Classification System',
    org: 'Association for Computing Machinery',
    url: 'https://dl.acm.org/ccs',
    displayIdentifier: (identifier) => identifier.replace(/\./g, ' - '),
    pageUrl: () => 'https://dl.acm.org/ccs',
  },
  ['ELSST']: {
    searchable: true,
    iriPatterns: [
      RegExp(
        '^https://elsst\\.cessda\\.eu/id/6/(?<identifier>[a-z0-9]+(-[a-z0-9]+)*)?$',
      ),
    ],
    icon: '/icons/elsst-vocab.svg',
    name: 'European Language Social Science Thesaurus',
    org: 'CESSDA : Consortium of European Social Science Data Archives',
    url: 'https://elsst.cessda.eu/',
    computeIdentifier: (captured) =>
      'urn:ddi:int.cessda.elsst:' + captured + ':6',
  },
  ['EUROSCIVOC']: {
    searchable: true,
    iriPatterns: [
      RegExp(
        '^http://data\\.europa\\.eu/8mn/euroscivoc/(?<identifier>[a-z0-9]+(-[a-z0-9]+)*)?$',
      ),
    ],
    icon: '/icons/euroscivoc-vocab.svg',
    name: 'European Science Vocabulary',
    org: 'Publications Office of the European Union',
    url: 'https://op.europa.eu/fr/web/eu-vocabularies/euroscivoc',
    pageUrl: (_identifier, iri) =>
      'https://op.europa.eu/fr/web/eu-vocabularies/concept/-/resource?uri=' +
      encodeURIComponent(iri),
  },
  ['IDREF']: {
    searchable: false,
    iriPatterns: [
      RegExp('^http://www\\.idref\\.fr(?:/(?<identifier>[A-Z0-9]+))?(?:/.*)*$'),
    ],
    icon: '/icons/idref-vocab.png',
    name: "IdRef : Identifiants et référentiels pour l'enseignement supérieur et la recherche",
    org: "ABES : Agence bibliographique de l'enseignement supérieur",
    url: 'http://www.idref.fr',
  },
  ['JEL']: {
    searchable: true,
    iriPatterns: [
      RegExp(
        '^http://zbw\\.eu(?:/(?!jel#)[^/]*)*(?:/jel#(?<identifier>[^/]+))?(?:/[^/]*)*',
      ),
    ],
    icon: '/icons/jel-vocab.png', //or '@/public/icons/jel-vocab-old.svg'
    name: 'Journal of Economic Literature',
    org: 'American Economic Association',
    url: 'https://www.aeaweb.org/jel/guide/jel.php',
    pageUrl: (_identifier, iri) =>
      'https://zbw.eu/beta/skosmos/jel/en/page/?uri=' + encodeURIComponent(iri),
  },
  ['PACTOLS']: {
    searchable: true,
    iriPatterns: [
      RegExp(
        '^https://ark\\.frantiq\\.fr/ark:/(?<identifier>[0-9]+/[a-zA-Z0-9]+)?$',
      ),
    ],
    icon: '/icons/pactols-vocab.jpeg',
    name: 'Pactols',
    org: "Frantiq : Fédération et Ressources sur l'Antiquité",
    url: 'https://www.frantiq.fr/pactols/le-thesaurus/',
  },
  ['WIKIDATA']: {
    searchable: false,
    iriPatterns: [
      RegExp(
        '^http://www\\.wikidata\\.org/entity(?:/(?<identifier>[A-Z0-9]+))?(?:/.*)*$',
      ),
    ],
    icon: '/icons/wikidata-vocab.png',
    name: 'Wikidata',
    org: 'Wikimedia Foundation',
    url: 'http://www.wikidata.org',
  },
}
