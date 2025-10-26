'use client'
import { useEffect, useMemo, useState } from 'react'
import FilterBar, { type Filters } from '@/components/FilterBar'
import DogCard from '@/components/DogCard'
import DogTable from '@/components/DogTable'
import Modal from '@/components/Modal'
import EditDogForm from '@/components/EditDogForm'
import { DogCardSkeleton, TableSkeleton } from '@/components/SkeletonLoader'
import toast from 'react-hot-toast'
import AnalyticsBar from '@/components/AnalyticsBar'
import ExportCSVButton from '@/components/ExportCSVButton'
import Image from 'next/image'
import type { DogDocument } from '@/models/Dog'

type ApiList = { items: DogDocument[], total: number, page: number, pages: number }

export default function DogsPage() {
  const [activeTab, setActiveTab] = useState<'ipd-opd' | 'abc'>('ipd-opd')
  const [view, setView] = useState<'card'|'table'>('card')
  const [filters, setFilters] = useState<Filters>({ status: 'active' })
  const [page, setPage] = useState(1)
  const [data, setData] = useState<ApiList | null>(null)
  const [loading, setLoading] = useState(false)
  const [selected, setSelected] = useState<DogDocument | null>(null)
  const [mode, setMode] = useState<'view'|'edit'>('view')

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

  return (
    <main className="mx-auto max-w-6xl p-6 space-y-6 page-transition">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Dogs</h1>
        <div className="flex items-center gap-2">
          <select value={view} onChange={e => setView(e.target.value as 'card'|'table')} className="rounded-md border px-2 py-1 text-sm border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100">
            <option value="card">Card View</option>
            <option value="table">Table View</option>
          </select>
        </div>
      </div>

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

      <AnalyticsBar />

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
                <DogCard key={String(d._id)} dog={d} onView={() => { setSelected(d); setMode('view') }} onEdit={() => { setSelected(d); setMode('edit') }} onDelete={() => remove(String(d._id))} />
              ))}
            </div>
          ) : (
            <DogTable items={data.items} onView={(id)=> { const d = data.items.find(x=>x._id===id); if (d) { setSelected(d); setMode('view') } }} onEdit={(id)=> { const d = data.items.find(x=>x._id===id); if (d) { setSelected(d); setMode('edit') } }} onDelete={remove} caseType={activeTab} />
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

      <Modal open={!!selected} onClose={()=> setSelected(null)} title={selected?.name}>
        {selected ? (
          mode === 'edit' ? (
            <EditDogForm 
              dog={selected} 
              onSaved={async (updatedDog) => {
                setSelected(updatedDog)
                await refreshData()
              }}
              onClose={() => setSelected(null)}
            />
          ) : (
            <div className="space-y-3 text-sm">
              <div><span className="text-gray-500">Severity:</span> {selected.severity}</div>
              <div><span className="text-gray-500">Conditions:</span> {(selected.generalCondition||[]).join(', ')}</div>
              <div><span className="text-gray-500">Remarks:</span> {selected.remarks || '—'}</div>
              {selected.prescriptionImages && selected.prescriptionImages.length > 0 ? (
                <div>
                  <div className="text-gray-500 mb-1">Prescription Images</div>
                  <div className="grid grid-cols-2 gap-2">
                    {selected.prescriptionImages.map((url: string, i: number) => (
                      <Image key={i} src={url} alt={`Prescription ${i+1}`} width={400} height={160} className="w-full h-40 object-contain bg-gray-50 dark:bg-gray-800 rounded border border-gray-200 dark:border-gray-800" />
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          )
        ) : null}
      </Modal>
    </main>
  )
}


