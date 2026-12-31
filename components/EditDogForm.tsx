'use client'
import { useEffect, useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import UploadButton from './UploadButton'
import DetachDocumentButton from './DetachDocumentButton'
import PdfUpload from './PdfUpload'
import PhotoViewer from './PhotoViewer'
import Image from 'next/image'
import type { DogDocument } from '@/models/Dog'
import { toDateTimeInput } from '@/lib/domain/calendar'
import { request } from '@/lib/client/api'
import { dateInput, updatePayload } from '@/lib/client/useCaseForm'
import { documentContentPath } from '@/lib/documents/references'

export default function EditDogForm({ dog, onSaved, onClose }: { dog: DogDocument, onSaved: (updated: DogDocument)=>void, onClose?: () => void }) {
  const [user, setUser] = useState<{ designation: string; is_admin: boolean } | null>(null)
  const [data, setData] = useState<DogDocument>(dog)
  const [viewingPhotos, setViewingPhotos] = useState<{ images: string[], initialIndex: number } | null>(null)
  const isDoctor = user?.designation === 'doctor'

  useEffect(() => { setData(dog) }, [dog])
  const locked = dog.status === 'released' || dog.status === 'deceased' || dog.transferStatus === 'moved-to-ipd' || !!dog.archivedAt
  useEffect(() => {
    const load = async () => {
      const r = await fetch('/api/auth/me', { cache: 'no-store' })
      const j = await r.json()
      setUser(j?.user || null)
    }
    load()
  }, [])

  const set = (k: keyof DogDocument, v: unknown) => setData((prev: DogDocument) => ({ ...prev, [k]: v } as DogDocument))

  const conditions = useMemo(() => [
    'CKD','Liver Failure','Maggot Infestation','Heart Problem','Pneumonia','Bite Wound','Hip Dysplasia','Parvo','Distemper',
    'TVT','Mammary Tumor','Aural Fracture','Fracture'
  ], [])

  const finish = (updated: DogDocument, message: string) => {
    toast.success(message)
    onSaved(updated)
    if (onClose) onClose()
  }
  const failed = (e: unknown) => toast.error(e instanceof Error ? e.message : 'Error')

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    try {
      // Only changed fields are sent; the server decides what this role may change.
      finish(await request<DogDocument>(`/api/dogs/${dog._id}`, { method: 'PUT', body: { ...updatePayload(dog, data), expectedVersion: data.version ?? dog.version ?? 0 } }), 'Saved')
    } catch (e: unknown) {
      failed(e)
    }
  }

  const release = async () => {
    if (!confirm('Release this dog?')) return
    try {
      const vaccinationDate = dateInput(data.vaccinationDate)
      const body = { expectedVersion: dog.version ?? 0, ...(vaccinationDate ? { vaccinationDate } : {}) }
      finish(await request<DogDocument>(`/api/dogs/${dog._id}/release`, { method: 'POST', body }), 'Released')
    } catch (e: unknown) {
      failed(e)
    }
  }

  const markDeceased = async () => {
    const cause = prompt('Enter cause of death (required)')
    if (!cause) return
    try {
      const body = { expectedVersion: dog.version ?? 0, cause }
      finish(await request<DogDocument>(`/api/dogs/${dog._id}/deceased`, { method: 'POST', body }), 'Marked deceased')
    } catch (e: unknown) {
      failed(e)
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5 text-sm">
      {/* Ordinary demographics: every signed-in role may attempt these; the backend allows only the approved fields for paravets. */}
      <div className="grid gap-3 md:grid-cols-2">
        <div>
          <label className="block text-xs text-gray-500">Name</label>
          <input disabled={!user || locked} className="mt-1 w-full rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 border-gray-200 dark:border-gray-800 disabled:opacity-50" value={data.name || ''} onChange={e => set('name', e.target.value)} />
        </div>
        <div>
          <label className="block text-xs text-gray-500">Age</label>
          <input type="number" min="0" disabled={!user || locked} className="mt-1 w-full rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 border-gray-200 dark:border-gray-800 disabled:opacity-50" value={data.age ?? ''} onChange={e => set('age', e.target.value ? Number(e.target.value) : undefined)} />
        </div>
        <div>
          <label className="block text-xs text-gray-500">Gender</label>
          <select disabled={!user || locked} className="mt-1 w-full rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 border-gray-200 dark:border-gray-800 disabled:opacity-50" value={data.gender || ''} onChange={e => set('gender', e.target.value || undefined)}>
            <option value="">Unknown</option>
            <option value="male">Male</option>
            <option value="female">Female</option>
          </select>
        </div>
        <div>
          <label className="block text-xs text-gray-500">Identification Mark</label>
          <input disabled={!user || locked} className="mt-1 w-full rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 border-gray-200 dark:border-gray-800 disabled:opacity-50" value={data.identificationMark || ''} onChange={e => set('identificationMark', e.target.value)} />
        </div>
        <div>
          <div className="text-xs text-gray-500">Admission Date</div>
          <div className="mt-1 rounded-md border px-3 py-2 border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900">{dateInput(data.admissionDate) || '—'}</div>
        </div>
        <div>
          <div className="text-xs text-gray-500">Pickup Locality</div>
          <input disabled={!user || locked} className="mt-1 w-full rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 border-gray-200 dark:border-gray-800 disabled:opacity-50" value={data.pickupLocality || ''} onChange={e => set('pickupLocality', e.target.value)} />
        </div>
      </div>

      {data.photos && data.photos.length > 0 && (
        <div>
          <div className="text-xs text-gray-500 mb-2">Photos</div>
          <div className="grid grid-cols-3 gap-2">
            {data.photos.map((u: string, i: number) => (
              <div key={i} className="space-y-1">
                <div onClick={() => setViewingPhotos({ images: data.photos || [], initialIndex: i })} className="cursor-pointer hover:opacity-80 transition-opacity">
                  <Image src={documentContentPath(u)} unoptimized alt="photo" width={200} height={200} className="h-48 w-full object-cover rounded border border-gray-200 dark:border-gray-800" />
                </div>
                {isDoctor ? (
                  <DetachDocumentButton
                    reference={u}
                    field="photos"
                    recordId={String(dog._id)}
                    caseVersion={data.version ?? dog.version ?? 0}
                    attached={Boolean((dog.photos || []).includes(u))}
                    onDetached={(serverDetached, refreshed) => {
                      if (serverDetached && refreshed) onSaved(refreshed)
                      else setData((prev: DogDocument) => ({
                        ...prev,
                        photos: (prev.photos || []).filter((item: string) => item !== u),
                        version: serverDetached ? (prev.version ?? 0) + 1 : prev.version,
                      } as DogDocument))
                    }}
                  />
                ) : null}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Editable fields */}
      <div className="grid gap-3 md:grid-cols-2">
        <div>
          <label className="block text-xs text-gray-500">Last Feeding Before Surgery</label>
          <input type="datetime-local" className="mt-1 w-full rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 border-gray-200 dark:border-gray-800" value={toDateTimeInput(data.lastFeedingTime)} onChange={e => set('lastFeedingTime', e.target.value)} />
        </div>
        <div>
          <label className="block text-xs text-gray-500">Last Drip Date/Time</label>
          <input type="datetime-local" className="mt-1 w-full rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 border-gray-200 dark:border-gray-800" value={toDateTimeInput(data.lastDripTime)} onChange={e => set('lastDripTime', e.target.value)} />
        </div>
      </div>

      {/* Only show General Condition field for IPD/OPD dogs */}
      {data.caseType !== 'abc' ? (
        <div>
          <label className="block text-xs text-gray-500">General Condition</label>
          <div className="mt-2 flex flex-wrap gap-2">
            {conditions.map((c) => {
              const active = (data.generalCondition||[]).includes(c)
              return (
                <button type="button" key={c} disabled={!isDoctor} onClick={() => set('generalCondition', active ? (data.generalCondition||[]).filter((x:string)=>x!==c) : [ ...(data.generalCondition||[]), c ])} className={`rounded-md border px-2 py-1 text-xs ${active ? 'bg-gray-900 text-white dark:bg-gray-100 dark:text-gray-900' : ''} border-gray-200 dark:border-gray-800 ${!isDoctor ? 'opacity-50 cursor-not-allowed' : ''}`}>
                  {c}
                </button>
              )
            })}
          </div>
        </div>
      ) : (
        <div>
          <div className="rounded-md border border-blue-200 bg-blue-50 dark:bg-blue-900/20 dark:border-blue-800 px-3 py-2">
            <p className="text-sm text-blue-800 dark:text-blue-200 font-medium">General Condition: ABC</p>
            <p className="text-xs text-blue-600 dark:text-blue-300 mt-1">Automatically set for ABC dogs</p>
          </div>
        </div>
      )}

      <div>
        <label className="block text-xs text-gray-500">Severity</label>
        <select disabled={!isDoctor} className="mt-1 w-full rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 border-gray-200 dark:border-gray-800 disabled:opacity-50" value={data.severity || 'Low'} onChange={e => set('severity', e.target.value)}>
          <option value="Low">Low</option>
          <option value="Moderate">Moderate</option>
          <option value="High">High</option>
        </select>
      </div>

      {/* Show vaccination date field for ABC dogs */}
      {data.caseType === 'abc' && (
        <div>
          <label className="block text-xs text-gray-500">Vaccination Date (recorded with release)</label>
          <input type="date" disabled={locked} className="mt-1 w-full rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 border-gray-200 dark:border-gray-800 disabled:opacity-50" value={dateInput(data.vaccinationDate)} onChange={e => set('vaccinationDate', e.target.value)} />
        </div>
      )}

      <div>
        <label className="block text-xs text-gray-500">Remarks</label>
        <textarea rows={3} disabled={!isDoctor} className="mt-1 w-full rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 border-gray-200 dark:border-gray-800 disabled:opacity-50" value={data.remarks || ''} onChange={e => set('remarks', e.target.value)} />
      </div>

      <div>
        <label className="block text-xs text-gray-500">Blood Test</label>
        <div className="mt-1 flex items-center gap-3 text-sm">
          <label className="flex items-center gap-2"><input type="radio" disabled={!isDoctor} checked={!!data.bloodTest?.required} onChange={() => set('bloodTest', { ...(data.bloodTest||{}), required: true })} /> Yes</label>
          <label className="flex items-center gap-2"><input type="radio" disabled={!isDoctor} checked={!data.bloodTest?.required} onChange={() => set('bloodTest', { ...(data.bloodTest||{}), required: false })} /> No</label>
        </div>
        {data.bloodTest?.required ? (
          <div className="mt-2 space-y-2">
            <div className="flex flex-wrap gap-2">
              {['CBC','KFT','LFT','Parvo Rapid','PCR','Distemper','Others'].map(t => {
                const active = (data.bloodTest?.tests||[]).includes(t)
                return (
                  <button type="button" key={t} disabled={!isDoctor} onClick={() => set('bloodTest', { ...(data.bloodTest||{}), tests: active ? (data.bloodTest?.tests||[]).filter((x:string)=>x!==t) : [ ...(data.bloodTest?.tests||[]), t ] })} className={`rounded-md border px-2 py-1 text-xs ${active ? 'bg-gray-900 text-white dark:bg-gray-100 dark:text-gray-900' : ''} border-gray-200 dark:border-gray-800 ${!isDoctor ? 'opacity-50 cursor-not-allowed' : ''}`}>
                    {t}
                  </button>
                )
              })}
            </div>
            <input type="date" disabled={!isDoctor} className="w-full rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 border-gray-200 dark:border-gray-800" value={dateInput(data.bloodTest?.lastReportDate)} onChange={e => set('bloodTest', { ...(data.bloodTest||{}), lastReportDate: e.target.value })} />
            <div className="space-y-2">
              <div className="text-xs text-gray-500">Reports</div>
              <div className="flex flex-wrap gap-2">
                {(data.bloodTest?.reports||[]).map((r, idx: number) => (
                  <div key={idx} className="flex items-center gap-1">
                    <a href={documentContentPath(r.url)} target="_blank" rel="noreferrer" className="px-2 py-1 text-xs rounded border border-gray-200 dark:border-gray-800">{r.filename}</a>
                    {isDoctor && (
                      <DetachDocumentButton
                        reference={r.url}
                        field="bloodTest.reports"
                        recordId={String(dog._id)}
                        caseVersion={data.version ?? dog.version ?? 0}
                        attached={Boolean((dog.bloodTest?.reports || []).some(report => report.url === r.url))}
                        onDetached={(serverDetached, refreshed) => {
                          if (serverDetached && refreshed) onSaved(refreshed)
                          else setData((prev: DogDocument) => ({
                            ...prev,
                            bloodTest: { ...(prev.bloodTest || { required: false }), reports: (prev.bloodTest?.reports || []).filter(report => report.url !== r.url) },
                            version: serverDetached ? (prev.version ?? 0) + 1 : prev.version,
                          } as DogDocument))
                        }}
                      />
                    )}
                  </div>
                ))}
              </div>
              {isDoctor && (
                <PdfUpload onUploaded={(r)=> set('bloodTest', { ...(data.bloodTest||{}), reports: [ ...(data.bloodTest?.reports||[]), r ] })} />
              )}
            </div>
          </div>
        ) : null}
      </div>

      <div>
        <label className="block text-xs text-gray-500 mb-1">Prescription PDFs</label>
        <div className="flex flex-wrap items-center gap-2 mb-2">
          {(data.prescriptionPdfs || []).map((url: string, i: number) => (
            <div key={i} className="flex items-center gap-1 border rounded px-2 py-1 border-gray-200 dark:border-gray-800">
              <a href={documentContentPath(url)} target="_blank" rel="noreferrer" className="text-xs text-blue-600 hover:underline truncate max-w-40">
                {url.split('/').pop()}
              </a>
              {isDoctor && (
                <DetachDocumentButton
                  reference={url}
                  field="prescriptionPdfs"
                  recordId={String(dog._id)}
                  caseVersion={data.version ?? dog.version ?? 0}
                  attached={Boolean((dog.prescriptionPdfs || []).includes(url))}
                  onDetached={(serverDetached, refreshed) => {
                    if (serverDetached && refreshed) onSaved(refreshed)
                    else setData((prev: DogDocument) => ({
                      ...prev,
                      prescriptionPdfs: (prev.prescriptionPdfs || []).filter((item: string) => item !== url),
                      version: serverDetached ? (prev.version ?? 0) + 1 : prev.version,
                    } as DogDocument))
                  }}
                />
              )}
            </div>
          ))}
        </div>
        {isDoctor && (
          <PdfUpload field="prescriptionPdfs" label="Add Prescription PDF" onUploaded={r => set('prescriptionPdfs', [...(data.prescriptionPdfs || []), r.url])} />
        )}
      </div>

      <div>
        <label className="block text-xs text-gray-500 mb-1">Prescription Images</label>
        <div className="flex flex-wrap gap-2 mb-2">
          {(data.prescriptionImages || []).map((url: string, i: number) => (
            <div key={i} className="flex items-center gap-2 border rounded p-2 border-gray-200 dark:border-gray-800">
              <Image unoptimized src={documentContentPath(url)} alt="Prescription" width={64} height={64} className="h-16 w-16 object-cover rounded" />
              <div className="flex-1 min-w-0">
                <a href={documentContentPath(url)} target="_blank" rel="noreferrer" className="text-xs text-blue-600 hover:underline truncate block">
                  {url.split('/').pop()}
                </a>
                {isDoctor && (
                  <DetachDocumentButton
                    reference={url}
                    field="prescriptionImages"
                    recordId={String(dog._id)}
                    caseVersion={data.version ?? dog.version ?? 0}
                    attached={Boolean(data._id && (dog.prescriptionImages || []).includes(url))}
                    onDetached={(serverDetached, refreshed) => {
                      if (serverDetached && refreshed) onSaved(refreshed)
                      else setData((prev: DogDocument) => ({
                        ...prev,
                        prescriptionImages: (prev.prescriptionImages || []).filter((item: string) => item !== url),
                        version: serverDetached ? (prev.version ?? 0) + 1 : prev.version,
                      } as DogDocument))
                    }}
                  />
                )}
              </div>
            </div>
          ))}
        </div>
        <UploadButton field="prescriptionImages" label={'Add Prescription Images'} onUploaded={url => set('prescriptionImages', [...(data.prescriptionImages || []), url])} />
      </div>

      <div className="flex items-center justify-between gap-3 pt-2">
        <div className="flex items-center gap-2">
          {isDoctor && (
            <>
              <button type="button" onClick={release} disabled={locked} className="rounded-md border px-3 py-2 text-sm hover:bg-gray-50 border-gray-200 dark:border-gray-800 dark:hover:bg-gray-900">Release</button>
              <button type="button" onClick={markDeceased} disabled={locked} className="rounded-md border px-3 py-2 text-sm text-red-600 hover:bg-red-50 border-gray-200 dark:border-gray-800 dark:hover:bg-gray-900">Mark Deceased</button>
            </>
          )}
        </div>
        <button type="submit" disabled={locked} title={locked ? 'This record is locked' : undefined} className="rounded-md border px-4 py-2 text-sm hover:bg-gray-50 dark:hover:bg-gray-900 border-gray-200 dark:border-gray-800">Save</button>
      </div>
      {viewingPhotos && (
        <PhotoViewer
          images={viewingPhotos.images}
          initialIndex={viewingPhotos.initialIndex}
          onClose={() => setViewingPhotos(null)}
        />
      )}
    </form>
  )
}
