import { describe, expect, it } from 'vitest'
import { toCSV } from '@/components/ExportCSVButton'
import type { DogDocument } from '@/models/Dog'

const row = (name: string) => ({ name, generalCondition: [], photos: [], treatments: [] }) as unknown as DogDocument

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
