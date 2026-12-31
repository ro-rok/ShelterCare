'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import UploadButton from './UploadButton'
import DetachDocumentButton from './DetachDocumentButton'
import PdfUpload from './PdfUpload'
import LoadingButton from './LoadingButton'
import TreatmentList from './TreatmentList'
import TransferPopup from './TransferPopup'
import ShareDialog from './ShareDialog'
import toast from 'react-hot-toast'
import Image from 'next/image'
import { isDaySix } from '@/utils/treatment'
import type { DogDocument } from '@/models/Dog'
import { toDateTimeInput } from '@/lib/domain/calendar'
import { request, newIdempotencyKey } from '@/lib/client/api'
import { createPayload, dateInput, updatePayload, useCaseForm } from '@/lib/client/useCaseForm'
import { documentContentPath } from '@/lib/documents/references'

type FormDog = Partial<DogDocument>

const DEFAULTS: FormDog = {
  name: '',
  tokenNumber: '',
  age: undefined,
  gender: undefined,
  identificationMark: '',
  photos: [],
  pickupLocality: '',
  feederName: '',
  feederContact: '',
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
  caseType: 'abc',
  gpsPickupLocationPhoto: '',
  gpsDropLocationPhoto: '',
  pickupBy: '',
  dropBackBy: '',
  microchipNumber: ''
}

export default function AbcForm({ initial, onSaved, onCancel }: { initial?: Partial<FormDog>, onSaved: (dog: DogDocument) => void, onCancel?: () => void }) {
  const router = useRouter()
  const [user, setUser] = useState<{ designation: string; is_admin: boolean } | null>(null)
  const [showTransferPopup, setShowTransferPopup] = useState(false)
  const [showShareDialog, setShowShareDialog] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const admissionKey = useRef<string | null>(null)

  const { data, base, setData, rebase } = useCaseForm<FormDog>(DEFAULTS, initial)
  const treatmentDirty = useRef(false)
  const onTreatmentDirty = useCallback((dirty: boolean) => { treatmentDirty.current = dirty }, [])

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

  // Check if dog is on day 6 and show transfer popup to doctors
  useEffect(() => {
    if (
      base._id &&
      base.admissionDate &&
      base.caseType === 'abc' &&
      base.status === 'active' &&
      base.transferStatus !== 'moved-to-ipd' &&
      user?.designation === 'doctor' &&
      isDaySix(new Date(base.admissionDate))
    ) {
      setShowTransferPopup(true)
    }
  }, [base._id, base.admissionDate, base.caseType, base.status, base.transferStatus, user?.designation])

  const set = (k: keyof FormDog, v: unknown) => setData((prev: FormDog) => ({ ...prev, [k]: v }))
  const setNested = (k: keyof FormDog, sub: string, v: unknown) => setData((prev: FormDog) => ({ ...prev, [k]: { ...(prev[k] as any), [sub]: v } }))

  const isLocked = base.status === 'released' || base.status === 'deceased' || base.transferStatus === 'moved-to-ipd' || !!base.archivedAt
  // Intake may record examination facts, but only doctors may change clinical data after admission.
  const clinicalLocked = user?.designation !== 'doctor' && !!data._id

  const validateKennelCluster = (value: string): boolean => {
    const pattern = /^(KL|CL)-\d+$/i
    return pattern.test(value)
  }

  const transferKey = useRef<string | null>(null)

  const handleTransferConfirm = async (severity: string) => {
    if (!base._id) throw new Error('Dog ID is required for transfer')
    transferKey.current ??= newIdempotencyKey()
    const result = await request<{ abcRecord: DogDocument }>(`/api/dogs/${base._id}/transfer-to-ipd`, {
      method: 'POST',
      headers: { 'Idempotency-Key': transferKey.current },
      body: { severity, expectedVersion: base.version ?? 0 },
    })
    transferKey.current = null
    setShowTransferPopup(false)
    onSaved(result.abcRecord)
  }

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (submitting) return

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

    if (treatmentDirty.current) {
      toast.error('Save or clear the treatment entry first')
      return
    }

    setSubmitting(true)
    try {
      let saved: DogDocument
      if (data._id) {
        saved = await request<DogDocument>(`/api/dogs/${data._id}`, { method: 'PUT', body: { ...updatePayload(base, data), expectedVersion: data.version ?? base.version ?? 0 } })
      } else {
        // Stable across retries of this intended creation, so a lost response cannot duplicate the animal.
        admissionKey.current ??= newIdempotencyKey()
        saved = await request<DogDocument>('/api/dogs', {
          method: 'POST',
          headers: { 'Idempotency-Key': admissionKey.current },
          body: createPayload(data),
        })
        admissionKey.current = null
      }
      toast.success('ABC dog saved')
      onSaved(saved)
    } catch (err: unknown) {
      const error = err as Error
      toast.error(error.message || 'Error')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-6">
      {/* Linked Record Navigation */}
      {data.transferStatus === 'moved-to-ipd' && data.transferLink?.linkedRecordId && (
        <div className="rounded-md border border-blue-200 bg-blue-50 dark:bg-blue-900/20 dark:border-blue-800 px-4 py-3 flex items-center justify-between">
          <div>
            <p className="text-sm text-blue-800 dark:text-blue-200 font-medium">This dog has been transferred to IPD</p>
            <p className="text-xs text-blue-600 dark:text-blue-300 mt-1">View the IPD record for current treatment details</p>
          </div>
          <button
            type="button"
            onClick={() => router.push(`/dogs/${String(data.transferLink?.linkedRecordId)}`)}
            className="ml-4 rounded-md bg-blue-600 text-white px-3 py-2 text-sm font-medium hover:bg-blue-700 transition-colors whitespace-nowrap"
          >
            View IPD Record
          </button>
        </div>
      )}

      {/* Record Locked Banner */}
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
                {data.archivedAt && 'This record is archived. No changes can be made.'}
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
          <label className="block text-sm font-medium">Token Number *</label>
          <input required type="number" disabled={isLocked} className="mt-1 w-full rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 border-gray-200 dark:border-gray-800 disabled:opacity-50 disabled:cursor-not-allowed" value={data.tokenNumber || ''} onChange={e => set('tokenNumber', e.target.value)} />
        </div>
        <div>
          <label className="block text-sm font-medium">Age Group</label>
          <div className="mt-1 flex items-center gap-3 text-sm">
            <label className="flex items-center gap-2"><input type="radio" name="age" checked={data.age === 2} onChange={() => set('age', 2)} /> 0-3 (Years)</label>
            <label className="flex items-center gap-2"><input type="radio" name="age" checked={data.age === 6} onChange={() => set('age', 6)} /> 4-8 (Years)</label>
            <label className="flex items-center gap-2"><input type="radio" name="age" checked={data.age === 9} onChange={() => set('age', 9)} /> 8+ (Years)</label>
          </div>
        </div>
        <div>
          <label className="block text-sm font-medium">Gender</label>
          <div className="mt-1 flex gap-3 text-sm">
            <label className="flex items-center gap-2"><input type="radio" checked={data.gender==='male'} onChange={() => set('gender','male')} /> Male</label>
            <label className="flex items-center gap-2"><input type="radio" checked={data.gender==='female'} onChange={() => set('gender','female')} /> Female</label>
          </div>
        </div>
        <div className="md:col-span-2">
          <label className="block text-sm font-medium mb-2">Photos *</label>
          <div className="flex flex-wrap items-center gap-3">
            {data.photos?.map((u: string) => (
              <div key={u} className="flex flex-col items-start gap-1">
                <Image src={documentContentPath(u)} unoptimized alt="photo" width={64} height={64} className="h-16 w-16 rounded object-cover border border-gray-200 dark:border-gray-800" />
                {user?.designation === 'doctor' && data._id ? (
                  <DetachDocumentButton
                    reference={u}
                    field="photos"
                    recordId={String(data._id)}
                    caseVersion={data.version ?? base.version ?? 0}
                    attached={Boolean((base.photos || []).includes(u))}
                    onDetached={(serverDetached, refreshed) => {
                      const removePhoto = (prev: FormDog) => ({
                        ...prev,
                        photos: (prev.photos || []).filter((item: string) => item !== u),
                        version: serverDetached && !refreshed ? (prev.version ?? 0) + 1 : prev.version,
                      })
                      if (serverDetached && refreshed) {
                        rebase(refreshed)
                        setData(removePhoto)
                      } else setData(removePhoto)
                    }}
                  />
                ) : null}
              </div>
            ))}
            <UploadButton field="photos" label="Upload Photo" onUploaded={url => set('photos', [...(data.photos||[]), url])} />
          </div>
        </div>
        <div className="md:col-span-2">
          <label className="block text-sm font-medium mb-2">GPS Pickup Location Photo</label>
          <div className="flex flex-wrap items-center gap-3">
            {data.gpsPickupLocationPhoto && (
              <div className="relative">
                <Image src={documentContentPath(data.gpsPickupLocationPhoto)} unoptimized alt="GPS Pickup Location" width={64} height={64} className="h-16 w-16 rounded object-cover border border-gray-200 dark:border-gray-800" />
                <div className="absolute -top-2 -right-2 bg-white rounded-full">
                  {(!data._id || base.gpsPickupLocationPhoto !== data.gpsPickupLocationPhoto || user?.designation === 'doctor') ? (
                    <DetachDocumentButton
                      reference={data.gpsPickupLocationPhoto}
                      field="gpsPickupLocationPhoto"
                      recordId={String(data._id)}
                      caseVersion={data.version ?? base.version ?? 0}
                      attached={Boolean(data._id && base.gpsPickupLocationPhoto === data.gpsPickupLocationPhoto)}
                      onDetached={(serverDetached, refreshed) => {
                        if (serverDetached && refreshed) {
                          rebase(refreshed)
                          setData((prev: FormDog) => ({ ...prev, gpsPickupLocationPhoto: '' }))
                        } else setData((prev: FormDog) => ({ ...prev, gpsPickupLocationPhoto: '', version: serverDetached ? (prev.version ?? 0) + 1 : prev.version }))
                      }}
                    />
                  ) : null}
                </div>
              </div>
            )}
            {!data.gpsPickupLocationPhoto && (
              <UploadButton field="gpsPickupLocationPhoto" label="Upload GPS Pickup Photo" onUploaded={url => set('gpsPickupLocationPhoto', url)} />
            )}
          </div>
        </div>
        <div className="md:col-span-2">
          <label className="block text-sm font-medium mb-2">GPS Drop Location Photo</label>
          <div className="flex flex-wrap items-center gap-3">
            {data.gpsDropLocationPhoto && (
              <div className="relative">
                <Image src={documentContentPath(data.gpsDropLocationPhoto)} unoptimized alt="GPS Drop Location" width={64} height={64} className="h-16 w-16 rounded object-cover border border-gray-200 dark:border-gray-800" />
                <div className="absolute -top-2 -right-2 bg-white rounded-full">
                  {(!data._id || base.gpsDropLocationPhoto !== data.gpsDropLocationPhoto || user?.designation === 'doctor') ? (
                    <DetachDocumentButton
                      reference={data.gpsDropLocationPhoto}
                      field="gpsDropLocationPhoto"
                      recordId={String(data._id)}
                      caseVersion={data.version ?? base.version ?? 0}
                      attached={Boolean(data._id && base.gpsDropLocationPhoto === data.gpsDropLocationPhoto)}
                      onDetached={(serverDetached, refreshed) => {
                        if (serverDetached && refreshed) {
                          rebase(refreshed)
                          setData((prev: FormDog) => ({ ...prev, gpsDropLocationPhoto: '' }))
                        } else setData((prev: FormDog) => ({ ...prev, gpsDropLocationPhoto: '', version: serverDetached ? (prev.version ?? 0) + 1 : prev.version }))
                      }}
                    />
                  ) : null}
                </div>
              </div>
            )}
            {!data.gpsDropLocationPhoto && (
              <UploadButton field="gpsDropLocationPhoto" label="Upload GPS Drop Photo" onUploaded={url => set('gpsDropLocationPhoto', url)} />
            )}
          </div>
        </div>
        <div>
          <label className="block text-sm font-medium">Name of Feeder/Caretaker *</label>
          <input required className="mt-1 w-full rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 border-gray-200 dark:border-gray-800" value={data.feederName || ''} onChange={e => set('feederName', e.target.value)} />
        </div>
        <div>
          <label className="block text-sm font-medium">Caretaker Contact Number *</label>
          <input required className="mt-1 w-full rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 border-gray-200 dark:border-gray-800" value={data.feederContact || ''} onChange={e => set('feederContact', e.target.value)} />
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
          <input required type="date" className="mt-1 w-full rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 border-gray-200 dark:border-gray-800" disabled={!!data._id} title={data._id ? 'Changing the admission date needs an audited correction' : undefined} value={dateInput(data.admissionDate)} onChange={e => set('admissionDate', e.target.value)} />
        </div>
        <div>
          <label className="block text-sm font-medium">Type *</label>
          <div className="mt-1 flex items-center gap-3 text-sm">
            <label className="flex items-center gap-2"><input required type="radio" name="kennelClusterType" checked={data.kennelCluster?.startsWith('KL-')} onChange={() => set('kennelCluster', data.kennelCluster?.replace(/^(KL|CL)-/, '') ? `KL-${data.kennelCluster?.replace(/^(KL|CL)-/, '')}` : 'KL-')} /> Kennel (KL)</label>
            <label className="flex items-center gap-2"><input required type="radio" name="kennelClusterType" checked={data.kennelCluster?.startsWith('CL-')} onChange={() => set('kennelCluster', data.kennelCluster?.replace(/^(KL|CL)-/, '') ? `CL-${data.kennelCluster?.replace(/^(KL|CL)-/, '')}` : 'CL-')} /> Cluster (CL)</label>
          </div>
          <input required type="number" className="mt-2 w-full rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 border-gray-200 dark:border-gray-800" value={data.kennelCluster?.replace(/^(KL|CL)-/, '') || ''} onChange={e => {
            const num = e.target.value
            const prefix = data.kennelCluster?.startsWith('CL-') ? 'CL' : 'KL'
            set('kennelCluster', num ? `${prefix}-${num}` : prefix)
          }} placeholder="123" />
        </div>
        <div>
          <label className="block text-sm font-medium">Date of Release</label>
          <input disabled type="date" className="mt-1 w-full rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 border-gray-200 dark:border-gray-800 opacity-50" value={dateInput(data.releaseDate)} />
          <p className="text-xs text-gray-500 mt-1">Auto-filled when status changes to released</p>
        </div>
        <div>
          <label className="block text-sm font-medium">Microchipped</label>
          <div className="mt-1 flex items-center gap-3 text-sm">
            <label className="flex items-center gap-2"><input type="radio" name="microchipped" disabled={clinicalLocked} checked={data.microchipped === true} onChange={() => set('microchipped', true)} /> Yes</label>
            <label className="flex items-center gap-2"><input type="radio" name="microchipped" disabled={clinicalLocked} checked={data.microchipped === false} onChange={() => set('microchipped', false)} /> No</label>
          </div>
        </div>
        {data.microchipped === true && (
          <div>
            <label className="block text-sm font-medium">Microchip Number</label>
            <input type="text" disabled={clinicalLocked} className="mt-1 w-full rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 border-gray-200 dark:border-gray-800 disabled:opacity-50" value={data.microchipNumber || ''} onChange={e => set('microchipNumber', e.target.value)} placeholder="Enter microchip number" />
          </div>
        )}
        <div>
          <label className="block text-sm font-medium">Identifying Mark *</label>
          <input required className="mt-1 w-full rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 border-gray-200 dark:border-gray-800" value={data.identificationMark || ''} onChange={e => set('identificationMark', e.target.value)} />
        </div>
        <div>
          <label className="block text-sm font-medium">Pickup By *</label>
          <input required className="mt-1 w-full rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 border-gray-200 dark:border-gray-800" value={data.pickupBy || ''} onChange={e => set('pickupBy', e.target.value)} placeholder="Name of person who picked up the dog" />
        </div>
        <div>
          <label className="block text-sm font-medium">Drop Back By {data.status !== 'released' && <span className="text-xs text-gray-500">(Entered when releasing)</span>}</label>
          <input disabled={data.status !== 'released'} className="mt-1 w-full rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 border-gray-200 dark:border-gray-800 disabled:opacity-50" value={data.dropBackBy || ''} onChange={e => set('dropBackBy', e.target.value)} placeholder="Name of person who dropped back the dog" />
        </div>
        <div>
          <label className="block text-sm font-medium">Vaccination Status</label>
          <div className="mt-1 flex items-center gap-3 text-sm">
            <label className="flex items-center gap-2"><input type="radio" disabled={clinicalLocked} checked={!!data.vaccination?.known} onChange={() => setNested('vaccination','known', true)} /> Known</label>
            <label className="flex items-center gap-2"><input type="radio" disabled={clinicalLocked} checked={!data.vaccination?.known} onChange={() => setNested('vaccination','known', false)} /> Unknown</label>
          </div>
          {data.vaccination?.known ? (
            <div className="mt-2 flex items-center gap-4 text-sm">
              <label className="flex items-center gap-2"><input type="checkbox" disabled={clinicalLocked} checked={!!data.vaccination?.rabies} onChange={e => setNested('vaccination','rabies', e.target.checked)} /> Rabies</label>
              <label className="flex items-center gap-2"><input type="checkbox" disabled={clinicalLocked} checked={!!data.vaccination?.nineInOne} onChange={e => setNested('vaccination','nineInOne', e.target.checked)} /> 9-in-1</label>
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
          <label className="block text-sm font-medium">Treatment {user?.designation==='paravet' && <span className="text-xs text-gray-500">(Admin/Doctor only)</span>}</label>
          <textarea rows={3} disabled={user?.designation !== 'doctor'} className="mt-1 w-full rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 border-gray-200 dark:border-gray-800 disabled:opacity-50" value={data.remarks || ''} onChange={e => set('remarks', e.target.value)} placeholder={user?.designation==='paravet' ? 'Only admins/doctors can add remarks' : ''} />
        </div>
        <div>
          <label className="block text-sm font-medium">Blood Test</label>
          <div className="mt-1 flex items-center gap-3 text-sm">
            <label className="flex items-center gap-2"><input type="radio" disabled={user?.designation !== 'doctor'} checked={!!data.bloodTest?.required} onChange={() => set('bloodTest', { ...(data.bloodTest||{}), required: true })} /> Yes</label>
            <label className="flex items-center gap-2"><input type="radio" disabled={user?.designation !== 'doctor'} checked={!data.bloodTest?.required} onChange={() => set('bloodTest', { ...(data.bloodTest||{}), required: false })} /> No</label>
          </div>
        </div>
        <div>
          <label className="block text-sm font-medium">Surgery Date/Time</label>
          <input type="datetime-local" disabled={user?.designation !== 'doctor'} className="mt-1 w-full rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 border-gray-200 dark:border-gray-800 disabled:opacity-50" value={toDateTimeInput(data.surgeryTime)} onChange={e => set('surgeryTime', e.target.value)} />
        </div>
        <div className="md:col-span-2">
          <label className="block text-sm font-medium mb-2">Blood Test Reports</label>
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-3">
              {(data.bloodTest?.reports||[]).map((r, idx: number) => (
                <div key={idx} className="flex items-center gap-1">
                  <a href={documentContentPath(r.url)} target="_blank" rel="noreferrer" className="px-2 py-1 text-xs rounded border border-gray-200 dark:border-gray-800">{r.filename}</a>
                  {user?.designation === 'doctor' && (
                    <DetachDocumentButton
                      reference={r.url}
                      field="bloodTest.reports"
                      recordId={String(data._id)}
                      caseVersion={data.version ?? base.version ?? 0}
                      attached={Boolean(data._id && (base.bloodTest?.reports || []).some(report => report.url === r.url))}
                      onDetached={(serverDetached, refreshed) => {
                        const removeReport = (prev: FormDog) => ({
                          ...prev,
                          bloodTest: { ...(prev.bloodTest || { required: false }), reports: (prev.bloodTest?.reports || []).filter(report => report.url !== r.url) },
                          version: serverDetached && !refreshed ? (prev.version ?? 0) + 1 : prev.version,
                        })
                        if (serverDetached && refreshed) {
                          rebase(refreshed)
                          setData(removeReport)
                        } else setData(removeReport)
                      }}
                    />
                  )}
                </div>
              ))}
            </div>
            <div>
              {user?.designation === 'doctor' && (
                <PdfUpload onUploaded={(r)=> set('bloodTest', { ...(data.bloodTest||{}), reports: [ ...(data.bloodTest?.reports||[]), r ] })} />
              )}
            </div>
          </div>
        </div>
        <div className="md:col-span-2">
          <label className="block text-sm font-medium mb-2">Prescription PDFs</label>
          <div className="flex flex-wrap items-center gap-2 mb-2">
            {(data.prescriptionPdfs || []).map((url: string, i: number) => (
              <div key={i} className="flex items-center gap-1 border rounded px-2 py-1 border-gray-200 dark:border-gray-800">
                <a href={documentContentPath(url)} target="_blank" rel="noreferrer" className="text-xs text-blue-600 hover:underline truncate max-w-40">
                  {url.split('/').pop()}
                </a>
                {user?.designation === 'doctor' && (
                  <DetachDocumentButton
                    reference={url}
                    field="prescriptionPdfs"
                    recordId={String(data._id)}
                    caseVersion={data.version ?? base.version ?? 0}
                    attached={Boolean(data._id && (base.prescriptionPdfs || []).includes(url))}
                    onDetached={(serverDetached, refreshed) => {
                      const removePdf = (prev: FormDog) => ({
                        ...prev,
                        prescriptionPdfs: (prev.prescriptionPdfs || []).filter((item: string) => item !== url),
                        version: serverDetached && !refreshed ? (prev.version ?? 0) + 1 : prev.version,
                      })
                      if (serverDetached && refreshed) {
                        rebase(refreshed)
                        setData(removePdf)
                      } else setData(removePdf)
                    }}
                  />
                )}
              </div>
            ))}
          </div>
          {user?.designation === 'doctor' && (
            <PdfUpload field="prescriptionPdfs" label="Add Prescription PDF" onUploaded={r => set('prescriptionPdfs', [...(data.prescriptionPdfs || []), r.url])} />
          )}
        </div>
        <div className="md:col-span-2">
          <label className="block text-sm font-medium mb-2">Prescription Images</label>
          <div className="flex flex-wrap gap-2 mb-2">
            {(data.prescriptionImages || []).map((url: string, i: number) => (
              <div key={i} className="flex items-center gap-2 border rounded p-2 border-gray-200 dark:border-gray-800">
                <Image src={documentContentPath(url)} unoptimized alt="Prescription" width={64} height={64} className="h-16 w-16 object-cover rounded" />
                <div className="flex-1 min-w-0">
                  <a href={documentContentPath(url)} target="_blank" rel="noreferrer" className="text-xs text-blue-600 hover:underline truncate block">
                    {url.split('/').pop()}
                  </a>
                  {user?.designation === 'doctor' && (
                    <DetachDocumentButton
                      reference={url}
                      field="prescriptionImages"
                      recordId={String(data._id)}
                      caseVersion={data.version ?? base.version ?? 0}
                      attached={Boolean(data._id && (base.prescriptionImages || []).includes(url))}
                      onDetached={(serverDetached, refreshed) => {
                        if (serverDetached && refreshed) {
                          rebase(refreshed)
                          setData((prev: FormDog) => ({ ...prev, prescriptionImages: (prev.prescriptionImages || []).filter((item: string) => item !== url) }))
                        } else setData((prev: FormDog) => ({
                          ...prev,
                          prescriptionImages: (prev.prescriptionImages || []).filter((item: string) => item !== url),
                          version: serverDetached ? (prev.version ?? 0) + 1 : prev.version,
                        }))
                      }}
                    />
                  )}
                </div>
              </div>
            ))}
          </div>
          <UploadButton field="prescriptionImages" label={'Add Prescription Images'} onUploaded={url => set('prescriptionImages', [...(data.prescriptionImages || []), url])} />
        </div>

        {(data.generalCondition||[]).some((c:string)=>['CKD','Liver Failure'].includes(c)) ? (
          <>
            <div>
              <label className="block text-sm font-medium">Last Blood Test Date</label>
              <input type="date" className="mt-1 w-full rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 border-gray-200 dark:border-gray-800" disabled={user?.designation !== 'doctor'} value={data.bloodTest?.lastReportDate ? String(data.bloodTest.lastReportDate).slice(0,10) : ''} onChange={e => set('bloodTest', { ...(data.bloodTest||{}), lastReportDate: e.target.value })} />
            </div>
            <div>
              <label className="block text-sm font-medium">Last Drip Date/Time</label>
              <input type="datetime-local" className="mt-1 w-full rounded-md border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 border-gray-200 dark:border-gray-800" value={toDateTimeInput(data.lastDripTime)} onChange={e => set('lastDripTime', e.target.value)} />
            </div>
          </>
        ) : null}
      </section>

      {data._id && data.admissionDate ? (
        <section className="border-t border-gray-200 dark:border-gray-800 pt-6">
          <TreatmentList
            record={base}
            onRecordSaved={onSaved}
            onDirtyChange={onTreatmentDirty}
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
        <LoadingButton type="submit" variant="primary" disabled={isLocked} loading={submitting} loadingText="Saving...">
          Save ABC Dog
        </LoadingButton>
      </div>

      {/* Transfer Popup for day 6 dogs */}
      {data._id && (
        <TransferPopup
          open={showTransferPopup}
          dog={data as DogDocument}
          onConfirm={handleTransferConfirm}
          onCancel={() => setShowTransferPopup(false)}
        />
      ) as any}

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

