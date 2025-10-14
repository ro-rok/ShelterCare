'use client'
import { useState } from 'react'
import Loader from './Loader'
import LoadingButton from './LoadingButton'
import SkeletonLoader, { DogCardSkeleton, TableSkeleton } from './SkeletonLoader'
import { useLoading } from './LoadingProvider'
import { useApi } from '@/hooks/useApi'

// Example component showing different loading patterns
export default function ExampleUsage() {
  const [localLoading, setLocalLoading] = useState(false)
  const { showLoader, hideLoader } = useLoading()
  const { execute: fetchData, loading: apiLoading, data } = useApi()

  const handleGlobalLoader = () => {
    showLoader('Processing your request...')
    setTimeout(() => {
      hideLoader()
    }, 3000)
  }

  const handleApiCall = async () => {
    await fetchData('/api/dogs', { 
      loadingText: 'Fetching dogs...',
      showLoader: true 
    })
  }

  const handleLocalLoading = async () => {
    setLocalLoading(true)
    await new Promise(resolve => setTimeout(resolve, 2000))
    setLocalLoading(false)
  }

  return (
    <div className="max-w-4xl mx-auto p-6 space-y-8">
      <h1 className="text-3xl font-bold text-center mb-8">Loading Components Demo</h1>
      
      {/* Different loader variants */}
      <section className="space-y-4">
        <h2 className="text-xl font-semibold">Loader Variants</h2>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-6 p-6 bg-gray-50 dark:bg-gray-800 rounded-lg">
          <div className="text-center">
            <Loader variant="spinner" size="lg" />
            <p className="text-sm mt-2">Spinner</p>
          </div>
          <div className="text-center">
            <Loader variant="dots" size="lg" />
            <p className="text-sm mt-2">Dots</p>
          </div>
          <div className="text-center">
            <Loader variant="pulse" size="lg" />
            <p className="text-sm mt-2">Pulse</p>
          </div>
          <div className="text-center">
            <Loader variant="bars" size="lg" />
            <p className="text-sm mt-2">Bars</p>
          </div>
        </div>
      </section>

      {/* Loading buttons */}
      <section className="space-y-4">
        <h2 className="text-xl font-semibold">Loading Buttons</h2>
        <div className="flex flex-wrap gap-4">
          <LoadingButton 
            onClick={handleGlobalLoader}
            variant="primary"
          >
            Show Global Loader
          </LoadingButton>
          
          <LoadingButton 
            onClick={handleApiCall}
            loading={apiLoading}
            loadingText="Fetching..."
            variant="secondary"
          >
            API Call with Loader
          </LoadingButton>
          
          <LoadingButton 
            onClick={handleLocalLoading}
            loading={localLoading}
            loadingText="Processing..."
            variant="danger"
          >
            Local Loading
          </LoadingButton>
        </div>
      </section>

      {/* Skeleton loaders */}
      <section className="space-y-4">
        <h2 className="text-xl font-semibold">Skeleton Loaders</h2>
        <div className="space-y-6">
          <div>
            <h3 className="text-lg font-medium mb-3">Dog Card Skeleton</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <DogCardSkeleton />
              <DogCardSkeleton />
            </div>
          </div>
          
          <div>
            <h3 className="text-lg font-medium mb-3">Table Skeleton</h3>
            <TableSkeleton />
          </div>
          
          <div>
            <h3 className="text-lg font-medium mb-3">Text Skeleton</h3>
            <div className="space-y-2">
              <SkeletonLoader variant="text" className="h-4 w-3/4" />
              <SkeletonLoader variant="text" className="h-4 w-1/2" />
              <SkeletonLoader variant="text" className="h-4 w-5/6" />
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}

// Usage examples for your existing components:

/* 
// In any component, you can now use:

import { useLoading } from '@/components/LoadingProvider'
import { useApi } from '@/hooks/useApi'
import LoadingButton from '@/components/LoadingButton'
import SkeletonLoader, { DogCardSkeleton } from '@/components/SkeletonLoader'

function MyComponent() {
  const { showLoader, hideLoader } = useLoading()
  const { execute, loading, data } = useApi('/api/dogs')

  const handleSubmit = async (formData) => {
    showLoader('Saving dog information...')
    try {
      await execute('/api/dogs', {
        method: 'POST',
        body: JSON.stringify(formData)
      })
    } finally {
      hideLoader()
    }
  }

  if (loading) {
    return <DogCardSkeleton />
  }

  return (
    <div>
      <LoadingButton onClick={handleSubmit}>
        Save Dog
      </LoadingButton>
    </div>
  )
}
*/
