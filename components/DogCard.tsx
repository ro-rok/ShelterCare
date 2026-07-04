'use client'
import { useRouter } from 'next/navigation'
import Image from 'next/image'
import dayjs from 'dayjs'
import type { DogDocument } from '@/models/Dog'

export type Dog = DogDocument

export default function DogCard({ dog, onView, onEdit }: { dog: Dog, onView: () => void, onEdit: () => void, onDelete?: () => void }) {
  const router = useRouter()
  const color = dog.severity === 'High' ? 'bg-red-100 text-red-700 border-red-200 dark:bg-red-900/30 dark:text-red-300 dark:border-red-800' : dog.severity === 'Moderate' ? 'bg-yellow-100 text-yellow-700 border-yellow-200 dark:bg-yellow-900/30 dark:text-yellow-300 dark:border-yellow-800' : 'bg-green-100 text-green-700 border-green-200 dark:bg-green-900/30 dark:text-green-300 dark:border-green-800'
  const daysSince = dog.admissionDate ? dayjs().diff(dayjs(dog.admissionDate), 'day') : undefined
  const img = dog.photos?.[0]
  const displayName = dog.name || dog.tokenNumber || 'Unknown'

  return (
    <div onClick={() => router.push(`/dogs/${String(dog._id)}`)} className="group flex flex-col overflow-hidden rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 shadow-sm hover:shadow-lg transition-all duration-300 hover:-translate-y-1 cursor-pointer">
      {img ? (
        <div className="relative h-48 w-full overflow-hidden">
          <Image 
            src={img} 
            alt={displayName} 
            fill 
            className="object-cover group-hover:scale-105 transition-transform duration-300" 
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/20 to-transparent" />
        </div>
      ) : (
        <div className="h-48 w-full bg-gradient-to-br from-gray-100 to-gray-200 dark:from-gray-800 dark:to-gray-700 flex items-center justify-center">
          <div className="text-gray-400 dark:text-gray-500 text-4xl">🐕</div>
        </div>
      )}
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="flex items-center justify-between">
          <div className="text-lg font-semibold text-gray-900 dark:text-gray-100">{displayName}</div>
          <div className="flex items-center gap-2 flex-wrap justify-end">
            <span className={`rounded-full border px-3 py-1 text-xs font-medium ${color}`}>
              {dog.severity}
            </span>
            <span className={`rounded-full px-2 py-0.5 text-[10px] font-medium border ${dog.status==='released' ? 'bg-green-50 text-green-700 border-green-200 dark:bg-green-900/30 dark:text-green-300 dark:border-green-800' : dog.status==='deceased' ? 'bg-gray-100 text-gray-600 border-gray-200 dark:bg-gray-900/40 dark:text-gray-300 dark:border-gray-800' : 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-900/30 dark:text-blue-300 dark:border-blue-800'}`}>
              {dog.status ? dog.status.charAt(0).toUpperCase()+dog.status.slice(1) : 'Active'}
            </span>
            {dog.transferStatus === 'moved-to-ipd' && (
              <span className="rounded-full px-2 py-0.5 text-[10px] font-medium border bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-900/30 dark:text-purple-300 dark:border-purple-800">
                Moved to IPD
              </span>
            )}
            {dog.transferStatus === 'moved-from-abc' && (
              <span className="rounded-full px-2 py-0.5 text-[10px] font-medium border bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-900/30 dark:text-indigo-300 dark:border-indigo-800">
                Moved from ABC
              </span>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-300">
          <span className="text-gray-400">📍</span>
          {dog.pickupLocality || 'Unknown location'}
        </div>
        <div className="flex items-center gap-2 text-xs text-gray-500">
          <span className="text-gray-400">📅</span>
          Admitted {dog.admissionDate ? dayjs(dog.admissionDate).format('DD MMM YYYY') : '—'}
          {daysSince !== undefined && (
            <span className="px-2 py-0.5 bg-gray-100 dark:bg-gray-800 rounded-full">
              {daysSince}d ago
            </span>
          )}
        </div>
        {dog.generalCondition?.length ? (
          <div className="flex flex-wrap gap-1.5">
            {dog.generalCondition.slice(0,3).map((c: string) => (
              <span key={c} className="rounded-md bg-gray-100 dark:bg-gray-800 px-2 py-1 text-xs text-gray-700 dark:text-gray-300 border border-gray-200 dark:border-gray-700">
                {c}
              </span>
            ))}
            {dog.generalCondition.length > 3 && (
              <span className="text-xs text-gray-500 px-2 py-1 bg-gray-50 dark:bg-gray-800 rounded-md">
                +{dog.generalCondition.length-3} more
              </span>
            )}
          </div>
        ) : null}
        <div className="mt-auto flex items-center justify-end gap-2 pt-2 border-t border-gray-100 dark:border-gray-800">
          <button 
            onClick={(e) => { e.stopPropagation(); router.push(`/dogs/${String(dog._id)}`) }} 
            className="px-3 py-1.5 text-xs font-medium text-blue-600 hover:text-blue-700 hover:bg-blue-50 dark:text-blue-400 dark:hover:text-blue-300 dark:hover:bg-blue-900/30 rounded-lg transition-all duration-200"
          >
            View
          </button>
          <button 
            onClick={(e) => { e.stopPropagation(); router.push(`/dogs/${String(dog._id)}`) }} 
            className="px-3 py-1.5 text-xs font-medium text-gray-600 hover:text-gray-700 hover:bg-gray-50 dark:text-gray-300 dark:hover:text-gray-200 dark:hover:bg-gray-800 rounded-lg transition-all duration-200"
          >
            Edit
          </button>
        </div>
      </div>
    </div>
  )
}


