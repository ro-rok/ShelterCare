'use client'

import { useState, useEffect } from 'react'

interface TreatmentFieldProps {
  date: Date
  value: string
  isLocked: boolean
  isDaySix: boolean
  onChange: (value: string) => void
  onSave?: (value: string) => Promise<void>
  userDesignation?: string
}

export default function TreatmentField({
  date,
  value,
  isLocked,
  isDaySix,
  onChange,
  onSave,
  userDesignation
}: TreatmentFieldProps) {
  const [isSaving, setIsSaving] = useState(false)
  const [hasChanged, setHasChanged] = useState(false)
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')

  // Format date to readable format (e.g., "Mon, Jan 15, 2024")
  const formattedDate = new Date(date).toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  })

  // Determine if today
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const checkDate = new Date(date)
  checkDate.setHours(0, 0, 0, 0)
  const isToday = checkDate.getTime() === today.getTime()

  const handleChange = (newValue: string) => {
    onChange(newValue)
    setHasChanged(true)
    setSaveStatus('idle')
  }

  // Auto-save when value changes (if onSave is provided)
  useEffect(() => {
    if (!hasChanged || !onSave || isSaving) return

    const timer = setTimeout(async () => {
      try {
        setIsSaving(true)
        setSaveStatus('saving')
        await onSave(value)
        setSaveStatus('saved')
        setHasChanged(false)
        
        // Reset saved status after 2 seconds
        setTimeout(() => setSaveStatus('idle'), 2000)
      } catch (error) {
        setSaveStatus('error')
        console.error('Failed to save treatment:', error)
      } finally {
        setIsSaving(false)
      }
    }, 500) // Debounce by 500ms

    return () => clearTimeout(timer)
  }, [hasChanged, value, onSave, isSaving])

  return (
    <div className={`rounded-md border p-4 ${isDaySix ? 'border-red-300 bg-red-50 dark:bg-red-950 dark:border-red-800' : 'border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900'}`}>
      <div className="flex items-center justify-between mb-2">
        <label className="block text-sm font-medium">
          {formattedDate}
          {isToday && <span className="ml-2 text-xs text-blue-600 dark:text-blue-400">(Today)</span>}
          {isDaySix && <span className="ml-2 text-xs text-red-600 dark:text-red-400 font-semibold">Day 6 - Transfer Required</span>}
        </label>
        
        {/* Save indicator */}
        <div className="flex items-center gap-2">
          {saveStatus === 'saving' && (
            <span className="text-xs text-gray-500 dark:text-gray-400">Saving...</span>
          )}
          {saveStatus === 'saved' && (
            <span className="text-xs text-green-600 dark:text-green-400">✓ Saved</span>
          )}
          {saveStatus === 'error' && (
            <span className="text-xs text-red-600 dark:text-red-400">✗ Error</span>
          )}
          {hasChanged && saveStatus === 'idle' && (
            <span className="text-xs text-orange-600 dark:text-orange-400">●</span>
          )}
        </div>
      </div>

      <textarea
        value={value}
        onChange={(e) => handleChange(e.target.value)}
        disabled={isLocked || isSaving}
        placeholder={isLocked ? 'This date is locked and cannot be edited' : 'Enter treatment details...'}
        rows={3}
        className={`w-full rounded-md border px-3 py-2 text-sm font-normal
          ${isDaySix 
            ? 'border-red-300 dark:border-red-700' 
            : 'border-gray-200 dark:border-gray-700'
          }
          bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100
          ${isLocked 
            ? 'opacity-60 cursor-not-allowed' 
            : 'focus:outline-none focus:ring-2 focus:ring-blue-500'
          }
          disabled:opacity-50 disabled:cursor-not-allowed
        `}
      />

      {isLocked && (
        <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">
          Past dates are locked and cannot be modified.
        </p>
      )}
    </div>
  )
}
