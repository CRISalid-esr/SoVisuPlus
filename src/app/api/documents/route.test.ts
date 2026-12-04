// requireSession reads the session through next-auth; authOptions pulls in
// openid-client, which Jest cannot parse, hence the mocks.
jest.mock('next-auth', () => ({ getServerSession: jest.fn() }))
jest.mock('@/app/auth/auth_options', () => ({ __esModule: true, default: {} }))
jest.mock('@/app/auth/structureVisibility', () => ({
  isHiddenPerspective: jest.fn(),
}))

import { NextRequest } from 'next/server'
import { getServerSession } from 'next-auth'
import { isHiddenPerspective } from '@/app/auth/structureVisibility'
import { GET } from './route'
import { makeAssignment, makeAuthzContext } from '@/app/auth/context'
import { canDepositForStructure } from '@/app/auth/halDepositAbility'
import { PermissionAction, PermissionSubject } from '@/types/Permission'

const mockServiceMethod = jest.fn()
jest.mock('../../lib/services/DocumentService', () => ({
  DocumentService: jest.fn().mockImplementation(() => ({
    fetchDocuments: (...args: unknown[]) => mockServiceMethod(...args),
  })),
}))

jest.mock('next/server', () => {
  return {
    NextRequest: jest.fn(),
    NextResponse: {
      json: jest.fn((data, init) => {
        return {
          json: async () => data,
          status: init?.status ?? 200,
        }
      }),
    },
  }
})

const mockGetServerSession = getServerSession as jest.Mock

const mockIsHiddenPerspective = isHiddenPerspective as jest.Mock

beforeEach(() => {
  mockServiceMethod.mockReset().mockResolvedValue({
    documents: [{ id: 1, title: 'Test Document' }],
    totalItems: 1,
  })
  mockGetServerSession.mockResolvedValue({ user: { username: 'jdupont' } })
  mockIsHiddenPerspective.mockResolvedValue(false)
})

describe('GET handler', () => {
  let req: NextRequest

  beforeEach(() => {
    req = {
      nextUrl: new URL(
        'http://localhost/api/endpoint?contributorType=person&searchTerm=test&page=1&pageSize=10',
      ),
    } as unknown as NextRequest
  })

  it('passes the session rights to the service', async () => {
    mockGetServerSession.mockResolvedValue({
      user: {
        username: 'jdupont',
        authz: makeAuthzContext({
          personUid: 'me',
          roleAssignments: [
            makeAssignment(
              'document_depositor',
              [
                {
                  action: PermissionAction.deposit_hal,
                  subject: PermissionSubject.Person,
                },
              ],
              [],
            ),
          ],
        }),
      },
    })

    await GET(req)

    const [{ ability }] = mockServiceMethod.mock.calls[0]
    expect(canDepositForStructure(ability, 'unit-1')).toBe(true)
  })

  it('should return documents and totalItems', async () => {
    const response = await GET(req)

    expect(response.status).toBe(200)
    const jsonResponse = await response.json()
    expect(jsonResponse.documents).toEqual([{ id: 1, title: 'Test Document' }])
    expect(jsonResponse.totalItems).toBe(1)
    expect(jsonResponse.page).toBe(1)
    expect(jsonResponse.limit).toBe(10)
  })

  const requestWith = (params: Record<string, string>) =>
    ({
      nextUrl: new URL(
        `http://localhost/api/endpoint?${new URLSearchParams({
          contributorType: 'person',
          ...params,
        })}`,
      ),
    }) as unknown as NextRequest

  it('rejects a search term longer than the documents search limit', async () => {
    const response = await GET(requestWith({ searchTerm: 'a'.repeat(501) }))

    expect(response.status).toBe(400)
  })

  it('rejects a title filter longer than the documents search limit', async () => {
    const response = await GET(
      requestWith({
        columnFilters: JSON.stringify([
          { id: 'titles', value: 'a'.repeat(501) },
        ]),
      }),
    )

    expect(response.status).toBe(400)
  })

  it('rejects a contributors filter longer than the name search limit', async () => {
    const response = await GET(
      requestWith({
        columnFilters: JSON.stringify([
          { id: 'contributions', value: 'a'.repeat(201) },
        ]),
      }),
    )

    expect(response.status).toBe(400)
  })

  it('accepts a pasted title up to the limit', async () => {
    const response = await GET(
      requestWith({
        searchTerm: 'a'.repeat(500),
        columnFilters: JSON.stringify([
          { id: 'type', value: ['Book'] },
          { id: 'titles', value: 'b'.repeat(500) },
        ]),
      }),
    )

    expect(response.status).toBe(200)
  })

  it('rejects an anonymous caller', async () => {
    mockGetServerSession.mockResolvedValue(null)

    const response = await GET(req)

    expect(response.status).toBe(401)
  })

  it('answers a hidden structure perspective as not found', async () => {
    mockIsHiddenPerspective.mockResolvedValue(true)

    const response = await GET(
      requestWith({ contributorType: 'research_unit' }),
    )

    expect(response.status).toBe(404)
  })
})
