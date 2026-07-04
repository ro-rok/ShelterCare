'use client'
import { useEffect, useMemo, useState } from 'react'

export type Filters = {
  condition?: string
  severity?: string
  vaccination?: 'known' | 'unknown' | ''
  reporter?: string
  q?: string
  status?: 'active' | 'released' | 'deceased' | 'moved-to-ipd' | ''
}

export default function FilterBar({ value, onChange, caseType }: { value: Filters, onChange: (v: Filters) => void, caseType?: 'ipd-opd' | 'abc' }) {
  const [local, setLocal] = useState<Filters>(value)
  useEffect(() => { setLocal(value) }, [value])

  const set = (k: keyof Filters, v: unknown) => setLocal(prev => ({ ...prev, [k]: v }))
  const apply = () => onChange(local)
  const reset = () => onChange({})

  const severities = useMemo(() => ['Low', 'Moderate', 'High'], [])
  const conditions = useMemo(() => [
    'CKD','Liver Failure','Maggot Infestation','Heart Problem','Pneumonia','Bite Wound','Hip Dysplasia','Parvo','Distemper',
    'TVT','Mammary Tumor','Aural Fracture','Fracture','Anemia'
  ], [])

  return (
    <div className="flex flex-wrap items-end gap-3">
      {caseType !== 'abc' && (
        <div>
          <label className="block text-xs text-gray-500">Condition</label>
          <select className="rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-2 py-1 text-sm border-gray-200 dark:border-gray-800" value={local.condition || ''} onChange={e => set('condition', e.target.value || undefined)}>
            <option value="">Any</option>
            {conditions.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
      )}
      <div>
        <label className="block text-xs text-gray-500">Severity</label>
        <select className="rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-2 py-1 text-sm border-gray-200 dark:border-gray-800" value={local.severity || ''} onChange={e => set('severity', e.target.value || undefined)}>
          <option value="">Any</option>
          {severities.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>
      <div>
        <label className="block text-xs text-gray-500">Vaccination</label>
        <select className="rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-2 py-1 text-sm border-gray-200 dark:border-gray-800" value={local.vaccination || ''} onChange={e => set('vaccination', (e.target.value || '') as 'known' | 'unknown' | '')}>
          <option value="">Any</option>
          <option value="known">Known</option>
          <option value="unknown">Unknown</option>
        </select>
      </div>
      <div>
        <label className="block text-xs text-gray-500">Status</label>
        <select className="rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-2 py-1 text-sm border-gray-200 dark:border-gray-800" value={local.status || ''} onChange={e => set('status', (e.target.value || '') as 'active' | 'released' | 'deceased' | 'moved-to-ipd' | '')}>
          <option value="">Any</option>
          <option value="active">Active</option>
          <option value="released">Released</option>
          <option value="deceased">Deceased</option>
          {caseType === 'abc' && <option value="moved-to-ipd">Moved to IPD</option>}
        </select>
      </div>
      <div className="flex-1 min-w-[200px]">
        <label className="block text-xs text-gray-500">Search</label>
        <input placeholder="Dog name or pickup locality" className="w-full rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-2 py-1 text-sm border-gray-200 dark:border-gray-800" value={local.q || ''} onChange={e => set('q', e.target.value || undefined)} />
      </div>
      <div className="flex gap-2">
        <button onClick={apply} className="rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-1 text-sm hover:bg-gray-50 dark:hover:bg-gray-700 border-gray-200 dark:border-gray-800">Apply</button>
        <button onClick={reset} className="rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-1 text-sm hover:bg-gray-50 dark:hover:bg-gray-700 border-gray-200 dark:border-gray-800">Reset</button>
      </div>
    </div>
  )
}




