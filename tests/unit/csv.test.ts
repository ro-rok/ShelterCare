import { describe, expect, it } from 'vitest'
import { toCSV } from '@/components/rounds/model/csv'
import type { Case } from '@/components/rounds/model/types'

const row = (name: string) => ({ name, generalCondition: [], photos: [], treatments: [] }) as unknown as Case

describe('CSV export safety', () => {
  it('neutralizes spreadsheet formulas and control-leading cells', () => {
    for (const prefix of ['=', '+', '-', '@', '\t', '\r']) {
      const csv = toCSV([row(`${prefix}HYPERLINK("https://evil.example")`)])
      expect(csv).toContain(`'${prefix}HYPERLINK`)
      expect(csv).not.toContain(`\n${prefix}HYPERLINK`)
    }
  })

  it('quotes commas and newlines and doubles embedded quotes', () => {
    const csv = toCSV([row('hello, "vet"\nsecond line')])
    expect(csv).toContain('"hello, ""vet""\nsecond line"')
  })
})
