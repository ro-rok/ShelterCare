'use client'
import { useState, useCallback } from 'react'
import { useLoading } from '@/components/LoadingProvider'

interface ApiOptions extends RequestInit {
  showLoader?: boolean
  loadingText?: string
}

interface ApiResponse<T = any> {
  data: T | null
  error: string | null
  loading: boolean
  execute: (url?: string, options?: ApiOptions) => Promise<T | null>
}

export function useApi<T = any>(
  defaultUrl?: string,
  defaultOptions?: ApiOptions
): ApiResponse<T> {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const { showLoader, hideLoader } = useLoading()

  const execute = useCallback(async (
    url: string = defaultUrl || '',
    options: ApiOptions = {}
  ): Promise<T | null> => {
    const { showLoader: shouldShowLoader = true, loadingText = 'Loading...', ...fetchOptions } = options
    
    try {
      setLoading(true)
      setError(null)
      
      if (shouldShowLoader) {
        showLoader(loadingText)
      }

      const response = await fetch(url, {
        headers: {
          'Content-Type': 'application/json',
          ...fetchOptions.headers,
        },
        ...fetchOptions,
      })

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`)
      }

      const result = await response.json()
      setData(result)
      return result
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'An error occurred'
      setError(errorMessage)
      return null
    } finally {
      setLoading(false)
      if (shouldShowLoader) {
        hideLoader()
      }
    }
  }, [defaultUrl, defaultOptions, showLoader, hideLoader])

  return { data, error, loading, execute }
}

// Specific hooks for common operations
export function useFetchDogs() {
  return useApi('/api/dogs')
}

export function useFetchDogStats() {
  return useApi('/api/dogs/stats')
}

export function useFetchUser() {
  return useApi('/api/auth/me')
}
