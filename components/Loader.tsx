'use client'
import { useEffect, useState } from 'react'

interface LoaderProps {
  size?: 'sm' | 'md' | 'lg' | 'xl'
  variant?: 'spinner' | 'dots' | 'pulse' | 'bars'
  color?: 'primary' | 'secondary' | 'white'
  text?: string
  overlay?: boolean
  className?: string
}

const sizeClasses = {
  sm: 'w-4 h-4',
  md: 'w-6 h-6', 
  lg: 'w-8 h-8',
  xl: 'w-12 h-12'
}

const colorClasses = {
  primary: 'text-blue-600 dark:text-blue-400',
  secondary: 'text-gray-600 dark:text-gray-400',
  white: 'text-white'
}

export default function Loader({ 
  size = 'md', 
  variant = 'spinner', 
  color = 'primary',
  text,
  overlay = false,
  className = ''
}: LoaderProps) {
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
  }, [])

  if (!mounted) {
    return overlay ? (
      <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center">
        <div className="bg-white dark:bg-gray-900 rounded-lg p-6 shadow-xl">
          <div className="w-8 h-8 border-2 border-blue-200 border-t-blue-600 rounded-full animate-spin"></div>
        </div>
      </div>
    ) : (
      <div className={`w-6 h-6 border-2 border-gray-200 border-t-gray-600 rounded-full animate-spin ${className}`}></div>
    )
  }

  const renderLoader = () => {
    const sizeClass = sizeClasses[size]
    const colorClass = colorClasses[color]

    switch (variant) {
      case 'dots':
        return (
          <div className={`flex space-x-1 ${className}`}>
            <div className={`${sizeClass} rounded-full bg-current ${colorClass} animate-bounce`} style={{ animationDelay: '0ms' }}></div>
            <div className={`${sizeClass} rounded-full bg-current ${colorClass} animate-bounce`} style={{ animationDelay: '150ms' }}></div>
            <div className={`${sizeClass} rounded-full bg-current ${colorClass} animate-bounce`} style={{ animationDelay: '300ms' }}></div>
          </div>
        )
      
      case 'pulse':
        return (
          <div className={`${sizeClass} rounded-full bg-current ${colorClass} animate-pulse ${className}`}></div>
        )
      
      case 'bars':
        return (
          <div className={`flex items-end space-x-1 ${className}`}>
            <div className={`w-1 bg-current ${colorClass} animate-pulse`} style={{ height: '20%', animationDelay: '0ms' }}></div>
            <div className={`w-1 bg-current ${colorClass} animate-pulse`} style={{ height: '40%', animationDelay: '100ms' }}></div>
            <div className={`w-1 bg-current ${colorClass} animate-pulse`} style={{ height: '60%', animationDelay: '200ms' }}></div>
            <div className={`w-1 bg-current ${colorClass} animate-pulse`} style={{ height: '80%', animationDelay: '300ms' }}></div>
            <div className={`w-1 bg-current ${colorClass} animate-pulse`} style={{ height: '100%', animationDelay: '400ms' }}></div>
          </div>
        )
      
      case 'spinner':
      default:
        return (
          <div className={`${sizeClass} border-2 border-transparent border-t-current rounded-full animate-spin ${colorClass} ${className}`}></div>
        )
    }
  }

  if (overlay) {
    return (
      <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center">
        <div className="bg-white dark:bg-gray-900 rounded-lg p-6 shadow-xl flex flex-col items-center gap-3">
          {renderLoader()}
          {text && (
            <p className="text-sm text-gray-600 dark:text-gray-400 animate-pulse">
              {text}
            </p>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-col items-center gap-2">
      {renderLoader()}
      {text && (
        <p className="text-sm text-gray-600 dark:text-gray-400 animate-pulse">
          {text}
        </p>
      )}
    </div>
  )
}

// Global loading overlay hook
export function useGlobalLoader() {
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

  const GlobalLoader = () => {
    if (!isLoading) return null
    
    return <Loader variant="spinner" size="lg" overlay text={loadingText} />
  }

  return { showLoader, hideLoader, GlobalLoader, isLoading }
}
