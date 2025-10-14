'use client'

import type { DogDocument } from '@/models/Dog'

function toCSV(rows: DogDocument[]) {
  const fields = ['name','severity','generalCondition','admissionDate','surgeryTime','pickupLocality']
  const esc = (v: unknown) => {
    const s = v == null ? '' : String(v)
    const needsQuote = /[",\n]/.test(s)
    const q = s.replace(/"/g, '""')
    return needsQuote ? `"${q}"` : q
  }
  const header = fields.join(',')
  const lines = rows.map(r => {
    const obj: Record<string, string> = {
      name: r.name || '',
      severity: r.severity || '',
      generalCondition: (r.generalCondition||[]).join('|'),
      admissionDate: r.admissionDate ? new Date(r.admissionDate).toISOString() : '',
      surgeryTime: r.surgeryTime ? new Date(r.surgeryTime).toISOString() : '',
      pickupLocality: r.pickupLocality || ''
    }
    return fields.map(f => esc(obj[f])).join(',')
  })
  return [header, ...lines].join('\n')
}

export default function ExportCSVButton({ rows }: { rows: DogDocument[] }) {
  const onClick = () => {
    const csv = toCSV(rows)
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'sheltercare_export.csv'
    a.click()
    URL.revokeObjectURL(url)
  }
  return (
    <button onClick={onClick} className="rounded-md border px-3 py-1 text-sm hover:bg-gray-50 dark:hover:bg-gray-900 border-gray-200 dark:border-gray-800">Export CSV</button>
  )
}


