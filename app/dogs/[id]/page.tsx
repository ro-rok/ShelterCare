'use client'
import { useEffect, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import IpdOpdForm from '@/components/IpdOpdForm'
import AbcForm from '@/components/AbcForm'
import DogActionButtons from '@/components/DogActionButtons'
import toast from 'react-hot-toast'
import type { DogDocument } from '@/models/Dog'

export default function DogDetailPage() {
  const params = useParams()
  const router = useRouter()
  const id = params.id as string
  const [dog, setDog] = useState<DogDocument | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const load = async () => {
      try {
        const res = await fetch(`/api/dogs/${id}`)
        if (!res.ok) {
          toast.error('Dog not found')
          router.push('/dogs')
          return
        }
        const json = await res.json()
        setDog(json)
      } catch (e) {
        toast.error('Failed to load dog')
        router.push('/dogs')
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [id, router])

  if (loading) {
    return (
      <main className="mx-auto max-w-6xl p-6">
        <div className="animate-pulse space-y-4">
          <div className="h-8 bg-gray-200 dark:bg-gray-800 rounded w-1/3"></div>
          <div className="h-96 bg-gray-200 dark:bg-gray-800 rounded"></div>
        </div>
      </main>
    )
  }

  if (!dog) {
    return (
      <main className="mx-auto max-w-6xl p-6">
        <div className="text-center py-12">
          <p className="text-gray-500">Dog not found</p>
        </div>
      </main>
    )
  }

  return (
    <main className="mx-auto max-w-6xl p-6 space-y-6 page-transition">
      {/* Header */}
      <div className="flex items-center gap-3">
        <button
          onClick={() => router.back()}
          className="inline-flex items-center gap-2 text-sm text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
          </svg>
          Back
        </button>
        <h1 className="text-3xl font-bold text-gray-900 dark:text-white">{dog.name || 'Unnamed Dog'}</h1>
      </div>

      {/* Action Buttons */}
      <div className="rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-6">
        <DogActionButtons
          dog={dog}
          onStatusChange={(updated: DogDocument) => {
            setDog(updated)
            toast.success('Dog status updated')
          }}
        />
      </div>

      {/* Form */}
      <div className="rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-6">
        {dog.caseType === 'abc' ? (
          <AbcForm
            initial={dog}
            onSaved={(updated: DogDocument) => {
              setDog(updated)
              toast.success('Dog updated')
            }}
            onCancel={() => router.back()}
          />
        ) : (
          <IpdOpdForm
            initial={dog}
            onSaved={(updated: DogDocument) => {
              setDog(updated)
              toast.success('Dog updated')
            }}
            onCancel={() => router.back()}
          />
        )}
      </div>
    </main>
  )
}
