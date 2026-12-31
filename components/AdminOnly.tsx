'use client'
import { useEffect, useState } from 'react'

/** Presentation-only guard. Every staff-management API still enforces administrator permission. */
export default function AdminOnly({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<'loading' | 'admin' | 'denied'>('loading')

  useEffect(() => {
    const load = async () => {
      try {
        const response = await fetch('/api/auth/me', { cache: 'no-store' })
        const json = await response.json()
        setState(json?.user?.is_admin && json.user.designation === 'doctor' ? 'admin' : 'denied')
      } catch {
        setState('denied')
      }
    }
    load()
  }, [])

  if (state === 'loading') return <main className="mx-auto max-w-3xl p-6">Loading…</main>
  if (state === 'denied') return <main className="mx-auto max-w-3xl p-6 text-sm text-gray-600 dark:text-gray-400">Administrator access is required.</main>
  return <>{children}</>
}
