import { ConceptDAO } from '@/lib/daos/ConceptDAO'
import prisma from '@/lib/daos/prisma'
import { Concept } from '@/types/Concept'
import { Literal } from '@/types/Literal'
import { LabelType } from '@prisma/client'

describe('ConceptDAO Integration Tests', () => {
  const dao = new ConceptDAO()
  const uid = 'http://zbw.eu/beta/external_identifiers/jel#J24'

  const labelsOf = async (type: LabelType) =>
    (
      await prisma.conceptLabel.findMany({
        where: { concept: { uid }, type },
        orderBy: { value: 'asc' },
      })
    ).map((label) => `${label.language}:${label.value}`)

  afterEach(async () => {
    await prisma.concept.deleteMany()
  })

  afterAll(async () => {
    await prisma.$disconnect()
  })

  it('keeps several alternative labels per language on creation', async () => {
    await dao.createOrUpdateConcept(
      new Concept(
        uid,
        [new Literal('Pref', 'en')],
        [
          new Literal('Alt A', 'en'),
          new Literal('Alt B', 'en'),
          new Literal('Alt B', 'en'),
        ],
        uid,
      ),
    )

    expect(await labelsOf(LabelType.ALT)).toEqual(['en:Alt A', 'en:Alt B'])
  })

  it('keeps several alternative labels per language on update', async () => {
    await dao.createOrUpdateConcept(
      new Concept(uid, [new Literal('Pref', 'en')], [], uid),
    )
    await dao.createOrUpdateConcept(
      new Concept(
        uid,
        [new Literal('Pref', 'en')],
        [new Literal('Alt A', 'en'), new Literal('Alt B', 'en')],
        uid,
      ),
    )

    expect(await labelsOf(LabelType.ALT)).toEqual(['en:Alt A', 'en:Alt B'])
  })

  it('keeps a single preferred label per language', async () => {
    await dao.createOrUpdateConcept(
      new Concept(
        uid,
        [new Literal('Pref A', 'en'), new Literal('Pref B', 'en')],
        [],
        uid,
      ),
    )

    expect(await labelsOf(LabelType.PREF)).toEqual(['en:Pref A'])
  })
})
