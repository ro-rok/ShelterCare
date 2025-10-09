'use client'
import { useState } from 'react'
import DogForm from '@/components/DogForm'
import Modal from '@/components/Modal'

export default function AdmitPage() {
  const [created, setCreated] = useState<any | null>(null)
  return (
    <main className="mx-auto max-w-4xl p-6 page-transition">
      <h1 className="mb-4 text-2xl font-semibold">New Admission</h1>
      <DogForm onSaved={setCreated} />
      <Modal open={!!created} onClose={()=> setCreated(null)} title="Prescription Preview">
        {created?.prescriptionImages && created.prescriptionImages.length > 0 ? (
          <div className="space-y-3">
            {created.prescriptionImages.map((url: string, i: number) => (
              <img key={i} src={url} alt={`Prescription ${i+1}`} className="max-h-[70vh] w-full rounded object-contain" />
            ))}
          </div>
        ) : (
          <div className="text-sm text-gray-500">No prescription images uploaded yet.</div>
        )}
      </Modal>
    </main>
  )
}


