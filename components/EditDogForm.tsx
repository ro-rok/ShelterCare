'use client'
import { useEffect, useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import UploadButton from './UploadButton'
import PdfUpload from './PdfUpload'
import PhotoViewer from './PhotoViewer'
import Image from 'next/image'
import type { DogDocument } from '@/models/Dog'

export default function EditDogForm({ dog, onSaved, onClose }: { dog: DogDocument, onSaved: (updated: DogDocument)=>void, onClose?: () => void }) {
  const [user, setUser] = useState<{ designation: string; is_admin: boolean } | null>(null)
  const [data, setData] = useState<DogDocument>(dog)
  const [viewingPhotos, setViewingPhotos] = useState<{ images: string[], initialIndex: number } | null>(null)
  const isDoctor = user?.designation === 'doctor'

  // Helper function to format date for datetime-local input
  const formatDateForInput = (date: Date | string | undefined): string => {
    if (!date) return ''
    if (typeof date === 'string') {
      // If it's already a string, try to parse it and format it
      const parsedDate = new Date(date)
      if (isNaN(parsedDate.getTime())) return ''
      return parsedDate.toISOString().slice(0, 16)
    }
    if (date instanceof Date) {
      return date.toISOString().slice(0, 16)
    }
    return ''
  }

  useEffect(() => { setData(dog) }, [dog])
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

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    try {
      // Build payload according to role
      const payload: Record<string, any> = {}
      // Allow both doctors and paravets to update prescription images
      if (Array.isArray(data.prescriptionImages)) payload.prescriptionImages = data.prescriptionImages
      if (isDoctor) {
        if ('remarks' in data) payload.remarks = data.remarks
        if (Array.isArray(data.generalCondition)) payload.generalCondition = data.generalCondition
        if (data.bloodTest) payload.bloodTest = data.bloodTest
        // Allow doctors to update vaccination date for ABC dogs
        if ('vaccinationDate' in data) payload.vaccinationDate = data.vaccinationDate
        // Allow doctors to update severity
        if ('severity' in data) payload.severity = data.severity
      } else {
        // paravet can only edit drip and feeding times
      }
      if ('lastDripTime' in data) payload.lastDripTime = data.lastDripTime
      if ('lastFeedingTime' in data) payload.lastFeedingTime = data.lastFeedingTime

      const res = await fetch(`/api/dogs/${dog._id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
      const json = await res.json()
      if (!res.ok) throw new Error(json.message || 'Update failed')
      toast.success('Saved')
      onSaved(json)
      // Close modal after successful save
      if (onClose) onClose()
    } catch (e: unknown) {
      const error = e as Error
      toast.error(error?.message || 'Error')
    }
  }

  const release = async () => {
    if (!confirm('Release this dog?')) return
    const res = await fetch(`/api/dogs/${dog._id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: 'released' }) })
    const json = await res.json()
    if (!res.ok) return toast.error(json.message || 'Failed')
    toast.success('Released')
    onSaved(json)
    // Close modal after successful release since it's a final action
    if (onClose) onClose()
  }

  const markDeceased = async () => {
    const cause = prompt('Enter cause of death (required)')
    if (!cause) return
    const res = await fetch(`/api/dogs/${dog._id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: 'deceased', deceased: { cause } }) })
    const json = await res.json()
    if (!res.ok) return toast.error(json.message || 'Failed')
    toast.success('Marked deceased')
    onSaved(json)
    // Close modal after successful mark deceased since it's a final action
    if (onClose) onClose()
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5 text-sm">
      {/* Read-only basics */}
      <div className="grid gap-3 md:grid-cols-2">
        <div>
          <div className="text-xs text-gray-500">Name</div>
          <div className="mt-1 rounded-md border px-3 py-2 border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900">{data.name || '—'}</div>
        </div>
        <div>
          <div className="text-xs text-gray-500">Gender</div>
          <div className="mt-1 rounded-md border px-3 py-2 border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900">{data.gender || '—'}</div>
        </div>
        <div>
          <div className="text-xs text-gray-500">Admission Date</div>
          <div className="mt-1 rounded-md border px-3 py-2 border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900">{data.admissionDate ? String(data.admissionDate).slice(0,10) : '—'}</div>
        </div>
        <div>
          <div className="text-xs text-gray-500">Pickup Locality</div>
          <input disabled className="mt-1 w-full rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 border-gray-200 dark:border-gray-800" value={data.pickupLocality || ''} />
        </div>
      </div>

      {data.photos && data.photos.length > 0 && (
        <div>
          <div className="text-xs text-gray-500 mb-2">Photos</div>
          <div className="grid grid-cols-3 gap-2">
            {data.photos.map((u: string, i: number) => (
              <div key={i} onClick={() => setViewingPhotos({ images: data.photos || [], initialIndex: i })} className="cursor-pointer hover:opacity-80 transition-opacity">
                <Image src={u} alt="photo" width={200} height={200} className="h-48 w-full object-cover rounded border border-gray-200 dark:border-gray-800" />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Editable fields */}
      <div className="grid gap-3 md:grid-cols-2">
        <div>
          <label className="block text-xs text-gray-500">Last Feeding Before Surgery</label>
          <input type="datetime-local" className="mt-1 w-full rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 border-gray-200 dark:border-gray-800" value={formatDateForInput(data.lastFeedingTime)} onChange={e => set('lastFeedingTime', e.target.value)} />
        </div>
        <div>
          <label className="block text-xs text-gray-500">Last Drip Date/Time</label>
          <input type="datetime-local" className="mt-1 w-full rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 border-gray-200 dark:border-gray-800" value={formatDateForInput(data.lastDripTime)} onChange={e => set('lastDripTime', e.target.value)} />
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
        <select className="mt-1 w-full rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 border-gray-200 dark:border-gray-800" value={data.severity || 'Low'} onChange={e => set('severity', e.target.value)}>
          <option value="Low">Low</option>
          <option value="Moderate">Moderate</option>
          <option value="High">High</option>
        </select>
      </div>

      {/* Show vaccination date field for ABC dogs */}
      {data.caseType === 'abc' && (
        <div>
          <label className="block text-xs text-gray-500">Vaccination Date (to be filled on release)</label>
          <input type="date" disabled={data.status !== 'released'} className="mt-1 w-full rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 border-gray-200 dark:border-gray-800 disabled:opacity-50" value={data.vaccinationDate ? String(data.vaccinationDate).slice(0,10) : ''} onChange={e => set('vaccinationDate', e.target.value)} />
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
            <input type="date" disabled={!isDoctor} className="w-full rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 border-gray-200 dark:border-gray-800" value={data.bloodTest?.lastReportDate ? String(data.bloodTest.lastReportDate).slice(0,10) : ''} onChange={e => set('bloodTest', { ...(data.bloodTest||{}), lastReportDate: e.target.value })} />
            <div className="space-y-2">
              <div className="text-xs text-gray-500">Reports</div>
              <div className="flex flex-wrap gap-2">
                {(data.bloodTest?.reports||[]).map((r, idx: number) => (
                  <a key={idx} href={r.url} target="_blank" rel="noreferrer" className="px-2 py-1 text-xs rounded border border-gray-200 dark:border-gray-800">{r.filename}</a>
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
        <label className="block text-xs text-gray-500 mb-1">Prescription Images</label>
        <div className="flex flex-wrap gap-2 mb-2">
          {(data.prescriptionImages || []).map((url: string, i: number) => (
            <div key={i} className="flex items-center gap-2 border rounded p-2 border-gray-200 dark:border-gray-800">
              <Image src={url} alt="Prescription" width={64} height={64} className="h-16 w-16 object-cover rounded" />
              <div className="flex-1 min-w-0">
                <a href={url} target="_blank" rel="noreferrer" className="text-xs text-blue-600 hover:underline truncate block">
                  {url.split('/').pop()}
                </a>
                <button 
                  type="button" 
                  onClick={() => set('prescriptionImages', (data.prescriptionImages || []).filter((_: string, index: number) => index !== i))} 
                  className="text-xs text-red-600 hover:underline mt-1"
                >
                  Remove
                </button>
              </div>
            </div>
          ))}
        </div>
        <UploadButton label={'Add Prescription Images'} onUploaded={url => set('prescriptionImages', [...(data.prescriptionImages || []), url])} />
      </div>

      <div className="flex items-center justify-between gap-3 pt-2">
        <div className="flex items-center gap-2">
          <button type="button" onClick={release} className="rounded-md border px-3 py-2 text-sm hover:bg-gray-50 border-gray-200 dark:border-gray-800 dark:hover:bg-gray-900">Release</button>
          <button type="button" onClick={markDeceased} className="rounded-md border px-3 py-2 text-sm text-red-600 hover:bg-red-50 border-gray-200 dark:border-gray-800 dark:hover:bg-gray-900">Mark Deceased</button>
        </div>
        <button type="submit" className="rounded-md border px-4 py-2 text-sm hover:bg-gray-50 dark:hover:bg-gray-900 border-gray-200 dark:border-gray-800">Save</button>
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