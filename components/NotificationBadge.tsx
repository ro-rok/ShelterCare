'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import { useRouter } from 'next/navigation'

interface PendingDog {
  _id: string
  name: string
  tokenNumber?: string
  caseType: string
  admissionDate: Date
  missingCount: number
}

interface PendingTreatmentsResponse {
  count: number
  dogs: PendingDog[]
}

export default function NotificationBadge() {
  const [count, setCount] = useState(0)
  const [isOpen, setIsOpen] = useState(false)
  const [dogs, setDogs] = useState<PendingDog[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const dropdownRef = useRef<HTMLDivElement>(null)
  const router = useRouter()

  // Fetch pending treatments
  const fetchPendingTreatments = useCallback(async () => {
    try {
      const response = await fetch('/api/dogs/pending-treatments', {
        cache: 'no-store'
      })
      if (!response.ok) {
        // Signed out or unavailable: show no badge.
        setCount(0)
        setDogs([])
        return
      }
      const data: PendingTreatmentsResponse = await response.json()
      setCount(data.count)
      setDogs(data.dogs)
    } catch (error) {
      console.error('Failed to fetch pending treatments:', error)
      setCount(0)
      setDogs([])
    }
  }, [])

  // Initial fetch on mount
  useEffect(() => {
    fetchPendingTreatments()
  }, [fetchPendingTreatments])

  // Poll every 30 seconds while the tab is visible; hidden tabs do not poll, and the
  // count refreshes as soon as the tab becomes visible again.
  useEffect(() => {
    const pollInterval = setInterval(() => {
      if (!document.hidden) fetchPendingTreatments()
    }, 30000)
    const onVisible = () => {
      if (!document.hidden) fetchPendingTreatments()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(pollInterval)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [fetchPendingTreatments])

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false)
      }
    }

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside)
      return () => document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [isOpen])

  // Handle badge click to toggle dropdown
  const handleBadgeClick = async () => {
    if (!isOpen) {
      setIsLoading(true)
      await fetchPendingTreatments()
      setIsLoading(false)
    }
    setIsOpen(!isOpen)
  }

  // Handle dog item click to navigate to dog view
  const handleDogClick = (dogId: string) => {
    router.push(`/dogs/${dogId}`)
    setIsOpen(false)
  }

  // Format dog display name with case type
  const getDogDisplayName = (dog: PendingDog): string => {
    const caseTypeLabel = dog.caseType === 'abc' ? 'ABC' : 'IPD/OPD'
    if (dog.caseType === 'abc') {
      return `${dog.tokenNumber || dog.name || 'Unknown'} (${caseTypeLabel})`
    }
    return `${dog.name || 'Unknown'} (${caseTypeLabel})`
  }

  // Don't render if no pending treatments
  if (count === 0) {
    return null
  }

  return (
    <div className="relative" ref={dropdownRef}>
      {/* Badge Button */}
      <button
        onClick={handleBadgeClick}
        className="relative inline-flex items-center justify-center w-10 h-10 rounded-full bg-red-100 dark:bg-red-900/30 hover:bg-red-200 dark:hover:bg-red-900/50 transition-colors"
        aria-label={`${count} dogs with missing treatments`}
        title={`${count} dog${count !== 1 ? 's' : ''} with missing treatment${count !== 1 ? 's' : ''}`}
      >
        {/* Bell Icon */}
        <svg
          className="w-5 h-5 text-red-600 dark:text-red-400"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
          />
        </svg>

        {/* Count Badge */}
        <span className="absolute top-0 right-0 inline-flex items-center justify-center px-2 py-1 text-xs font-bold leading-none text-white transform translate-x-1/2 -translate-y-1/2 bg-red-600 dark:bg-red-500 rounded-full">
          {count}
        </span>
      </button>

      {/* Dropdown Menu */}
      {isOpen && (
        <div className="absolute right-0 mt-2 w-80 rounded-lg border bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-800 shadow-lg z-50 overflow-hidden">
          {/* Header */}
          <div className="px-4 py-3 border-b border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-800">
            <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">
              Missing Treatments
            </h3>
            <p className="text-xs text-gray-600 dark:text-gray-400 mt-1">
              {count} dog{count !== 1 ? 's' : ''} need treatment entries for today
            </p>
          </div>

          {/* Loading State */}
          {isLoading && (
            <div className="px-4 py-8 flex items-center justify-center">
              <div className="animate-spin">
                <svg
                  className="w-5 h-5 text-gray-400"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
                  />
                </svg>
              </div>
            </div>
          )}

          {/* Dogs List */}
          {!isLoading && dogs.length > 0 && (
            <div className="max-h-96 overflow-y-auto">
              {dogs.map((dog) => (
                <button
                  key={dog._id}
                  onClick={() => handleDogClick(dog._id)}
                  className="w-full px-4 py-3 text-left hover:bg-gray-50 dark:hover:bg-gray-800 border-b border-gray-100 dark:border-gray-800 last:border-b-0 transition-colors"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-gray-900 dark:text-gray-100 truncate">
                        {getDogDisplayName(dog)}
                      </p>
                      <p className="text-xs text-gray-600 dark:text-gray-400 mt-1">
                        Admitted: {new Date(dog.admissionDate).toLocaleDateString()}
                      </p>
                      {dog.missingCount > 0 && (
                        <p className="text-xs text-red-600 dark:text-red-400 mt-1">
                          Missing {dog.missingCount} treatment{dog.missingCount !== 1 ? 's' : ''}
                        </p>
                      )}
                    </div>
                    <svg
                      className="w-4 h-4 text-gray-400 flex-shrink-0 mt-1"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M9 5l7 7-7 7"
                      />
                    </svg>
                  </div>
                </button>
              ))}
            </div>
          )}

          {/* Empty State */}
          {!isLoading && dogs.length === 0 && (
            <div className="px-4 py-8 text-center">
              <svg
                className="w-8 h-8 text-gray-400 mx-auto mb-2"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
                />
              </svg>
              <p className="text-sm text-gray-600 dark:text-gray-400">
                All treatments are up to date!
              </p>
            </div>
          )}

          {/* Footer */}
          <div className="px-4 py-2 border-t border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-800">
            <button
              onClick={() => setIsOpen(false)}
              className="w-full text-xs text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-100 py-1 transition-colors"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
