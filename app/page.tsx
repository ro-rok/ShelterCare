'use client'
import { useEffect, useMemo, useState } from 'react'
import FilterBar, { type Filters } from '@/components/FilterBar'
import DogCard from '@/components/DogCard'
import DogTable from '@/components/DogTable'
import Modal from '@/components/Modal'
import EditDogForm from '@/components/EditDogForm'
import AnalyticsBar from '@/components/AnalyticsBar'
import ExportCSVButton from '@/components/ExportCSVButton'
import toast from 'react-hot-toast'
import AuthGuard from '@/components/AuthGuard'

type ApiList = { items: any[], total: number, page: number, pages: number }

export default function HomePage() {
  const [mounted, setMounted] = useState(false)
  const [view, setView] = useState<'card'|'table'>('card')
  const [filters, setFilters] = useState<Filters>({ status: 'active' as any })
  const [sort, setSort] = useState('severity:desc,admissionDate:desc')
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(12)
  const [data, setData] = useState<ApiList | null>(null)
  const [loading, setLoading] = useState(false)
  const [selected, setSelected] = useState<any | null>(null)
  const [mode, setMode] = useState<'view'|'edit'>('view')

  useEffect(() => {
    setMounted(true)
  }, [])

  const queryString = useMemo(() => {
    const p = new URLSearchParams()
    Object.entries(filters).forEach(([k,v]) => { if (v) p.set(k,String(v)) })
    p.set('sort', sort)
    p.set('page', String(page))
    p.set('limit', String(limit))
    return p.toString()
  }, [filters, sort, page, limit])

  useEffect(() => {
    const load = async () => {
      setLoading(true)
      try {
        const res = await fetch(`/api/dogs?${queryString}`)
        const json = await res.json()
        if (!res.ok) throw new Error(json.message || 'Failed to load')
        setData(json)
      } catch (e: any) {
        toast.error(e.message || 'Error')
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

  if (!mounted) {
    return (
      <main className="mx-auto max-w-6xl p-6 flex items-center justify-center min-h-screen">
        <div className="flex flex-col items-center gap-4">
          <div className="w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full animate-spin"></div>
          <p className="text-gray-600 dark:text-gray-400">Loading dashboard...</p>
        </div>
      </main>
    )
  }

  return (
    <main className="mx-auto max-w-6xl p-6 space-y-6 page-transition">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-gray-900 dark:text-gray-100 mb-2">
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-primary-600 to-primary-800">ShelterCare</span> Dashboard
          </h1>
          <p className="text-gray-600 dark:text-gray-300">Manage dog admissions and medical records</p>
        </div>
        <AuthGuard allowAnonymous>
          <div className="flex items-center gap-3">
            <select value={view} onChange={e => setView(e.target.value as any)} className="rounded-md border bg-transparent px-3 py-2 text-sm border-gray-200 dark:border-gray-800">
              <option value="card">Card View</option>
              <option value="table">Table View</option>
            </select>
            <a href="/admit" className="hidden sm:inline-flex rounded-md bg-primary-600 px-4 py-2 text-sm font-medium text-white hover:bg-primary-700 transition-colors">
              New Admission
            </a>
          </div>
        </AuthGuard>
      </div>

      <AnalyticsBar />

      <FilterBar value={filters} onChange={(v)=>{ setFilters(v); setPage(1) }} />

      {loading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3">
          {Array.from({ length: 6 }).map((_,i) => (
            <div key={i} className="h-80 shimmer rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900" />
          ))}
        </div>
      ) : data ? (
        <>
          {view === 'card' ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3">
              {data.items.map((d) => (
                <DogCard key={d._id} dog={d} onView={() => { setSelected(d); setMode('view') }} onEdit={() => { setSelected(d); setMode('edit') }} onDelete={() => remove(d._id)} />
              ))}
            </div>
          ) : (
            <DogTable items={data.items} onView={(id)=> { const d = data.items.find(x=>x._id===id); if (d) { setSelected(d); setMode('view') } }} onEdit={(id)=> { const d = data.items.find(x=>x._id===id); if (d) { setSelected(d); setMode('edit') } }} onDelete={remove} />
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
                // Update the selected dog with fresh data and refresh the list
                setSelected(updatedDog)
                await refreshData()
              }}
              onClose={() => setSelected(null)}
            />
          ) : (
            <div className="space-y-6">
              {selected.photos && selected.photos.length > 0 && (
                <div>
                  <h3 className="text-lg font-semibold mb-3">Photos</h3>
                  <div className="grid grid-cols-2 gap-3">
                    {selected.photos.slice(0, 4).map((photo: string, index: number) => (
                      <img key={index} src={photo} alt={`${selected.name} photo ${index + 1}`} className="w-full h-32 object-cover rounded-lg border border-gray-200 dark:border-gray-800" />
                    ))}
                  </div>
                </div>
              )}
              {selected.prescriptionImages && selected.prescriptionImages.length > 0 && (
                <div>
                  <h3 className="text-lg font-semibold mb-3">Prescription Images</h3>
                  <div className="grid grid-cols-2 gap-3">
                    {selected.prescriptionImages.map((url: string, i: number) => (
                      <img key={i} src={url} alt={`Prescription ${i+1}`} className="w-full h-64 object-contain bg-gray-50 dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-800" />
                    ))}
                  </div>
                </div>
              )}
              {selected.bloodTest?.reports && selected.bloodTest.reports.length > 0 && (
                <div>
                  <h3 className="text-lg font-semibold mb-3">Blood Test Reports</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {selected.bloodTest.reports.map((r: any, index: number) => (
                      <div key={index} className="border rounded-lg overflow-hidden border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-800">
                        <div className="p-3">
                          <div className="flex items-center gap-2 mb-2">
                            <svg className="w-5 h-5 text-red-500" fill="currentColor" viewBox="0 0 20 20">
                              <path fillRule="evenodd" d="M4 4a2 2 0 012-2h4.586A2 2 0 0112 2.586L15.414 6A2 2 0 0116 7.414V16a2 2 0 01-2 2H6a2 2 0 01-2-2V4zm2 6a1 1 0 011-1h6a1 1 0 110 2H7a1 1 0 01-1-1zm1 3a1 1 0 100 2h6a1 1 0 100-2H7z" clipRule="evenodd" />
                            </svg>
                            <span className="text-sm font-medium text-gray-700 dark:text-gray-300">{r.filename || `Blood Report ${index+1}`}</span>
                          </div>
                          <div className="text-xs text-gray-500 mb-2">
                            Uploaded: {r.uploadedAt ? new Date(r.uploadedAt).toLocaleDateString() : 'Unknown'}
                          </div>
                          <a href={r.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 px-3 py-2 text-sm bg-blue-600 text-white rounded-md hover:bg-blue-700 transition-colors">
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                            </svg>
                            View/Download
                          </a>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              <div className="grid grid-cols-2 gap-4 text-sm">
                <div><span className="font-medium">Severity:</span> {selected.severity}</div>
                <div><span className="font-medium">Age:</span> {selected.age || '—'}</div>
                <div><span className="font-medium">Gender:</span> {selected.gender ? selected.gender.charAt(0).toUpperCase() + selected.gender.slice(1) : '—'}</div>
                <div><span className="font-medium">Pickup:</span> {selected.pickupLocality || '—'}</div>
                <div><span className="font-medium">Reporter:</span> {selected.reporter?.name || '—'}</div>
                <div><span className="font-medium">Contact:</span> {selected.reporter?.contact || '—'}</div>
              </div>
              {selected.generalCondition && selected.generalCondition.length > 0 && (
                <div>
                  <h3 className="text-lg font-semibold mb-2">Conditions</h3>
                  <div className="flex flex-wrap gap-2">
                    {selected.generalCondition.map((condition: string) => (
                      <span key={condition} className="px-3 py-1 bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 rounded-full text-sm">
                        {condition}
                      </span>
                    ))}
                  </div>
                </div>
              )}
              {selected.remarks && (
                <div>
                  <h3 className="text-lg font-semibold mb-2">Remarks</h3>
                  <p className="text-gray-600 dark:text-gray-300">{selected.remarks}</p>
                </div>
              )}
            </div>
          )
        ) : null}
      </Modal>
      <AuthGuard allowAnonymous>
        <a href="/admit" className="sm:hidden fixed bottom-5 right-5 h-12 w-12 rounded-full bg-primary-600 text-white shadow-lg flex items-center justify-center text-2xl">+</a>
      </AuthGuard>
    </main>
  )
}