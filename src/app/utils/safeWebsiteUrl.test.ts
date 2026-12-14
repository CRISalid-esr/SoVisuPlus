import { safeWebsiteUrl } from '@/utils/safeWebsiteUrl'

describe('safeWebsiteUrl', () => {
  it.each([
    ['https://a.example.org', 'https://a.example.org/'],
    ['http://a.example.org/path?q=1', 'http://a.example.org/path?q=1'],
    ['  https://a.example.org  ', 'https://a.example.org/'],
    ['https://user:secret@a.example.org/', 'https://a.example.org/'],
  ])('keeps the http(s) URL %j → %j', (value, expected) => {
    expect(safeWebsiteUrl(value)?.href).toBe(expected)
  })

  it.each([
    'javascript:alert(1)',
    'ftp://a.example.org/',
    'mailto:a@example.org',
    'not a url',
    '',
    null,
    undefined,
  ])('rejects %j', (value) => {
    expect(safeWebsiteUrl(value)).toBeNull()
  })
})
