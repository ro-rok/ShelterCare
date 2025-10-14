'use client'
import { useEffect, useState } from 'react'

export default function AuthGuard({ children, allowAnonymous }: { children: React.ReactNode, allowAnonymous?: boolean }) {
  const [loading, setLoading] = useState(true)
  const [user, setUser] = useState<{ designation: string; is_admin: boolean } | null>(null)

  useEffect(() => {
    const run = async () => {
      try {
        const res = await fetch('/api/auth/me')
        const json = await res.json()
        setUser(json.user)
        if (!json.user && !allowAnonymous) {
          window.location.href = '/login'
        }
      } finally {
        setLoading(false)
      }
    }
    run()
  }, [allowAnonymous])

  if (loading) return null
  if (!user && !allowAnonymous) return null
  return <>{children}</>
}


