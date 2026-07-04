'use client'
import { useState } from 'react'
import Modal from './Modal'
import LoadingButton from './LoadingButton'
import toast from 'react-hot-toast'
import type { DogDocument } from '@/models/Dog'

interface TransferPopupProps {
  open: boolean
  dog: DogDocument
  onConfirm: (severity: string) => Promise<void>
  onCancel: () => void
}

export default function TransferPopup({ open, dog, onConfirm, onCancel }: TransferPopupProps) {
  const [severity, setSeverity] = useState<'Low' | 'Moderate' | 'High'>('Low')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleConfirm = async () => {
    if (!severity) {
      setError('Please select a severity level')
      return
    }

    setLoading(true)
    setError(null)

    try {
      await onConfirm(severity)
      toast.success('Dog transferred to IPD successfully')
      onCancel() // Close modal on success
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : 'Transfer failed'
      setError(errorMessage)
      toast.error(errorMessage)
    } finally {
      setLoading(false)
    }
  }

  const handleCancel = () => {
    setSeverity('Low')
    setError(null)
    onCancel()
  }

  return (
    <Modal open={open} onClose={handleCancel} title="Transfer to IPD">
      <div className="space-y-4">
        {/* Warning message */}
        <div className="rounded-md bg-yellow-50 dark:bg-yellow-900/20 border border-yellow-200 dark:border-yellow-800 p-4">
          <div className="flex gap-3">
            <div className="text-2xl">⚠️</div>
            <div>
              <h3 className="font-semibold text-yellow-900 dark:text-yellow-100">Day 6 Transfer</h3>
              <p className="text-sm text-yellow-800 dark:text-yellow-200 mt-1">
                This dog has been in ABC care for 6 days. It needs to be transferred to IPD for continued treatment.
              </p>
            </div>
          </div>
        </div>

        {/* Dog information */}
        <div className="rounded-md border border-gray-200 dark:border-gray-800 p-4 bg-gray-50 dark:bg-gray-800/50">
          <div className="grid gap-2 text-sm">
            <div className="flex justify-between">
              <span className="text-gray-600 dark:text-gray-400">Token Number:</span>
              <span className="font-medium">{dog.tokenNumber || 'N/A'}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-600 dark:text-gray-400">Admission Date:</span>
              <span className="font-medium">
                {dog.admissionDate ? new Date(dog.admissionDate).toLocaleDateString() : 'N/A'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-600 dark:text-gray-400">Current Status:</span>
              <span className="font-medium capitalize">{dog.status || 'N/A'}</span>
            </div>
          </div>
        </div>

        {/* Severity selection */}
        <div>
          <label className="block text-sm font-medium mb-2">Select Severity Level</label>
          <div className="space-y-2">
            {(['Low', 'Moderate', 'High'] as const).map((level) => (
              <label key={level} className="flex items-center gap-3 p-3 rounded-md border border-gray-200 dark:border-gray-800 cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-800/50">
                <input
                  type="radio"
                  name="severity"
                  value={level}
                  checked={severity === level}
                  onChange={(e) => setSeverity(e.target.value as 'Low' | 'Moderate' | 'High')}
                  className="w-4 h-4"
                />
                <div>
                  <div className="font-medium text-sm">{level}</div>
                  <div className="text-xs text-gray-600 dark:text-gray-400">
                    {level === 'Low' && 'Stable condition, routine care'}
                    {level === 'Moderate' && 'Requires close monitoring'}
                    {level === 'High' && 'Critical condition, intensive care'}
                  </div>
                </div>
              </label>
            ))}
          </div>
        </div>

        {/* Error message */}
        {error && (
          <div className="rounded-md bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 p-3">
            <p className="text-sm text-red-800 dark:text-red-200">{error}</p>
          </div>
        )}

        {/* Action buttons */}
        <div className="flex gap-3 justify-end pt-4">
          <button
            onClick={handleCancel}
            disabled={loading}
            className="px-4 py-2 rounded-md border border-gray-200 dark:border-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800/50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            Cancel
          </button>
          <LoadingButton
            onClick={handleConfirm}
            loading={loading}
            loadingText="Transferring..."
            variant="primary"
          >
            Confirm Transfer
          </LoadingButton>
        </div>
      </div>
    </Modal>
  )
}
