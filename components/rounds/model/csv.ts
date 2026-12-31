/* CSV of the rows on screen. Cells that a spreadsheet would run as formulas are escaped. No personal contacts. */
import type { Case } from './types'

export function toCSV(rows: Case[]) {
  const fields = ['name', 'severity', 'generalCondition', 'admissionDate', 'surgeryTime', 'pickupLocality'] as const
  const esc = (raw: string) => {
    const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw
    return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
  }
  const value = (r: Case, f: (typeof fields)[number]) => f === 'generalCondition' ? r.generalCondition.join('|') : String(r[f] ?? '')
  return [fields.join(','), ...rows.map(r => fields.map(f => esc(value(r, f))).join(','))].join('\n')
}
export function downloadCsv(rows: Case[]) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([toCSV(rows)], { type: 'text/csv;charset=utf-8;' }))
  a.download = 'sheltercare-register.csv'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
