'use client'

interface SkeletonLoaderProps {
  className?: string
  count?: number
  variant?: 'text' | 'rectangular' | 'circular' | 'card'
}

export default function SkeletonLoader({ 
  className = '', 
  count = 1, 
  variant = 'rectangular' 
}: SkeletonLoaderProps) {
  const baseClasses = "animate-pulse bg-gray-200 dark:bg-gray-700 rounded"
  
  const variantClasses = {
    text: "h-4 w-full",
    rectangular: "h-4 w-full",
    circular: "h-8 w-8 rounded-full",
    card: "h-32 w-full rounded-lg"
  }

  const skeletonClass = `${baseClasses} ${variantClasses[variant]} ${className}`

  if (count === 1) {
    return <div className={skeletonClass} />
  }

  return (
    <div className="space-y-2">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className={skeletonClass} />
      ))}
    </div>
  )
}

// Specific skeleton components
export function DogCardSkeleton() {
  return (
    <div className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 p-4 space-y-3">
      <div className="flex items-center gap-3">
        <SkeletonLoader variant="circular" className="w-12 h-12" />
        <div className="flex-1 space-y-2">
          <SkeletonLoader variant="text" className="h-4 w-3/4" />
          <SkeletonLoader variant="text" className="h-3 w-1/2" />
        </div>
      </div>
      <div className="space-y-2">
        <SkeletonLoader variant="text" className="h-3 w-full" />
        <SkeletonLoader variant="text" className="h-3 w-5/6" />
      </div>
      <div className="flex gap-2">
        <SkeletonLoader variant="rectangular" className="h-8 w-16" />
        <SkeletonLoader variant="rectangular" className="h-8 w-16" />
      </div>
    </div>
  )
}

export function TableSkeleton() {
  return (
    <div className="space-y-3">
      {Array.from({ length: 5 }, (_, index) => (
        <div key={index} className="flex items-center gap-4 p-3 border border-gray-200 dark:border-gray-700 rounded">
          <SkeletonLoader variant="circular" className="w-10 h-10" />
          <div className="flex-1 space-y-2">
            <SkeletonLoader variant="text" className="h-4 w-1/4" />
            <SkeletonLoader variant="text" className="h-3 w-1/3" />
          </div>
          <SkeletonLoader variant="rectangular" className="h-6 w-20" />
          <div className="flex gap-2">
            <SkeletonLoader variant="rectangular" className="h-8 w-16" />
            <SkeletonLoader variant="rectangular" className="h-8 w-16" />
          </div>
        </div>
      ))}
    </div>
  )
}

export function StatsSkeleton() {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
      {Array.from({ length: 4 }, (_, index) => (
        <div key={index} className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 p-6">
          <SkeletonLoader variant="text" className="h-4 w-20 mb-2" />
          <SkeletonLoader variant="text" className="h-8 w-16 mb-2" />
          <SkeletonLoader variant="text" className="h-3 w-24" />
        </div>
      ))}
    </div>
  )
}
