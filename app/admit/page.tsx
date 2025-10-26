'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import IpdOpdForm from '@/components/IpdOpdForm'
import AbcForm from '@/components/AbcForm'
import type { DogDocument } from '@/models/Dog'

export default function AdmitPage() {
  const router = useRouter()
  const [activeTab, setActiveTab] = useState<'ipd-opd' | 'abc'>('ipd-opd')

  const handleSaved = (dog: DogDocument) => {
    // Navigate to dashboard immediately after save
    router.push('/')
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
    </main>
  )
}


