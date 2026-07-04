'use client'
import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import FilterBar, { type Filters } from '@/components/FilterBar'
import DogCard from '@/components/DogCard'
import DogTable from '@/components/DogTable'
import { DogCardSkeleton, TableSkeleton } from '@/components/SkeletonLoader'
import toast from 'react-hot-toast'
import AnalyticsBar from '@/components/AnalyticsBar'
import ExportCSVButton from '@/components/ExportCSVButton'
import DashboardStats from '@/components/DashboardStats'
import type { DogDocument } from '@/models/Dog'

type ApiList = { items: DogDocument[], total: number, page: number, pages: number }

export default function DogsPage() {
  const router = useRouter()
  const [activeTab, setActiveTab] = useState<'ipd-opd' | 'abc'>('ipd-opd')
  const [view, setView] = useState<'card'|'table'>('card')
  const [filters, setFilters] = useState<Filters>({ status: 'active' })
  const [page, setPage] = useState(1)
  const [data, setData] = useState<ApiList | null>(null)
  const [loading, setLoading] = useState(false)

  const queryString = useMemo(() => {
    const p = new URLSearchParams()
    Object.entries(filters).forEach(([k,v]) => { if (v) p.set(k,String(v)) })
    // Add caseType filter based on active tab
    p.set('caseType', activeTab)
    p.set('sort', 'severity:desc,admissionDate:desc')
    p.set('page', String(page))
    p.set('limit', '12')
    return p.toString()
  }, [filters, page, activeTab])

  useEffect(() => {
    const load = async () => {
      setLoading(true)
      try {
        const res = await fetch(`/api/dogs?${queryString}`)
        const json = await res.json()
        if (!res.ok) throw new Error(json.message || 'Failed to load')
        setData(json)
      } catch (e: unknown) {
        const error = e as Error
        toast.error(error.message || 'Error')
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [queryString])

  const refreshData = async () => {
    const after = await fetch(`/api/dogs?${queryString}`)
    const json = await after.json()
    setData(json)
  }

  const remove = async (id: string) => {
    if (!confirm('Delete this record?')) return
    const res = await fetch(`/api/dogs/${id}`, { method: 'DELETE' })
    const json = await res.json()
    if (!res.ok) return toast.error(json.message || 'Delete failed')
    toast.success('Deleted')
    await refreshData()
  }

  // Handle filter from dashboard stats
  const handleFilterIPD = () => {
    setActiveTab('ipd-opd')
    setPage(1)
    setFilters({ status: 'active' })
  }

  const handleFilterABC = () => {
    setActiveTab('abc')
    setPage(1)
    setFilters({ status: 'active' })
  }

  // Check if any filters are active (beyond default status filter)
  const hasActiveFilters = Object.entries(filters).some(([key, value]) => {
    if (key === 'status' && value === 'active') return false // default filter
    return value !== undefined && value !== ''
  })

  return (
    <main className="mx-auto max-w-6xl p-6 space-y-6 page-transition">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-semibold">Dogs</h1>
          {hasActiveFilters && (
            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-400">
              <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M3 3a1 1 0 011-1h12a1 1 0 011 1v2a1 1 0 01-.293.707L13 9.414V17a1 1 0 01-1.447.894l-4-2A1 1 0 007 15V9.414L3.293 5.707A1 1 0 013 5V3z" clipRule="evenodd" />
              </svg>
              Filters Active
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <select value={view} onChange={e => setView(e.target.value as 'card'|'table')} className="rounded-md border px-2 py-1 text-sm border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100">
            <option value="card">Card View</option>
            <option value="table">Table View</option>
          </select>
        </div>
      </div>

      {/* Dashboard Stats */}
      <DashboardStats onFilterIPD={handleFilterIPD} onFilterABC={handleFilterABC} activeTab={activeTab} />

      {/* Tab Navigation */}
      <div className="border-b border-gray-200 dark:border-gray-800">
        <nav className="flex gap-1">
          <button
            onClick={() => { setActiveTab('ipd-opd'); setPage(1) }}
            className={`px-4 py-2 text-sm font-medium rounded-t-lg transition-colors ${
              activeTab === 'ipd-opd'
                ? 'bg-blue-600 text-white'
                : 'text-gray-600 hover:text-gray-900 hover:bg-gray-100 dark:text-gray-300 dark:hover:text-gray-100'
            }`}
          >
            IPD/OPD
          </button>
          <button
            onClick={() => { setActiveTab('abc'); setPage(1) }}
            className={`px-4 py-2 text-sm font-medium rounded-t-lg transition-colors ${
              activeTab === 'abc'
                ? 'bg-blue-600 text-white'
                : 'text-gray-600 hover:text-gray-900 hover:bg-gray-100 dark:text-gray-300 dark:hover:text-gray-100'
            }`}
          >
            ABC Programme
          </button>
        </nav>
      </div>

      <AnalyticsBar activeTab={activeTab} />

      <FilterBar value={filters} onChange={(v)=>{ setFilters(v); setPage(1) }} caseType={activeTab} />

      {loading ? (
        view === 'card' ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3">
            {Array.from({ length: 6 }).map((_,i) => (
              <DogCardSkeleton key={i} />
            ))}
          </div>
        ) : (
          <TableSkeleton />
        )
      ) : data ? (
        <>
          {view === 'card' ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3">
              {data.items.map((d) => (
                <DogCard key={String(d._id)} dog={d} onView={() => {}} onEdit={() => {}} onDelete={() => remove(String(d._id))} />
              ))}
            </div>
          ) : (
            <DogTable items={data.items} onView={(id) => router.push(`/dogs/${id}`)} onEdit={(id) => router.push(`/dogs/${id}`)} onDelete={remove} caseType={activeTab} />
          )}

          <div className="mt-4 flex items-center justify-between text-sm">
            <div className="flex items-center gap-3">
              <div>Total: {data.total}</div>
              <ExportCSVButton rows={data.items} />
            </div>
            <div className="flex items-center gap-2">
              <button disabled={page<=1} onClick={()=> setPage(p=>p-1)} className="rounded-md border px-2 py-1 disabled:opacity-50 border-gray-200 dark:border-gray-800">Prev</button>
              <span>Page {data.page} / {data.pages}</span>
              <button disabled={page>=data.pages} onClick={()=> setPage(p=>p+1)} className="rounded-md border px-2 py-1 disabled:opacity-50 border-gray-200 dark:border-gray-800">Next</button>
            </div>
          </div>
        </>
      ) : null}
    </main>
  )
}


