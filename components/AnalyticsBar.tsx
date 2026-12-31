'use client'
import { useEffect, useState } from 'react'

interface AnalyticsBarProps {
  activeTab?: 'ipd-opd' | 'abc'
}

export default function AnalyticsBar({ activeTab = 'ipd-opd' }: AnalyticsBarProps) {
  const [stats, setStats] = useState<{ total: number, severe: number, recovered: number, abcSuccess?: number, ipdOpdActive?: number, abcActive?: number } | null>(null)
  const [loading, setLoading] = useState(true)
  
  useEffect(() => {
    const load = async () => {
      try {
        setLoading(true)
        const r = await fetch('/api/dogs/stats')
        if (!r.ok) return setStats(null)
        setStats(await r.json())
      } catch (e) {
        console.error('Failed to load stats:', e)
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [activeTab || 'ipd-opd'])

  const cards = [
    {
      key: 'IPD/OPD Active',
      value: stats?.ipdOpdActive ?? 0,
      icon: '🐕',
      color: 'from-blue-500 to-blue-600',
      bgColor: 'bg-blue-50 dark:bg-blue-900/20',
      textColor: 'text-blue-600 dark:text-blue-400'
    },
    {
      key: 'ABC Active',
      value: stats?.abcActive ?? 0,
      icon: '🐾',
      color: 'from-purple-500 to-purple-600',
      bgColor: 'bg-purple-50 dark:bg-purple-900/20',
      textColor: 'text-purple-600 dark:text-purple-400'
    },
    {
      key: 'Severe Cases',
      value: stats?.severe ?? 0,
      icon: '⚠️',
      color: 'from-red-500 to-red-600',
      bgColor: 'bg-red-50 dark:bg-red-900/20',
      textColor: 'text-red-600 dark:text-red-400'
    },
    {
      key: 'Recovered',
      value: stats?.recovered ?? 0,
      icon: '✅',
      color: 'from-green-500 to-green-600',
      bgColor: 'bg-green-50 dark:bg-green-900/20',
      textColor: 'text-green-600 dark:text-green-400'
    },
    {
      key: 'ABC Success',
      value: stats?.abcSuccess ?? 0,
      icon: '🎉',
      color: 'from-yellow-500 to-yellow-600',
      bgColor: 'bg-yellow-50 dark:bg-yellow-900/20',
      textColor: 'text-yellow-600 dark:text-yellow-400'
    }
  ]

  return (
    <div className="grid grid-cols-4 gap-2 sm:grid-cols-2 lg:grid-cols-4">
      {cards.map((card, index) => (
        <div
          key={card.key}
          className={`relative overflow-hidden rounded-lg sm:rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 shadow-sm hover:shadow-md transition-all duration-300 hover:-translate-y-1 ${loading ? 'animate-pulse' : ''}`}
          style={{ animationDelay: `${index * 100}ms` }}
        >
          <div className={`absolute inset-0 bg-gradient-to-r ${card.color} opacity-5`} />
          <div className="relative p-2 sm:p-4">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-[10px] sm:text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide truncate max-w-[64px] sm:max-w-none">
                  {card.key}
                </div>
                <div className={`text-xl sm:text-3xl font-bold ${card.textColor} mt-0.5 sm:mt-1`}>
                  {loading ? '—' : card.value}
                </div>
              </div>
              <div className={`w-8 h-8 sm:w-12 sm:h-12 rounded-md sm:rounded-lg ${card.bgColor} flex items-center justify-center text-lg sm:text-2xl`}>
                {card.icon}
              </div>
            </div>
            {!loading && (
              <div className="hidden sm:block mt-3 text-xs text-gray-500 dark:text-gray-400">
                {card.key === 'IPD/OPD Active' && 'Active admissions'}
                {card.key === 'ABC Active' && 'Active cases'}
                {card.key === 'Severe Cases' && 'High priority cases'}
                {card.key === 'Recovered' && 'Successfully released'}
                {card.key === 'ABC Success' && 'Released ABC cases'}
              </div>
            )}
          </div>
        </div>
      ))}
    </div>
  )
}


