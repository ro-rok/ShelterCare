'use client'
import { useEffect, useMemo, useState } from 'react'
import FilterBar, { type Filters } from '@/components/FilterBar'
import DogCard from '@/components/DogCard'
import DogTable from '@/components/DogTable'
import Modal from '@/components/Modal'
import EditDogForm from '@/components/EditDogForm'
import AnalyticsBar from '@/components/AnalyticsBar'
import ExportCSVButton from '@/components/ExportCSVButton'
import { DogCardSkeleton, TableSkeleton } from '@/components/SkeletonLoader'
import toast from 'react-hot-toast'
import AuthGuard from '@/components/AuthGuard'
import PhotoViewer from '@/components/PhotoViewer'
import Image from 'next/image'
import type { DogDocument } from '@/models/Dog'
import { productionDataAdapter, type CaseListPage } from '@/lib/client/productionAdapter'
import { documentContentPath } from '@/lib/documents/references'

type ApiList = CaseListPage

export default function HomePage() {
  const [mounted, setMounted] = useState(false)
  const [activeTab, setActiveTab] = useState<'ipd-opd' | 'abc'>('ipd-opd')
  const [view, setView] = useState<'card'|'table'>('card')
  const [filters, setFilters] = useState<Filters>({ status: 'active' })
  const [page, setPage] = useState(1)
  const [data, setData] = useState<ApiList | null>(null)
  const [loading, setLoading] = useState(false)
  const [selected, setSelected] = useState<DogDocument | null>(null)
  const [mode, setMode] = useState<'view'|'edit'>('view')
  const [viewingPhotos, setViewingPhotos] = useState<{ images: string[], initialIndex: number } | null>(null)

  useEffect(() => {
    setMounted(true)
  }, [])

  const queryString = useMemo(() => {
    const p = new URLSearchParams()
    Object.entries(filters).forEach(([k,v]) => { if (v) p.set(k,String(v)) })
    // Filter by active tab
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
        setData(await productionDataAdapter.listCases(queryString))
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
    setData(await productionDataAdapter.listCases(queryString))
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
            <span className="text-primary-600 dark:text-primary-400 font-bold">ShelterCare</span> Dashboard
          </h1>
          <p className="text-gray-600 dark:text-gray-300">Manage dog admissions and medical records</p>
        </div>
        <AuthGuard allowAnonymous>
          <div className="flex items-center gap-3">
            <select value={view} onChange={e => setView(e.target.value as 'card'|'table')} className="rounded-md border px-3 py-2 text-sm border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100">
              <option value="card">Card View</option>
              <option value="table">Table View</option>
            </select>
            <a href="/admit" className="hidden sm:inline-flex rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 transition-colors">
              New Admission
            </a>
          </div>
        </AuthGuard>
      </div>

      <AnalyticsBar />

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
                <DogCard key={String(d._id)} dog={d} onView={() => { setSelected(d); setMode('view') }} onEdit={() => { setSelected(d); setMode('edit') }} onDelete={() => {}} />
              ))}
            </div>
          ) : (
            <DogTable items={data.items} onView={(id)=> { const d = data.items.find(x=>String(x._id)===id); if (d) { setSelected(d); setMode('view') } }} onEdit={(id)=> { const d = data.items.find(x=>String(x._id)===id); if (d) { setSelected(d); setMode('edit') } }} onDelete={() => {}} caseType={activeTab} />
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
                    {selected.photos.map((photo: string, index: number) => (
                      <div key={index} onClick={() => setViewingPhotos({ images: selected.photos || [], initialIndex: index })} className="cursor-pointer hover:opacity-80 transition-opacity">
                        <Image src={documentContentPath(photo)} unoptimized alt={`${selected.name} photo ${index + 1}`} width={200} height={200} className="w-full h-48 object-cover rounded-lg border border-gray-200 dark:border-gray-800" />
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {selected.prescriptionImages && selected.prescriptionImages.length > 0 && (
                <div>
                  <h3 className="text-lg font-semibold mb-3">Prescription Images</h3>
                  <div className="grid grid-cols-2 gap-3">
                    {selected.prescriptionImages.map((url: string, i: number) => (
                      <div key={i} onClick={() => setViewingPhotos({ images: selected.prescriptionImages || [], initialIndex: i })} className="cursor-pointer hover:opacity-80 transition-opacity">
                        <Image src={documentContentPath(url)} unoptimized alt={`Prescription ${i+1}`} width={300} height={256} className="w-full h-64 object-contain bg-gray-50 dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-800" />
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {selected.bloodTest?.reports && selected.bloodTest.reports.length > 0 && (
                <div>
                  <h3 className="text-lg font-semibold mb-3">Blood Test Reports</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {selected.bloodTest.reports.map((r, index: number) => (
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
                          <a href={documentContentPath(r.url)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 px-3 py-2 text-sm bg-blue-600 text-white rounded-md hover:bg-blue-700 transition-colors">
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
                {selected.caseType === 'abc' ? (
                  <>
                    <div><span className="font-medium">Feeder/Caretaker:</span> {selected.feederName || '—'}</div>
                    <div><span className="font-medium">Contact:</span> {selected.feederContact || '—'}</div>
                    <div><span className="font-medium">Pickup Cab/Driver:</span> {selected.pickupCabDriver || '—'}</div>
                    <div><span className="font-medium">Kennel/Cluster:</span> {selected.kennelCluster || '—'}</div>
                  </>
                ) : (
                  <>
                    <div><span className="font-medium">Reporter:</span> {selected.reporter?.name || '—'}</div>
                    <div><span className="font-medium">Contact:</span> {selected.reporter?.contact || '—'}</div>
                  </>
                )}
                {selected.releaseDate && (
                  <div><span className="font-medium">Release Date:</span> {new Date(selected.releaseDate).toLocaleDateString()}</div>
                )}
                {selected.status === 'deceased' && selected.deceased?.date && (
                  <>
                    <div><span className="font-medium">Date of Death:</span> {new Date(selected.deceased.date).toLocaleDateString()}</div>
                    <div className="col-span-2"><span className="font-medium">Cause of Death:</span> {selected.deceased.cause || '—'}</div>
                  </>
                )}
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
      {viewingPhotos && (
        <PhotoViewer
          images={viewingPhotos.images}
          initialIndex={viewingPhotos.initialIndex}
          onClose={() => setViewingPhotos(null)}
        />
      )}
      <AuthGuard allowAnonymous>
        <a href="/admit" className="sm:hidden fixed bottom-5 right-5 h-12 w-12 rounded-full bg-blue-600 text-white shadow-lg flex items-center justify-center text-2xl">+</a>
      </AuthGuard>
    </main>
  )
}
