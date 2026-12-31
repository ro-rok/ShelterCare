'use client'

import TreatmentField from './TreatmentField'
import type { DogDocument, TreatmentEntry } from '@/models/Dog'
import { addDays, dayToDate, isValidDay, shelterDay, today } from '@/lib/domain/calendar'
import { request } from '@/lib/client/api'
import { isDaySix } from '@/utils/treatment'

interface TreatmentListProps {
  /** The record as last loaded from the server. */
  record: Partial<DogDocument>
  /** Receives the updated record after an entry is saved. */
  onRecordSaved: (record: DogDocument) => void
  onDirtyChange: (dirty: boolean) => void
}

const label = (day: string) =>
  day === 'undated'
    ? 'Undated legacy entry'
    : dayToDate(day).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })

export default function TreatmentList({ record, onRecordSaved, onDirtyChange }: TreatmentListProps) {
  const open = record.status !== 'released' && record.status !== 'deceased' && record.transferStatus !== 'moved-to-ipd' && !record.archivedAt
  const start = shelterDay(record.admissionDate as Date)
  const closedOn = record.status === 'released' ? record.releaseDate : record.status === 'deceased' ? record.deceased?.date : undefined
  const end = closedOn ? shelterDay(closedOn) : today()
  const daySix = record.caseType === 'abc' && isDaySix(record.admissionDate as Date)

  const entries: TreatmentEntry[] = record.treatments || []
  const byDay = new Map<string, TreatmentEntry[]>()
  for (const entry of entries) {
    const parsed = entry.date ? shelterDay(entry.date) : ''
    const day = isValidDay(parsed) ? parsed : 'undated'
    byDay.set(day, [...(byDay.get(day) ?? []), entry])
  }
  // Every day of the episode, plus any inherited or recorded day outside it.
  const days = new Set(byDay.keys())
  if (isValidDay(start)) for (let day = start; day <= end; day = addDays(day, 1)) days.add(day)
  const transferDay = record.transferStatus === 'moved-from-abc' && record.transferLink?.transferDate
    ? shelterDay(record.transferLink.transferDate)
    : null

  const save = async (text: string) => {
    const result = await request<{ record: DogDocument }>(`/api/dogs/${record._id}/treatments`, {
      method: 'POST',
      body: { expectedVersion: record.version ?? 0, text },
    })
    onRecordSaved(result.record)
  }

  return (
    <div className="space-y-4">
      <div className="mb-6">
        <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100 mb-2">Treatment History</h3>
        <p className="text-sm text-gray-600 dark:text-gray-400">
          Daily treatments from admission ({label(start)}) {closedOn ? `to ${label(end)}` : 'to today'}
          {transferDay ? `. Transferred to IPD on ${label(transferDay)}.` : ''}
        </p>
      </div>

      {days.size === 0 ? (
        <div className="rounded-md border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900 p-4">
          <p className="text-sm text-gray-600 dark:text-gray-400">No treatment dates available. Please check the admission date.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {[...days].sort().map(day => {
            const isToday = day === today()
            const editable = open && isToday
            const own = (byDay.get(day) ?? []).find(entry => !entry.origin)
            const readOnly = (byDay.get(day) ?? []).filter(entry => !(editable && entry === own))
            return (
              <div key={day} className="space-y-2">
                {readOnly.map((entry, index) => (
                  <div key={entry.entryId ?? index} className="rounded-md border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900 p-4">
                    <div className="flex items-center justify-between gap-2 text-sm font-medium">
                      <span>{label(day)}</span>
                      {entry.origin && <span className="text-xs font-semibold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-900/30 px-2 py-1 rounded">ABC</span>}
                    </div>
                    <p className="mt-1 text-sm whitespace-pre-wrap">{entry.text}</p>
                    <p className="mt-1 text-xs text-gray-500">
                      {entry.enteredBy?.name}
                      {entry.correctedBy ? ` · corrected by ${entry.correctedBy.name}` : ''}
                    </p>
                  </div>
                ))}
                {editable ? (
                  <TreatmentField
                    label={label(day)}
                    value={own?.text ?? ''}
                    isToday
                    isDaySix={daySix}
                    onSave={save}
                    onDirtyChange={onDirtyChange}
                  />
                ) : readOnly.length === 0 ? (
                  <div className="rounded-md border border-gray-200 dark:border-gray-800 p-4 text-sm text-gray-500">
                    {label(day)}: no entry
                  </div>
                ) : null}
              </div>
            )
          })}
        </div>
      )}

      <div className="mt-6 rounded-md border border-blue-200 dark:border-blue-900 bg-blue-50 dark:bg-blue-950 p-4">
        <p className="text-sm text-blue-800 dark:text-blue-200">
          <span className="font-semibold">💡 Tip:</span> Use &quot;Save entry&quot; to record today&apos;s treatment. Past days are locked.
        </p>
      </div>
    </div>
  )
}
