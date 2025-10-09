'use client'
import { useEffect } from 'react'

export default function Modal({ open, onClose, children, title }: { open: boolean, onClose: () => void, children: React.ReactNode, title?: string }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/50" onClick={onClose} />
      <div className="relative z-10 w-full max-w-2xl max-h-[90vh] rounded-lg border bg-white p-4 shadow-xl dark:border-gray-800 dark:bg-gray-900 overflow-y-auto">
        <div className="mb-2 flex items-center justify-between">
          {title ? <div className="text-lg font-semibold">{title}</div> : <div />}
          <button onClick={onClose} aria-label="Close" className="rounded-md p-1 text-gray-500 hover:text-gray-700 hover:bg-gray-100 dark:text-gray-400 dark:hover:text-gray-200 dark:hover:bg-gray-800">✕</button>
        </div>
        {children}
      </div>
    </div>
  )
}




