'use client'
import { createContext, useContext, useState, ReactNode } from 'react'
import Loader from './Loader'

interface LoadingContextType {
  isLoading: boolean
  loadingText: string
  showLoader: (text?: string) => void
  hideLoader: () => void
}

const LoadingContext = createContext<LoadingContextType | undefined>(undefined)

export function useLoading() {
  const context = useContext(LoadingContext)
  if (!context) {
    throw new Error('useLoading must be used within a LoadingProvider')
  }
  return context
}

interface LoadingProviderProps {
  children: ReactNode
}

export default function LoadingProvider({ children }: LoadingProviderProps) {
  const [isLoading, setIsLoading] = useState(false)
  const [loadingText, setLoadingText] = useState('')

  const showLoader = (text?: string) => {
    setLoadingText(text || 'Loading...')
    setIsLoading(true)
  }

  const hideLoader = () => {
    setIsLoading(false)
    setLoadingText('')
  }

  return (
    <LoadingContext.Provider value={{ isLoading, loadingText, showLoader, hideLoader }}>
      {children}
      {isLoading && (
        <Loader 
          variant="spinner" 
          size="lg" 
          overlay 
          text={loadingText}
        />
      )}
    </LoadingContext.Provider>
  )
}
