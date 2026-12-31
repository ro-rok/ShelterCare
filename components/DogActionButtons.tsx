'use client'
import { useEffect, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import type { DogDocument } from '@/models/Dog'
import { newIdempotencyKey, request } from '@/lib/client/api'

interface DogActionButtonsProps {
  dog: DogDocument
  onStatusChange: (updatedDog: DogDocument) => void
}

export default function DogActionButtons({ dog, onStatusChange }: DogActionButtonsProps) {
  const transferKey = useRef<string | null>(null)
  const [showReleaseModal, setShowReleaseModal] = useState(false)
  const [dropBackBy, setDropBackBy] = useState('')
  const [vaccinationDate, setVaccinationDate] = useState('')
  const [showDeceasedModal, setShowDeceasedModal] = useState(false)
  const [showMoveToIpdModal, setShowMoveToIpdModal] = useState(false)
  const [causeOfDeath, setCauseOfDeath] = useState('')
  const [selectedSeverity, setSelectedSeverity] = useState('Low')
  const [showReopenModal, setShowReopenModal] = useState(false)
  const [reopenReason, setReopenReason] = useState('')
  const [reopenConfirmed, setReopenConfirmed] = useState(false)
  const [showArchiveModal, setShowArchiveModal] = useState(false)
  const [archiveReason, setArchiveReason] = useState('')
  const [archiveConfirmed, setArchiveConfirmed] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [user, setUser] = useState<{ designation: string; is_admin: boolean } | null>(null)

  useEffect(() => {
    const load = async () => {
      try {
        const response = await fetch('/api/auth/me', { cache: 'no-store' })
        const json = await response.json()
        setUser(json?.user || null)
      } catch {
        setUser(null)
      }
    }
    load()
  }, [])

  const isActive = dog.status === 'active' && dog.transferStatus !== 'moved-to-ipd' && !dog.archivedAt
  const isAbc = dog.caseType === 'abc'
  const isDoctor = user?.designation === 'doctor'
  const isAdmin = Boolean(user?.is_admin && user.designation === 'doctor')
  const isClosed = dog.status === 'released' || dog.status === 'deceased'
  const canReopen = isAdmin && isClosed && !dog.archivedAt && dog.transferStatus !== 'moved-to-ipd'
  const canArchive = isAdmin && !dog.archivedAt

  const expectedVersion = dog.version ?? 0
  const command = <T,>(path: string, body: object, headers?: Record<string, string>) =>
    request<T>(`/api/dogs/${dog._id}/${path}`, { method: 'POST', body, headers })

  const release = async () => {
    setIsLoading(true)
    try {
      const updated = await command<DogDocument>('release', {
        expectedVersion,
        ...(dropBackBy.trim() ? { dropBackBy: dropBackBy.trim() } : {}),
        ...(vaccinationDate ? { vaccinationDate } : {}),
      })
      setShowReleaseModal(false)
      onStatusChange(updated)
      toast.success('Dog released successfully')
    } catch (err: unknown) {
      const error = err as Error
      toast.error(error.message || 'Error releasing dog')
    } finally {
      setIsLoading(false)
    }
  }

  const handleRelease = async () => {
    // ABC releases also capture who dropped the dog back and the vaccination date.
    if (isAbc) return setShowReleaseModal(true)
    if (window.confirm('Are you sure you want to release this dog? This action cannot be undone.')) await release()
  }

  const handleMarkDeceased = async () => {
    if (!causeOfDeath.trim()) {
      toast.error('Please enter cause of death')
      return
    }

    setIsLoading(true)
    try {
      const updated = await command<DogDocument>('deceased', { expectedVersion, cause: causeOfDeath.trim() })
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
      transferKey.current ??= newIdempotencyKey()
      const result = await command<{ abcRecord: DogDocument }>(
        'transfer-to-ipd',
        { severity: selectedSeverity, expectedVersion },
        { 'Idempotency-Key': transferKey.current },
      )
      transferKey.current = null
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

  const handleReopen = async () => {
    if (reopenReason.trim().length < 5) {
      toast.error('Enter a correction reason of at least 5 characters')
      return
    }
    if (!reopenConfirmed) {
      toast.error('Confirm that the closure was mistaken')
      return
    }

    setIsLoading(true)
    try {
      const updated = await command<DogDocument>('reopen', {
        expectedVersion,
        reason: reopenReason.trim(),
        confirmation: 'REOPEN',
      })
      onStatusChange(updated)
      setShowReopenModal(false)
      setReopenReason('')
      setReopenConfirmed(false)
      toast.success('Case reopened and audited')
    } catch (err: unknown) {
      const error = err as Error
      toast.error(error.message || 'Error reopening case')
    } finally {
      setIsLoading(false)
    }
  }

  const handleArchive = async () => {
    if (archiveReason.trim().length < 5) {
      toast.error('Enter an archival reason of at least 5 characters')
      return
    }
    if (!archiveConfirmed) {
      toast.error('Confirm that this record should be archived')
      return
    }

    setIsLoading(true)
    try {
      const updated = await command<DogDocument>('archive', {
        expectedVersion,
        reason: archiveReason.trim(),
      })
      onStatusChange(updated)
      setShowArchiveModal(false)
      setArchiveReason('')
      setArchiveConfirmed(false)
      toast.success('Record archived and audited')
    } catch (err: unknown) {
      const error = err as Error
      toast.error(error.message || 'Error archiving record')
    } finally {
      setIsLoading(false)
    }
  }

  // The backend is the authorization boundary; these checks only avoid offering
  // actions the signed-in role can never perform.
  const hasVisibleAction = (isActive && isDoctor) || canReopen || canArchive
  if (!user || !hasVisibleAction) {
    return null
  }

  return (
    <>
      <div className="flex flex-wrap gap-3">
        {isActive && isDoctor && (
        <>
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
        </>
        )}

        {isActive && isDoctor && isAbc && (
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

        {canArchive && (
          <button
            onClick={() => setShowArchiveModal(true)}
            disabled={isLoading}
            className="inline-flex items-center gap-2 rounded-md border border-gray-300 dark:border-gray-700 text-gray-700 dark:text-gray-300 px-4 py-2 text-sm font-medium hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            Archive
          </button>
        )}

        {canReopen && (
          <button
            onClick={() => setShowReopenModal(true)}
            disabled={isLoading}
            className="inline-flex items-center gap-2 rounded-md bg-amber-600 text-white px-4 py-2 text-sm font-medium hover:bg-amber-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            Reopen Mistaken Closure
          </button>
        )}
      </div>

      {/* ABC Release Modal */}
      {showReleaseModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
          <div className="rounded-lg bg-white dark:bg-gray-900 p-6 max-w-md w-full mx-4 shadow-lg space-y-4">
            <h2 className="text-lg font-semibold text-gray-900 dark:text-white">Release Dog</h2>
            <p className="text-sm text-gray-600 dark:text-gray-400">The record will be locked. This cannot be undone here.</p>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
              Drop Back By
              <input value={dropBackBy} onChange={e => setDropBackBy(e.target.value)} className="mt-1 w-full rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 border-gray-200 dark:border-gray-800" />
            </label>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
              Vaccination Date
              <input type="date" value={vaccinationDate} onChange={e => setVaccinationDate(e.target.value)} className="mt-1 w-full rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 border-gray-200 dark:border-gray-800" />
            </label>
            <div className="flex gap-3 justify-end">
              <button onClick={() => setShowReleaseModal(false)} disabled={isLoading} className="rounded-md border px-4 py-2 text-sm font-medium text-gray-700 dark:text-gray-300 border-gray-200 dark:border-gray-800 disabled:opacity-50">Cancel</button>
              <button onClick={release} disabled={isLoading} className="rounded-md bg-blue-600 text-white px-4 py-2 text-sm font-medium hover:bg-blue-700 disabled:opacity-50">{isLoading ? 'Saving...' : 'Confirm Release'}</button>
            </div>
          </div>
        </div>
      )}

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

      {/* Administrator Archive Modal */}
      {showArchiveModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
          <div className="rounded-lg bg-white dark:bg-gray-900 p-6 max-w-md w-full mx-4 shadow-lg space-y-4">
            <h2 className="text-lg font-semibold text-gray-900 dark:text-white">Archive Record</h2>
            <p className="text-sm text-gray-600 dark:text-gray-400">
              Archiving removes the record from routine operations without deleting medical history. The reason is retained in the audit history.
            </p>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
              Archival reason *
              <textarea
                value={archiveReason}
                onChange={e => setArchiveReason(e.target.value)}
                rows={3}
                className="mt-1 w-full rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 border-gray-200 dark:border-gray-800"
                placeholder="Why should this record be archived?"
              />
            </label>
            <label className="flex items-start gap-2 text-sm text-gray-700 dark:text-gray-300">
              <input type="checkbox" checked={archiveConfirmed} onChange={e => setArchiveConfirmed(e.target.checked)} className="mt-1" />
              <span>I confirm that this record should be archived rather than deleted.</span>
            </label>
            <div className="flex gap-3 justify-end">
              <button
                onClick={() => {
                  setShowArchiveModal(false)
                  setArchiveReason('')
                  setArchiveConfirmed(false)
                }}
                disabled={isLoading}
                className="rounded-md border px-4 py-2 text-sm font-medium text-gray-700 dark:text-gray-300 border-gray-200 dark:border-gray-800 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                onClick={handleArchive}
                disabled={isLoading || archiveReason.trim().length < 5 || !archiveConfirmed}
                className="rounded-md bg-gray-800 text-white px-4 py-2 text-sm font-medium hover:bg-gray-900 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isLoading ? 'Archiving...' : 'Confirm Archive'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Administrator Reopen Modal */}
      {showReopenModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
          <div className="rounded-lg bg-white dark:bg-gray-900 p-6 max-w-md w-full mx-4 shadow-lg space-y-4">
            <h2 className="text-lg font-semibold text-gray-900 dark:text-white">Reopen Mistaken Closure</h2>
            <p className="text-sm text-gray-600 dark:text-gray-400">
              This corrects an administrative mistake. The original {dog.status} details remain preserved in the audit history.
            </p>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
              Correction reason *
              <textarea
                value={reopenReason}
                onChange={e => setReopenReason(e.target.value)}
                rows={3}
                className="mt-1 w-full rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 border-gray-200 dark:border-gray-800"
                placeholder="Why was this closure mistaken?"
              />
            </label>
            <label className="flex items-start gap-2 text-sm text-gray-700 dark:text-gray-300">
              <input type="checkbox" checked={reopenConfirmed} onChange={e => setReopenConfirmed(e.target.checked)} className="mt-1" />
              <span>I confirm that this case was closed by mistake and should become active again.</span>
            </label>
            <div className="flex gap-3 justify-end">
              <button
                onClick={() => {
                  setShowReopenModal(false)
                  setReopenReason('')
                  setReopenConfirmed(false)
                }}
                disabled={isLoading}
                className="rounded-md border px-4 py-2 text-sm font-medium text-gray-700 dark:text-gray-300 border-gray-200 dark:border-gray-800 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                onClick={handleReopen}
                disabled={isLoading || reopenReason.trim().length < 5 || !reopenConfirmed}
                className="rounded-md bg-amber-600 text-white px-4 py-2 text-sm font-medium hover:bg-amber-700 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isLoading ? 'Reopening...' : 'Confirm Reopen'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
