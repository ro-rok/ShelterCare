'use client'

import { useState, useEffect } from 'react'

interface StatsData {
  ipdOpdActive: number
  abcActive: number
  totalActive: number
}

interface DashboardStatsProps {
  onFilterIPD?: () => void
  onFilterABC?: () => void
  activeTab?: 'ipd-opd' | 'abc'
}

export default function DashboardStats({ onFilterIPD, onFilterABC, activeTab }: DashboardStatsProps) {
  const [stats, setStats] = useState<StatsData | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Fetch stats from API
  const fetchStats = async () => {
    try {
      setIsLoading(true)
      setError(null)
      const params = new URLSearchParams()
      if (activeTab) {
        params.set('caseType', activeTab)
      }
      params.set('status', 'active')
      
      const url = `/api/dogs/stats?${params.toString()}`
      console.log('Fetching stats from:', url)
      
      const response = await fetch(url, {
        cache: 'no-store'
      })
      
      console.log('Response status:', response.status)
      
      if (!response.ok) {
        throw new Error('Failed to fetch stats')
      }
      
      const data: StatsData = await response.json()
      console.log('Stats data received:', data)
      setStats(data)
    } catch (err) {
      console.error('Error fetching stats:', err)
      setError(err instanceof Error ? err.message : 'Failed to load statistics')
      setStats(null)
    } finally {
      setIsLoading(false)
    }
  }

  // Initial fetch on mount
  useEffect(() => {
    fetchStats()
  }, [])

  // Refresh stats when tab changes
  useEffect(() => {
    fetchStats()
  }, [activeTab])

  // Set up polling for real-time updates (1 minute)
  useEffect(() => {
    const pollInterval = setInterval(() => {
      fetchStats()
    }, 60000) // 60 seconds

    return () => clearInterval(pollInterval)
  }, [])

  // Handle IPD/OPD card click
  const handleIPDOPDClick = () => {
    if (onFilterIPD) {
      onFilterIPD()
    }
  }

  // Handle ABC card click
  const handleABCClick = () => {
    if (onFilterABC) {
      onFilterABC()
    }
  }

  // Loading state
  if (isLoading) {
    return (
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 mb-6">
        {/* IPD/OPD Loading Skeleton */}
        <div className="rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-6 animate-pulse">
          <div className="h-4 bg-gray-200 dark:bg-gray-800 rounded w-24 mb-4"></div>
          <div className="h-8 bg-gray-200 dark:bg-gray-800 rounded w-16"></div>
        </div>

        {/* ABC Loading Skeleton */}
        <div className="rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-6 animate-pulse">
          <div className="h-4 bg-gray-200 dark:bg-gray-800 rounded w-24 mb-4"></div>
          <div className="h-8 bg-gray-200 dark:bg-gray-800 rounded w-16"></div>
        </div>
      </div>
    )
  }

  // Error state
  if (error || !stats) {
    return (
      <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-900/20 p-4 mb-6">
        <p className="text-sm text-red-700 dark:text-red-400">
          {error || 'Failed to load statistics'}
        </p>
      </div>
    )
  }

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 mb-6">
      {/* IPD/OPD Card */}
      <button
        onClick={handleIPDOPDClick}
        className="rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-6 hover:shadow-md dark:hover:shadow-lg hover:border-blue-300 dark:hover:border-blue-700 transition-all cursor-pointer group"
      >
        <div className="flex items-start justify-between">
          <div className="flex-1">
            <p className="text-sm font-medium text-gray-600 dark:text-gray-400 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
              IPD/OPD Active
            </p>
            <p className="text-3xl font-bold text-gray-900 dark:text-gray-100 mt-2">
              {stats.ipdOpdActive}
            </p>
            <p className="text-xs text-gray-500 dark:text-gray-500 mt-2">
              Click to filter
            </p>
          </div>
          <div className="flex-shrink-0">
            <svg
              className="w-8 h-8 text-blue-500 opacity-20 group-hover:opacity-40 transition-opacity"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M19 14l-7 7m0 0l-7-7m7 7V3"
              />
            </svg>
          </div>
        </div>
      </button>

      {/* ABC Card */}
      <button
        onClick={handleABCClick}
        className="rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-6 hover:shadow-md dark:hover:shadow-lg hover:border-green-300 dark:hover:border-green-700 transition-all cursor-pointer group"
      >
        <div className="flex items-start justify-between">
          <div className="flex-1">
            <p className="text-sm font-medium text-gray-600 dark:text-gray-400 group-hover:text-green-600 dark:group-hover:text-green-400 transition-colors">
              ABC Active
            </p>
            <p className="text-3xl font-bold text-gray-900 dark:text-gray-100 mt-2">
              {stats.abcActive}
            </p>
            <p className="text-xs text-gray-500 dark:text-gray-500 mt-2">
              Click to filter
            </p>
          </div>
          <div className="flex-shrink-0">
            <svg
              className="w-8 h-8 text-green-500 opacity-20 group-hover:opacity-40 transition-opacity"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M19 14l-7 7m0 0l-7-7m7 7V3"
              />
            </svg>
          </div>
        </div>
      </button>

      {/* Total Active (Info Card) */}
      <div className="rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-800/50 p-6 sm:col-span-2">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm font-medium text-gray-600 dark:text-gray-400">
              Total Active Dogs
            </p>
            <p className="text-2xl font-bold text-gray-900 dark:text-gray-100 mt-1">
              {stats.totalActive}
            </p>
          </div>
          <div className="text-right text-xs text-gray-500 dark:text-gray-500">
            <p>{stats.ipdOpdActive} IPD/OPD</p>
            <p>{stats.abcActive} ABC</p>
          </div>
        </div>
      </div>
    </div>
  )
}
