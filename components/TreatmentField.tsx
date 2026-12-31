'use client'

import { useEffect, useState } from 'react'

interface TreatmentFieldProps {
  label: string
  value: string
  isToday: boolean
  isDaySix: boolean
  onSave: (text: string) => Promise<void>
  onDirtyChange: (dirty: boolean) => void
}

/** Today's entry. "Saved" appears only after the server has accepted the text. */
export default function TreatmentField({ label, value, isToday, isDaySix, onSave, onDirtyChange }: TreatmentFieldProps) {
  const [draft, setDraft] = useState<string | null>(null)
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const [error, setError] = useState('')

  const text = draft ?? value
  const dirty = draft !== null && draft.trim() !== value

  useEffect(() => { onDirtyChange(dirty) }, [dirty, onDirtyChange])

  const save = async () => {
    setStatus('saving')
    setError('')
    try {
      await onSave(text.trim())
      setDraft(null)
      setStatus('saved')
    } catch (e: unknown) {
      setStatus('error')
      setError(e instanceof Error ? e.message : 'Not saved')
    }
  }

  return (
    <div className={`rounded-md border p-4 ${isDaySix ? 'border-red-300 bg-red-50 dark:bg-red-950 dark:border-red-800' : 'border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900'}`}>
      <div className="flex items-center justify-between mb-2">
        <label className="block text-sm font-medium">
          {label}
          {isToday && <span className="ml-2 text-xs text-blue-600 dark:text-blue-400">(Today)</span>}
          {isDaySix && <span className="ml-2 text-xs text-red-600 dark:text-red-400 font-semibold">Day 6 - Transfer Required</span>}
        </label>
        <div className="flex items-center gap-2" role="status">
          {status === 'saving' && <span className="text-xs text-gray-500 dark:text-gray-400">Saving...</span>}
          {status === 'saved' && !dirty && <span className="text-xs text-green-600 dark:text-green-400">✓ Saved</span>}
          {status !== 'saving' && dirty && <span className="text-xs text-orange-600 dark:text-orange-400">Not saved yet</span>}
        </div>
      </div>

      <textarea
        value={text}
        onChange={e => { setDraft(e.target.value); setStatus('idle') }}
        disabled={status === 'saving'}
        placeholder="Enter treatment details..."
        rows={3}
        maxLength={4000}
        className={`w-full rounded-md border px-3 py-2 text-sm font-normal bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50 ${isDaySix ? 'border-red-300 dark:border-red-700' : 'border-gray-200 dark:border-gray-700'}`}
      />

      {status === 'error' && <p className="mt-1 text-xs text-red-600 dark:text-red-400">✗ {error}</p>}
      <div className="mt-2 flex justify-end">
        <button
          type="button"
          onClick={save}
          disabled={!dirty || !text.trim() || status === 'saving'}
          className="rounded-md border px-3 py-1 text-sm hover:bg-gray-50 dark:hover:bg-gray-800 border-gray-200 dark:border-gray-700 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          Save entry
        </button>
      </div>
    </div>
  )
}
