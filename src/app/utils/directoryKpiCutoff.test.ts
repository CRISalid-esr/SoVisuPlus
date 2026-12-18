// Checks the start of the period covered by the research-structures directory KPIs.
import { directoryKpiCutoff } from '@/utils/directoryKpiCutoff'

describe('directoryKpiCutoff', () => {
  it('returns UTC midnight 24 months before the current UTC day', () => {
    const cutoff = directoryKpiCutoff(new Date('2026-11-30T23:30:00Z'))
    expect(cutoff.toISOString()).toBe('2024-11-30T00:00:00.000Z')
  })
})
