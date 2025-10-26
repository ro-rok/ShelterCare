'use client'
import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import IpdOpdForm from '@/components/IpdOpdForm'
import AbcForm from '@/components/AbcForm'
import Modal from '@/components/Modal'
import Image from 'next/image'
import type { DogDocument } from '@/models/Dog'

export default function AdmitPage() {
  const router = useRouter()
  const [activeTab, setActiveTab] = useState<'ipd-opd' | 'abc'>('ipd-opd')
  const [created, setCreated] = useState<DogDocument | null>(null)

  const handleSaved = (dog: DogDocument) => {
    setCreated(dog)
    // Navigate to dashboard after 2 seconds
    setTimeout(() => {
      router.push('/')
    }, 2000)
  }

  return (
    <main className="mx-auto max-w-4xl p-6 page-transition">
      <div className="flex items-center justify-between mb-4">
        <h1 className="text-2xl font-semibold">New Admission</h1>
        <button
          onClick={() => router.push('/')}
          className="rounded-md border px-4 py-2 text-sm font-medium text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 border-gray-200 dark:border-gray-800 transition-colors sm:hidden"
        >
          Cancel
        </button>
      </div>
      
      {/* Tab Navigation */}
      <div className="mb-6 border-b border-gray-200 dark:border-gray-800">
        <nav className="flex gap-1">
          <button
            onClick={() => setActiveTab('ipd-opd')}
            className={`px-4 py-2 text-sm font-medium rounded-t-lg transition-colors ${
              activeTab === 'ipd-opd'
                ? 'bg-blue-600 text-white'
                : 'text-gray-600 hover:text-gray-900 hover:bg-gray-100 dark:text-gray-300 dark:hover:text-gray-100'
            }`}
          >
            IPD/OPD
          </button>
          <button
            onClick={() => setActiveTab('abc')}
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

      {/* Tab Content */}
      {activeTab === 'ipd-opd' ? (
        <IpdOpdForm onSaved={handleSaved} onCancel={() => router.push('/')} />
      ) : (
        <AbcForm onSaved={handleSaved} onCancel={() => router.push('/')} />
      )}

      <Modal open={!!created} onClose={()=> setCreated(null)} title="Prescription Preview">
        {created?.prescriptionImages && created.prescriptionImages.length > 0 ? (
          <div className="space-y-3">
            {created.prescriptionImages.map((url: string, i: number) => (
              <Image key={i} src={url} alt={`Prescription ${i+1}`} width={800} height={600} className="max-h-[70vh] w-full rounded object-contain" />
            ))}
          </div>
        ) : (
          <div className="text-sm text-gray-500">No prescription images uploaded yet.</div>
        )}
      </Modal>
    </main>
  )
}


