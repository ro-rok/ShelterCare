'use client'
import { useState, ReactNode } from 'react'
import Loader from './Loader'

interface LoadingButtonProps {
  onClick?: () => Promise<void> | void
  loading?: boolean
  loadingText?: string
  disabled?: boolean
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost'
  size?: 'sm' | 'md' | 'lg'
  children: ReactNode
  className?: string
  type?: 'button' | 'submit' | 'reset'
}

const variantClasses = {
  primary: 'bg-blue-600 hover:bg-blue-700 text-white border-blue-600 hover:border-blue-700',
  secondary: 'bg-gray-600 hover:bg-gray-700 text-white border-gray-600 hover:border-gray-700',
  danger: 'bg-red-600 hover:bg-red-700 text-white border-red-600 hover:border-red-700',
  ghost: 'bg-transparent hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300 border-gray-300 dark:border-gray-600'
}

const sizeClasses = {
  sm: 'px-3 py-1.5 text-sm',
  md: 'px-4 py-2 text-base',
  lg: 'px-6 py-3 text-lg'
}

export default function LoadingButton({
  onClick,
  loading = false,
  loadingText = 'Loading...',
  disabled = false,
  variant = 'primary',
  size = 'md',
  children,
  className = '',
  type = 'button',
  ...props
}: LoadingButtonProps) {
  const [internalLoading, setInternalLoading] = useState(false)
  const isDisabled = disabled || loading || internalLoading

  const handleClick = async () => {
    if (onClick && !isDisabled) {
      setInternalLoading(true)
      try {
        await onClick()
      } finally {
        setInternalLoading(false)
      }
    }
  }

  const isLoading = loading || internalLoading

  return (
    <button
      type={type}
      onClick={handleClick}
      disabled={isDisabled}
      className={`
        inline-flex items-center justify-center gap-2
        rounded-md border font-medium
        transition-all duration-200
        focus:outline-none focus:ring-2 focus:ring-offset-2
        disabled:opacity-50 disabled:cursor-not-allowed
        ${variantClasses[variant]}
        ${sizeClasses[size]}
        ${className}
      `}
      {...props}
    >
      {isLoading ? (
        <>
          <Loader size="sm" variant="spinner" color="white" />
          {loadingText}
        </>
      ) : (
        children
      )}
    </button>
  )
}
