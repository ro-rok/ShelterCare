'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import type { DogDocument } from '@/models/Dog'

interface DogActionButtonsProps {
  dog: DogDocument
  onStatusChange: (updatedDog: DogDocument) => void
}

export default function DogActionButtons({ dog, onStatusChange }: DogActionButtonsProps) {
  const router = useRouter()
  const [showDeceasedModal, setShowDeceasedModal] = useState(false)
  const [showMoveToIpdModal, setShowMoveToIpdModal] = useState(false)
  const [causeOfDeath, setCauseOfDeath] = useState('')
  const [selectedSeverity, setSelectedSeverity] = useState('Low')
  const [isLoading, setIsLoading] = useState(false)

  const isActive = dog.status === 'active'
  const isAbc = dog.caseType === 'abc'

  const handleRelease = async () => {
    if (!window.confirm('Are you sure you want to release this dog? This action cannot be undone.')) {
      return
    }

    setIsLoading(true)
    try {
      const res = await fetch(`/api/dogs/${dog._id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...dog,
          status: 'released',
          releaseDate: new Date().toISOString()
        })
      })

      if (!res.ok) {
        const error = await res.json()
        throw new Error(error.message || 'Failed to release dog')
      }

      const updated = await res.json()
      onStatusChange(updated)
      toast.success('Dog released successfully')
    } catch (err: unknown) {
      const error = err as Error
      toast.error(error.message || 'Error releasing dog')
    } finally {
      setIsLoading(false)
    }
  }

  const handleMarkDeceased = async () => {
    if (!causeOfDeath.trim()) {
      toast.error('Please enter cause of death')
      return
    }

    setIsLoading(true)
    try {
      const res = await fetch(`/api/dogs/${dog._id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...dog,
          status: 'deceased',
          causeOfDeath: causeOfDeath.trim()
        })
      })

      if (!res.ok) {
        const error = await res.json()
        throw new Error(error.message || 'Failed to mark dog as deceased')
      }

      const updated = await res.json()
      onStatusChange(updated)
      setShowDeceasedModal(false)
      setCauseOfDeath('')
      toast.success('Dog marked as deceased')
    } catch (err: unknown) {
      const error = err as Error
      toast.error(error.message || 'Error marking dog as deceased')
    } finally {
      setIsLoading(false)
    }
  }

  const handleMoveToIpd = async () => {
    setIsLoading(true)
    try {
      const res = await fetch(`/api/dogs/${dog._id}/transfer-to-ipd`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ severity: selectedSeverity })
      })

      if (!res.ok) {
        const error = await res.json()
        throw new Error(error.message || 'Failed to transfer dog to IPD')
      }

      const result = await res.json()
      onStatusChange(result.abcRecord)
      setShowMoveToIpdModal(false)
      setSelectedSeverity('Low')
      toast.success('Dog transferred to IPD successfully')
    } catch (err: unknown) {
      const error = err as Error
      toast.error(error.message || 'Error transferring dog to IPD')
    } finally {
      setIsLoading(false)
    }
  }

  if (!isActive) {
    return null
  }

  return (
    <>
      <div className="flex flex-wrap gap-3">
        <button
          onClick={handleRelease}
          disabled={isLoading}
          className="inline-flex items-center gap-2 rounded-md bg-blue-600 text-white px-4 py-2 text-sm font-medium hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
          </svg>
          Release
        </button>

        <button
          onClick={() => setShowDeceasedModal(true)}
          disabled={isLoading}
          className="inline-flex items-center gap-2 rounded-md bg-red-600 text-white px-4 py-2 text-sm font-medium hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4v2m0 0v2m0-6v-2m0 0V7a2 2 0 012-2h2.586a1 1 0 00.707-.293l-2.414-2.414a1 1 0 00-.707-.293H9.414a1 1 0 00-.707.293L6.293 4.293A1 1 0 006 5v2H4a2 2 0 00-2 2v2m0 0v2a2 2 0 002 2h2v2a2 2 0 002 2h4a2 2 0 002-2v-2h2a2 2 0 002-2v-2m0 0V9a2 2 0 00-2-2h-2V5a2 2 0 00-2-2H9a2 2 0 00-2 2v2H5a2 2 0 00-2 2z" />
          </svg>
          Mark Deceased
        </button>

        {isAbc && (
          <button
            onClick={() => setShowMoveToIpdModal(true)}
            disabled={isLoading}
            className="inline-flex items-center gap-2 rounded-md bg-purple-600 text-white px-4 py-2 text-sm font-medium hover:bg-purple-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 5l7 7m0 0l-7 7m7-7H3" />
            </svg>
            Move to IPD
          </button>
        )}
      </div>

      {/* Mark Deceased Modal */}
      {showDeceasedModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
          <div className="rounded-lg bg-white dark:bg-gray-900 p-6 max-w-md w-full mx-4 shadow-lg">
            <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">Mark Dog as Deceased</h2>
            
            <div className="mb-4">
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                Cause of Death *
              </label>
              <textarea
                value={causeOfDeath}
                onChange={(e) => setCauseOfDeath(e.target.value)}
                placeholder="Enter cause of death"
                className="w-full rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 border-gray-200 dark:border-gray-800 focus:outline-none focus:ring-2 focus:ring-red-500"
                rows={3}
              />
            </div>

            <div className="flex gap-3 justify-end">
              <button
                onClick={() => {
                  setShowDeceasedModal(false)
                  setCauseOfDeath('')
                }}
                disabled={isLoading}
                className="rounded-md border px-4 py-2 text-sm font-medium text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 border-gray-200 dark:border-gray-800 disabled:opacity-50 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleMarkDeceased}
                disabled={isLoading || !causeOfDeath.trim()}
                className="rounded-md bg-red-600 text-white px-4 py-2 text-sm font-medium hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                {isLoading ? 'Saving...' : 'Confirm'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Move to IPD Modal */}
      {showMoveToIpdModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
          <div className="rounded-lg bg-white dark:bg-gray-900 p-6 max-w-md w-full mx-4 shadow-lg">
            <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">Move Dog to IPD</h2>
            
            <div className="mb-4">
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                Severity Level *
              </label>
              <select
                value={selectedSeverity}
                onChange={(e) => setSelectedSeverity(e.target.value)}
                className="w-full rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 border-gray-200 dark:border-gray-800 focus:outline-none focus:ring-2 focus:ring-purple-500"
              >
                <option value="Low">Low</option>
                <option value="Moderate">Moderate</option>
                <option value="High">High</option>
              </select>
            </div>

            <p className="text-sm text-gray-600 dark:text-gray-400 mb-4">
              This will create a new IPD record with all ABC data and treatments. The ABC record will be locked.
            </p>

            <div className="flex gap-3 justify-end">
              <button
                onClick={() => {
                  setShowMoveToIpdModal(false)
                  setSelectedSeverity('Low')
                }}
                disabled={isLoading}
                className="rounded-md border px-4 py-2 text-sm font-medium text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 border-gray-200 dark:border-gray-800 disabled:opacity-50 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleMoveToIpd}
                disabled={isLoading}
                className="rounded-md bg-purple-600 text-white px-4 py-2 text-sm font-medium hover:bg-purple-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                {isLoading ? 'Transferring...' : 'Confirm'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
