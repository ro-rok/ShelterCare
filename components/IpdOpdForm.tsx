'use client'
import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import UploadButton from './UploadButton'
import PdfUpload from './PdfUpload'
import LoadingButton from './LoadingButton'
import TreatmentList from './TreatmentList'
import ShareDialog from './ShareDialog'
import toast from 'react-hot-toast'
import Image from 'next/image'
import type { DogDocument } from '@/models/Dog'

type FormDog = Partial<DogDocument>

const TESTS = ['CBC','KFT','LFT','Parvo Rapid','PCR','Distemper','Others']

export default function IpdOpdForm({ initial, onSaved, onCancel }: { initial?: Partial<FormDog>, onSaved: (dog: DogDocument) => void, onCancel?: () => void }) {
  const router = useRouter()
  const [user, setUser] = useState<{ designation: string; is_admin: boolean } | null>(null)
  const [otherCondition, setOtherCondition] = useState('')
  const [showShareDialog, setShowShareDialog] = useState(false)
  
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
    age: undefined,
    gender: undefined,
    identificationMark: '',
    photos: [],
    pickupLocality: '',
    reporter: { name: '', contact: '', address: '' },
    admissionDate: undefined,
    vaccination: { known: false, rabies: false, nineInOne: false },
    health: { 
      ears: '', 
      noseThroat: '', 
      mouthTeeth: '', 
      genitals: '', 
      bodyCoat: '',
      checkboxStates: {
        ears: false,
        noseThroat: false,
        mouthTeeth: false,
        genitals: false,
        bodyCoat: false
      }
    },
    generalCondition: [],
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
    abcCase: false,
    caseType: 'ipd-opd'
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

  const isLocked = data.status === 'released' || data.status === 'deceased' || data.transferStatus === 'moved-to-ipd'

  const setHealthCheckbox = (field: string, checked: boolean) => {
    setData((prev: FormDog) => ({
      ...prev,
      health: {
        ...(prev.health || {}),
        checkboxStates: {
          ...(prev.health?.checkboxStates || {}),
          [field]: checked
        }
      }
    }))
  }

  const conditions = useMemo(() => [
    'CKD','Liver Failure','Maggot Infestation','Heart Problem','Pneumonia','Bite Wound','Hip Dysplasia','Parvo','Distemper',
    'TVT','Mammary Tumor','Aural Fracture','Fracture','Anemia'
  ], [])

  const handleTreatmentUpdate = (date: Date, text: string) => {
    const dateKey = date.toISOString().split('T')[0]
    const existingTreatment = (data.treatments || []).find(t => 
      new Date(t.date).toISOString().split('T')[0] === dateKey
    )
    
    if (existingTreatment) {
      existingTreatment.text = text
      set('treatments', [...(data.treatments || [])])
    } else {
      const newTreatment: any = {
        date: date,
        text: text,
        enteredBy: { userId: 'pending', name: 'Pending' },
        enteredAt: new Date()
      }
      set('treatments', [...(data.treatments || []), newTreatment])
    }
  }

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    
    // Validate photos
    if (!data.photos || data.photos.length === 0) {
      toast.error('Please upload at least one photo')
      return
    }
    
    try {
      // If updating existing dog, use PUT; otherwise use POST
      const method = data._id ? 'PUT' : 'POST'
      const url = data._id ? `/api/dogs/${data._id}` : '/api/dogs'
      
      const res = await fetch(url, { 
        method, 
        headers: { 'Content-Type': 'application/json' }, 
        body: JSON.stringify(data) 
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.message || 'Failed to save')
      toast.success('Dog saved')
      onSaved(json)
    } catch (err: unknown) {
      const error = err as Error
      toast.error(error.message || 'Error')
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-6">
      {/* Linked Record Navigation */}
      {data.transferStatus === 'moved-from-abc' && data.transferLink?.linkedRecordId ? (
        <div className="rounded-md border border-green-200 bg-green-50 dark:bg-green-900/20 dark:border-green-800 px-4 py-3 flex items-center justify-between">
          <div>
            <p className="text-sm text-green-800 dark:text-green-200 font-medium">This dog was transferred from ABC</p>
            <p className="text-xs text-green-600 dark:text-green-300 mt-1">View the original ABC record for admission details</p>
          </div>
          <button
            type="button"
            onClick={() => router.push(`/dogs/${String(data.transferLink?.linkedRecordId)}`)}
            className="ml-4 rounded-md bg-green-600 text-white px-3 py-2 text-sm font-medium hover:bg-green-700 transition-colors whitespace-nowrap"
          >
            View ABC Record
          </button>
        </div>
      ) : null}

      {/* Released Status Banner */}
      {isLocked && (
        <div className="rounded-md border border-red-200 bg-red-50 dark:bg-red-900/20 dark:border-red-800 px-4 py-3">
          <div className="flex items-center gap-2">
            <svg className="w-5 h-5 text-red-600 dark:text-red-400" fill="currentColor" viewBox="0 0 20 20">
              <path fillRule="evenodd" d="M5 9V7a5 5 0 0110 0v2a2 2 0 012 2v5a2 2 0 01-2 2H5a2 2 0 01-2-2v-5a2 2 0 012-2zm8-2v2H7V7a3 3 0 016 0z" clipRule="evenodd" />
            </svg>
            <div>
              <p className="text-sm text-red-800 dark:text-red-200 font-medium">Record Locked</p>
              <p className="text-xs text-red-600 dark:text-red-300 mt-1">
                {data.status === 'released' && 'This dog has been released. No changes can be made.'}
                {data.status === 'deceased' && 'This dog has been marked as deceased. No changes can be made.'}
                {data.transferStatus === 'moved-to-ipd' && 'This dog has been transferred to IPD. No changes can be made.'}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Share Button */}
      {data._id ? (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => setShowShareDialog(true)}
            className="rounded-md bg-green-600 text-white px-4 py-2 text-sm font-medium hover:bg-green-700 transition-colors"
          >
            💬 Share
          </button>
        </div>
      ) : null}

      <section className="grid gap-4 md:grid-cols-2">
        <div>
          <label className="block text-sm font-medium">Pet Name *</label>
          <input required disabled={isLocked} className="mt-1 w-full rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 border-gray-200 dark:border-gray-800 disabled:opacity-50 disabled:cursor-not-allowed" value={data.name} onChange={e => set('name', e.target.value)} />
        </div>
        <div>
          <label className="block text-sm font-medium">Age</label>
          <input type="number" disabled={isLocked} className="mt-1 w-full rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 border-gray-200 dark:border-gray-800 disabled:opacity-50 disabled:cursor-not-allowed" value={data.age || ''} onChange={e => set('age', e.target.value ? Number(e.target.value) : undefined)} />
        </div>
        <div>
          <label className="block text-sm font-medium">Gender</label>
          <div className="mt-1 flex gap-3 text-sm">
            <label className="flex items-center gap-2"><input type="radio" disabled={isLocked} checked={data.gender==='male'} onChange={() => set('gender','male')} /> Male</label>
            <label className="flex items-center gap-2"><input type="radio" disabled={isLocked} checked={data.gender==='female'} onChange={() => set('gender','female')} /> Female</label>
          </div>
        </div>
        <div>
          <label className="block text-sm font-medium">Identification Mark</label>
          <input disabled={isLocked} className="mt-1 w-full rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 border-gray-200 dark:border-gray-800 disabled:opacity-50 disabled:cursor-not-allowed" value={data.identificationMark || ''} onChange={e => set('identificationMark', e.target.value)} />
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
          <label className="block text-sm font-medium">Pickup Locality</label>
          <input className="mt-1 w-full rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 border-gray-200 dark:border-gray-800" value={data.pickupLocality || ''} onChange={e => set('pickupLocality', e.target.value)} />
        </div>
        <div>
          <label className="block text-sm font-medium">Reporter Name</label>
          <input className="mt-1 w-full rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 border-gray-200 dark:border-gray-800" value={data.reporter?.name || ''} onChange={e => setNested('reporter','name', e.target.value)} />
          {data.reporter?.name ? (
            <div className="mt-3 grid gap-3 md:grid-cols-2">
              <input placeholder="Contact" className="w-full rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 border-gray-200 dark:border-gray-800" value={data.reporter?.contact || ''} onChange={e => setNested('reporter','contact', e.target.value)} />
              <input placeholder="Address" className="w-full rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 border-gray-200 dark:border-gray-800" value={data.reporter?.address || ''} onChange={e => setNested('reporter','address', e.target.value)} />
            </div>
          ) : null}
        </div>
        <div>
          <label className="block text-sm font-medium">Admission Date</label>
          <input type="date" className="mt-1 w-full rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 border-gray-200 dark:border-gray-800" value={data.admissionDate ? String(data.admissionDate).slice(0,10) : ''} onChange={e => set('admissionDate', e.target.value)} />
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
        <div className="md:col-span-2 space-y-2">
          <label className="block text-sm font-medium">Health Examination</label>
          {[
            { key: 'ears', label: 'Ears' },
            { key: 'noseThroat', label: 'Nose Throat' },
            { key: 'mouthTeeth', label: 'Mouth Teeth' },
            { key: 'genitals', label: 'Genitals' },
            { key: 'bodyCoat', label: 'Body Coat' }
          ].map((field) => (
            <div key={field.key} className="flex items-center gap-3">
              <label className="flex items-center gap-2 text-sm min-w-[120px]">
                <input 
                  type="checkbox" 
                  checked={data.health?.checkboxStates?.[field.key as keyof typeof data.health.checkboxStates] || false}
                  onChange={(e) => setHealthCheckbox(field.key, e.target.checked)}
                />
                {field.label}
              </label>
              {data.health?.checkboxStates?.[field.key as keyof typeof data.health.checkboxStates] && (
                <input 
                  className="flex-1 rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 border-gray-200 dark:border-gray-800" 
                  value={(data.health as any)?.[field.key] || ''} 
                  onChange={e => setNested('health', field.key, e.target.value)} 
                  placeholder={`Enter ${field.label.toLowerCase()} condition`}
                />
              )}
            </div>
          ))}
        </div>
        <div className="md:col-span-2">
          <label className="block text-sm font-medium">General Condition</label>
          <div className="mt-2 flex flex-wrap gap-2">
            {conditions.map((c) => {
              const active = (data.generalCondition||[]).includes(c)
              return (
                <button type="button" key={c} onClick={() => set('generalCondition', active ? (data.generalCondition||[]).filter((x:string)=>x!==c) : [ ...(data.generalCondition||[]), c ])} className={`rounded-md border px-2 py-1 text-xs ${active ? 'bg-gray-900 text-white dark:bg-gray-100 dark:text-gray-900' : ''} border-gray-200 dark:border-gray-800`}>
                  {c}
                </button>
              )
            })}
            <button type="button" onClick={() => {
              const hasOther = (data.generalCondition||[]).some(c => c !== 'Other' && !conditions.includes(c))
              if (hasOther || (data.generalCondition||[]).includes('Other')) {
                // Remove any custom condition
                set('generalCondition', (data.generalCondition||[]).filter((x:string) => conditions.includes(x)))
                setOtherCondition('')
              } else {
                // Add "Other" placeholder
                set('generalCondition', [...(data.generalCondition||[]), 'Other'])
                setOtherCondition('')
              }
            }} className={`rounded-md border px-2 py-1 text-xs ${(data.generalCondition||[]).some(c => c !== 'Other' && !conditions.includes(c)) || (data.generalCondition||[]).includes('Other') ? 'bg-gray-900 text-white dark:bg-gray-100 dark:text-gray-900' : ''} border-gray-200 dark:border-gray-800`}>
              Other
            </button>
          </div>
          {((data.generalCondition||[]).includes('Other') || (data.generalCondition||[]).some(c => c !== 'Other' && !conditions.includes(c))) && (
            <div className="mt-2">
              <input
                type="text"
                placeholder="Enter custom condition"
                className="w-full rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 border-gray-200 dark:border-gray-800"
                value={otherCondition || ((data.generalCondition||[]).find(c => c !== 'Other' && !conditions.includes(c)) || '')}
                onChange={(e) => {
                  const value = e.target.value.trim()
                  setOtherCondition(value)
                  // Replace "Other" or existing custom condition with the new value
                  const newConditions = (data.generalCondition||[]).filter(c => c !== 'Other' && conditions.includes(c))
                  if (value) {
                    newConditions.push(value)
                  }
                  set('generalCondition', newConditions)
                }}
              />
            </div>
          )}
        </div>
        <div>
          <label className="block text-sm font-medium">Severity *</label>
          <select required className="mt-1 w-full rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 border-gray-200 dark:border-gray-800" value={data.severity || 'Low'} onChange={e => set('severity', e.target.value)}>
            <option value="Low">Low</option>
            <option value="Moderate">Moderate</option>
            <option value="High">High</option>
          </select>
        </div>
        <div>
          <label className="block text-sm font-medium">Pickup Cab Driver</label>
          <input className="mt-1 w-full rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 border-gray-200 dark:border-gray-800" value={data.pickupCabDriver || ''} onChange={e => set('pickupCabDriver', e.target.value)} />
        </div>
        {data.transferStatus === 'moved-from-abc' && (
          <div>
            <label className="block text-sm font-medium">Transferred From Kennel</label>
            <input readOnly className="mt-1 w-full rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 border-gray-200 dark:border-gray-800 opacity-50 cursor-not-allowed" value={data.transferredFromKennel || ''} />
          </div>
        )}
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
        <div>
          <label className="block text-sm font-medium">Release Date</label>
          <input type="date" className="mt-1 w-full rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 border-gray-200 dark:border-gray-800" value={data.releaseDate ? String(data.releaseDate).slice(0,10) : ''} onChange={e => set('releaseDate', e.target.value)} />
        </div>
        <div>
          <label className="block text-sm font-medium">Last Drip Date/Time</label>
          <input type="datetime-local" className="mt-1 w-full rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 border-gray-200 dark:border-gray-800" value={formatDateForInput(data.lastDripTime)} onChange={e => set('lastDripTime', e.target.value)} />
        </div>
      </section>

      {data._id && data.admissionDate ? (
        <section className="border-t border-gray-200 dark:border-gray-800 pt-6">
          <TreatmentList
            admissionDate={new Date(data.admissionDate)}
            releaseDate={data.releaseDate ? new Date(data.releaseDate) : undefined}
            treatments={data.treatments || []}
            onTreatmentChange={handleTreatmentUpdate}
            userDesignation={user?.designation}
            transferDate={data.transferLink?.transferDate ? new Date(data.transferLink.transferDate) : undefined}
            isTransferredFromAbc={data.transferStatus === 'moved-from-abc'}
          />
        </section>
      ) : null}

      <div className="flex items-center justify-end gap-3">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="rounded-md border px-4 py-2 text-sm font-medium text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 border-gray-200 dark:border-gray-800 transition-colors"
          >
            Cancel
          </button>
        )}
        <LoadingButton type="submit" variant="primary" disabled={isLocked}>
          Save Dog
        </LoadingButton>
      </div>

      {/* Share Dialog */}
      {data._id ? (
        <ShareDialog
          open={showShareDialog}
          dog={data as DogDocument}
          onClose={() => setShowShareDialog(false)}
        />
      ) : null}
    </form>
  )
}


