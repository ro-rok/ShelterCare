'use client'
import { useEffect, useState } from 'react'
import UploadButton from './UploadButton'
import PdfUpload from './PdfUpload'
import LoadingButton from './LoadingButton'
import toast from 'react-hot-toast'
import Image from 'next/image'
import type { DogDocument } from '@/models/Dog'

type FormDog = Partial<DogDocument>

const TESTS = ['CBC','KFT','LFT','Parvo Rapid','PCR','Distemper','Others']

export default function AbcForm({ initial, onSaved }: { initial?: Partial<FormDog>, onSaved: (dog: DogDocument) => void }) {
  const [user, setUser] = useState<{ designation: string; is_admin: boolean } | null>(null)
  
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
  
  const [data, setData] = useState<FormDog>({
    name: '',
    tokenNumber: '',
    age: undefined,
    gender: undefined,
    identificationMark: '',
    photos: [],
    pickupLocality: '',
    feederName: '',
    pickupCabDriver: '',
    kennelCluster: '',
    admissionDate: undefined,
    vaccination: { known: false, rabies: false, nineInOne: false },
    earNotching: undefined,
    microchipped: undefined,
    vaccinationDate: undefined,
    generalCondition: ['ABC'],
    remarks: '',
    bloodTest: { required: false, tests: [], lastReportDate: undefined, reports: [] },
    lastFeedingTime: undefined,
    surgeryTime: undefined,
    prescriptionImages: [],
    releaseDate: undefined,
    severity: 'Low',
    lastDripTime: undefined,
    status: 'active',
    remarksPending: false,
    caseType: 'abc'
  })

  useEffect(() => {
    if (initial) setData((d: FormDog) => ({ ...d, ...initial }))
  }, [initial])

  useEffect(() => {
    const load = async () => {
      try {
        const r = await fetch('/api/auth/me', { cache: 'no-store' })
        const j = await r.json()
        setUser(j?.user || null)
      } catch {
        setUser(null)
      }
    }
    load()
  }, [])

  const set = (k: keyof FormDog, v: unknown) => setData((prev: FormDog) => ({ ...prev, [k]: v }))
  const setNested = (k: keyof FormDog, sub: string, v: unknown) => setData((prev: FormDog) => ({ ...prev, [k]: { ...(prev[k] as any), [sub]: v } }))

  const validateKennelCluster = (value: string): boolean => {
    const pattern = /^(KL|CL)-\d+$/i
    return pattern.test(value)
  }

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    
    // Validate photos
    if (!data.photos || data.photos.length === 0) {
      toast.error('Please upload at least one photo')
      return
    }
    
    // Validate kennel/cluster format
    if (data.kennelCluster && !validateKennelCluster(data.kennelCluster)) {
      toast.error('Kennel/Cluster must be in format KL-# or CL-# (e.g., KL-123 or CL-456)')
      return
    }
    
    try {
      const res = await fetch('/api/dogs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) })
      const json = await res.json()
      if (!res.ok) throw new Error(json.message || 'Failed to save')
      toast.success('ABC dog saved')
      onSaved(json)
    } catch (err: unknown) {
      const error = err as Error
      toast.error(error.message || 'Error')
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-6">
      <section className="grid gap-4 md:grid-cols-2">
        <div>
          <label className="block text-sm font-medium">Token Number *</label>
          <input required className="mt-1 w-full rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 border-gray-200 dark:border-gray-800" value={data.tokenNumber || ''} onChange={e => set('tokenNumber', e.target.value)} />
        </div>
        <div>
          <label className="block text-sm font-medium">Dog Name</label>
          <input className="mt-1 w-full rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 border-gray-200 dark:border-gray-800" value={data.name || ''} onChange={e => set('name', e.target.value)} />
        </div>
        <div>
          <label className="block text-sm font-medium">Age</label>
          <input type="number" className="mt-1 w-full rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 border-gray-200 dark:border-gray-800" value={data.age || ''} onChange={e => set('age', e.target.value ? Number(e.target.value) : undefined)} />
        </div>
        <div>
          <label className="block text-sm font-medium">Gender</label>
          <div className="mt-1 flex gap-3 text-sm">
            <label className="flex items-center gap-2"><input type="radio" checked={data.gender==='male'} onChange={() => set('gender','male')} /> Male</label>
            <label className="flex items-center gap-2"><input type="radio" checked={data.gender==='female'} onChange={() => set('gender','female')} /> Female</label>
          </div>
        </div>
        <div>
          <label className="block text-sm font-medium">Identification Mark</label>
          <input className="mt-1 w-full rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 border-gray-200 dark:border-gray-800" value={data.identificationMark || ''} onChange={e => set('identificationMark', e.target.value)} />
        </div>
        <div className="md:col-span-2">
          <label className="block text-sm font-medium mb-2">Photos *</label>
          <div className="flex flex-wrap items-center gap-3">
            {data.photos?.map((u: string) => (
              <Image key={u} src={u} alt="photo" width={64} height={64} className="h-16 w-16 rounded object-cover border border-gray-200 dark:border-gray-800" />
            ))}
            <UploadButton label="Upload Photo" onUploaded={url => set('photos', [...(data.photos||[]), url])} />
          </div>
        </div>
        <div>
          <label className="block text-sm font-medium">Name of Feeder/Caretaker *</label>
          <input required className="mt-1 w-full rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 border-gray-200 dark:border-gray-800" value={data.feederName || ''} onChange={e => set('feederName', e.target.value)} />
        </div>
        <div>
          <label className="block text-sm font-medium">Address/Pickup Area *</label>
          <input required className="mt-1 w-full rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 border-gray-200 dark:border-gray-800" value={data.pickupLocality || ''} onChange={e => set('pickupLocality', e.target.value)} />
        </div>
        <div>
          <label className="block text-sm font-medium">Pickup Cab + Driver Name *</label>
          <input required className="mt-1 w-full rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 border-gray-200 dark:border-gray-800" value={data.pickupCabDriver || ''} onChange={e => set('pickupCabDriver', e.target.value)} />
        </div>
        <div>
          <label className="block text-sm font-medium">Date of Pickup/Admission *</label>
          <input required type="date" className="mt-1 w-full rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 border-gray-200 dark:border-gray-800" value={data.admissionDate ? String(data.admissionDate).slice(0,10) : ''} onChange={e => set('admissionDate', e.target.value)} />
        </div>
        <div>
          <label className="block text-sm font-medium">Kennel/Cluster *</label>
          <div className="mt-1 flex gap-2">
            <select required className="w-32 rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 border-gray-200 dark:border-gray-800" value={data.kennelCluster?.startsWith('KL-') ? 'kennel' : data.kennelCluster?.startsWith('CL-') ? 'cluster' : ''} onChange={e => {
              const type = e.target.value
              const num = data.kennelCluster?.replace(/^(KL|CL)-/, '') || ''
              if (type === 'kennel') set('kennelCluster', num ? `KL-${num}` : '')
              else if (type === 'cluster') set('kennelCluster', num ? `CL-${num}` : '')
              else set('kennelCluster', '')
            }}>
              <option value="">Select...</option>
              <option value="kennel">Kennel (KL)</option>
              <option value="cluster">Cluster (CL)</option>
            </select>
            <input required type="number" className="flex-1 rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 border-gray-200 dark:border-gray-800" value={data.kennelCluster?.replace(/^(KL|CL)-/, '') || ''} onChange={e => {
              const num = e.target.value
              const prefix = data.kennelCluster?.startsWith('CL-') ? 'CL' : 'KL'
              set('kennelCluster', num ? `${prefix}-${num}` : prefix)
            }} placeholder="123" />
          </div>
        </div>
        <div>
          <label className="block text-sm font-medium">Date of Release</label>
          <input disabled type="date" className="mt-1 w-full rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 border-gray-200 dark:border-gray-800 opacity-50" value={data.releaseDate ? String(data.releaseDate).slice(0,10) : ''} />
          <p className="text-xs text-gray-500 mt-1">Auto-filled when status changes to released</p>
        </div>
        <div>
          <label className="block text-sm font-medium">Ear Notching</label>
          <div className="mt-1 flex items-center gap-3 text-sm">
            <label className="flex items-center gap-2"><input type="radio" name="earNotching" checked={data.earNotching === true} onChange={() => set('earNotching', true)} /> Yes</label>
            <label className="flex items-center gap-2"><input type="radio" name="earNotching" checked={data.earNotching === false} onChange={() => set('earNotching', false)} /> No</label>
          </div>
        </div>
        <div>
          <label className="block text-sm font-medium">Microchipped</label>
          <div className="mt-1 flex items-center gap-3 text-sm">
            <label className="flex items-center gap-2"><input type="radio" name="microchipped" checked={data.microchipped === true} onChange={() => set('microchipped', true)} /> Yes</label>
            <label className="flex items-center gap-2"><input type="radio" name="microchipped" checked={data.microchipped === false} onChange={() => set('microchipped', false)} /> No</label>
          </div>
        </div>
        <div>
          <label className="block text-sm font-medium">Identifying Mark *</label>
          <input required className="mt-1 w-full rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 border-gray-200 dark:border-gray-800" value={data.identificationMark || ''} onChange={e => set('identificationMark', e.target.value)} />
        </div>
        <div>
          <label className="block text-sm font-medium">Vaccination Date</label>
          <input type="date" className="mt-1 w-full rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 border-gray-200 dark:border-gray-800" value={data.vaccinationDate ? String(data.vaccinationDate).slice(0,10) : ''} onChange={e => set('vaccinationDate', e.target.value)} />
        </div>
        <div>
          <label className="block text-sm font-medium">Vaccination Status</label>
          <div className="mt-1 flex items-center gap-3 text-sm">
            <label className="flex items-center gap-2"><input type="radio" checked={!!data.vaccination?.known} onChange={() => setNested('vaccination','known', true)} /> Known</label>
            <label className="flex items-center gap-2"><input type="radio" checked={!data.vaccination?.known} onChange={() => setNested('vaccination','known', false)} /> Unknown</label>
          </div>
          {data.vaccination?.known ? (
            <div className="mt-2 flex items-center gap-4 text-sm">
              <label className="flex items-center gap-2"><input type="checkbox" checked={!!data.vaccination?.rabies} onChange={e => setNested('vaccination','rabies', e.target.checked)} /> Rabies</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={!!data.vaccination?.nineInOne} onChange={e => setNested('vaccination','nineInOne', e.target.checked)} /> 9-in-1</label>
            </div>
          ) : null}
        </div>
        <div className="md:col-span-2">
          <div className="rounded-md border border-blue-200 bg-blue-50 dark:bg-blue-900/20 dark:border-blue-800 px-3 py-2">
            <p className="text-sm text-blue-800 dark:text-blue-200 font-medium">General Condition: ABC</p>
            <p className="text-xs text-blue-600 dark:text-blue-300 mt-1">This is automatically set for ABC dogs</p>
          </div>
        </div>
        <div className="md:col-span-2">
          <label className="block text-sm font-medium">Remarks {user?.designation==='paravet' && <span className="text-xs text-gray-500">(Admin/Doctor only)</span>}</label>
          <textarea rows={3} disabled={user?.designation==='paravet'} className="mt-1 w-full rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 border-gray-200 dark:border-gray-800 disabled:opacity-50" value={data.remarks || ''} onChange={e => set('remarks', e.target.value)} placeholder={user?.designation==='paravet' ? 'Only admins/doctors can add remarks' : ''} />
        </div>
        <div>
          <label className="block text-sm font-medium">Blood Test</label>
          <div className="mt-1 flex items-center gap-3 text-sm">
            <label className="flex items-center gap-2"><input type="radio" checked={!!data.bloodTest?.required} onChange={() => set('bloodTest', { ...(data.bloodTest||{}), required: true })} /> Yes</label>
            <label className="flex items-center gap-2"><input type="radio" checked={!data.bloodTest?.required} onChange={() => set('bloodTest', { ...(data.bloodTest||{}), required: false })} /> No</label>
          </div>
          {data.bloodTest?.required ? (
            <div className="mt-2 space-y-2">
              <div className="flex flex-wrap gap-2">
                {TESTS.map(t => {
                  const active = (data.bloodTest?.tests||[]).includes(t)
                  return (
                    <button type="button" key={t} onClick={() => set('bloodTest', { ...(data.bloodTest||{}), tests: active ? (data.bloodTest?.tests||[]).filter((x:string)=>x!==t) : [ ...(data.bloodTest?.tests||[]), t ] })} className={`rounded-md border px-2 py-1 text-xs ${active ? 'bg-gray-900 text-white dark:bg-gray-100 dark:text-gray-900' : ''} border-gray-200 dark:border-gray-800`}>
                      {t}
                    </button>
                  )
                })}
              </div>
              <input type="date" className="w-full rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 border-gray-200 dark:border-gray-800" value={data.bloodTest?.lastReportDate ? String(data.bloodTest.lastReportDate).slice(0,10) : ''} onChange={e => set('bloodTest', { ...(data.bloodTest||{}), lastReportDate: e.target.value })} />
            </div>
          ) : null}
        </div>
        <div>
          <label className="block text-sm font-medium">Last Feeding Before Surgery</label>
          <input type="datetime-local" className="mt-1 w-full rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 border-gray-200 dark:border-gray-800" value={formatDateForInput(data.lastFeedingTime)} onChange={e => set('lastFeedingTime', e.target.value)} />
        </div>
        <div>
          <label className="block text-sm font-medium">Surgery Date/Time</label>
          <input type="datetime-local" className="mt-1 w-full rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 border-gray-200 dark:border-gray-800" value={formatDateForInput(data.surgeryTime)} onChange={e => set('surgeryTime', e.target.value)} />
        </div>
        <div className="md:col-span-2">
          <label className="block text-sm font-medium mb-2">Blood Test Reports</label>
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-3">
              {(data.bloodTest?.reports||[]).map((r, idx: number) => (
                <a key={idx} href={r.url} target="_blank" rel="noreferrer" className="px-2 py-1 text-xs rounded border border-gray-200 dark:border-gray-800">{r.filename}</a>
              ))}
            </div>
            <div>
              <PdfUpload onUploaded={(r)=> set('bloodTest', { ...(data.bloodTest||{}), reports: [ ...(data.bloodTest?.reports||[]), r ] })} />
            </div>
          </div>
        </div>
        <div className="md:col-span-2">
          <label className="block text-sm font-medium mb-2">Prescription Images</label>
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

        {(data.generalCondition||[]).some((c:string)=>['CKD','Liver Failure'].includes(c)) ? (
          <>
            <div>
              <label className="block text-sm font-medium">Last Blood Test Date</label>
              <input type="date" className="mt-1 w-full rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 border-gray-200 dark:border-gray-800" value={data.bloodTest?.lastReportDate ? String(data.bloodTest.lastReportDate).slice(0,10) : ''} onChange={e => set('bloodTest', { ...(data.bloodTest||{}), lastReportDate: e.target.value })} />
            </div>
            <div>
              <label className="block text-sm font-medium">Last Drip Date/Time</label>
              <input type="datetime-local" className="mt-1 w-full rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 border-gray-200 dark:border-gray-800" value={formatDateForInput(data.lastDripTime)} onChange={e => set('lastDripTime', e.target.value)} />
            </div>
          </>
        ) : null}
      </section>

      <div className="flex items-center justify-end gap-3">
        <LoadingButton type="submit" variant="primary">
          Save ABC Dog
        </LoadingButton>
      </div>
    </form>
  )
}

