'use client'
import Link from 'next/link'
import Image from 'next/image'
import { usePathname } from 'next/navigation'
import ThemeToggle from './ThemeToggle'
import NotificationBadge from './NotificationBadge'
import { useEffect, useRef, useState } from 'react'

export default function Header() {
  const pathname = usePathname()
  const [user, setUser] = useState<{ name: string; is_admin: boolean } | null>(null)
  const [open, setOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const load = async () => {
      try {
        const r = await fetch('/api/auth/me', { cache: 'no-store' })
        const j = await r.json()
        setUser(j?.user || null)
      } catch {
        setUser(null)
      }
    }
    load()
  }, [])

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('click', onClick)
    return () => document.removeEventListener('click', onClick)
  }, [])

  const logout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' })
    window.location.href = '/login'
  }

  return (
    <header className="sticky top-0 z-40 w-full border-b bg-white/95 backdrop-blur-md dark:bg-gray-950/95 border-gray-200 dark:border-gray-800 shadow-sm">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4">
        <div className="flex items-center gap-6">
            <Link href="/" className="flex items-center gap-3 text-xl font-bold text-primary-600 dark:text-primary-400 hover:text-primary-700 dark:hover:text-primary-300 transition-colors">
              <Image 
                src="/Favicon.png" 
                alt="ShelterCare Logo" 
                width={40} 
                height={40} 
                className="rounded-full border border-black/20 dark:border-white/20"
              />
              ShelterCare
            </Link>
          <nav className="hidden md:flex items-center gap-6 text-sm">
            <Link 
              href="/" 
              className={`px-3 py-2 rounded-lg transition-all duration-200 ${
                pathname === '/' 
                  ? 'bg-primary-100 text-primary-700 dark:bg-primary-900/50 dark:text-primary-300' 
                  : 'text-gray-600 hover:text-gray-900 hover:bg-gray-100 dark:text-gray-300 dark:hover:text-gray-100 dark:hover:bg-gray-800'
              }`}
            >
              Dashboard
            </Link>
            <Link 
              href="/admit" 
              className={`px-3 py-2 rounded-lg transition-all duration-200 ${
                pathname === '/admit' 
                  ? 'bg-primary-100 text-primary-700 dark:bg-primary-900/50 dark:text-primary-300' 
                  : 'text-gray-600 hover:text-gray-900 hover:bg-gray-100 dark:text-gray-300 dark:hover:text-gray-100 dark:hover:bg-gray-800'
              }`}
            >
              New Admission
            </Link>
          </nav>
        </div>
        <div className="flex items-center gap-3">
          {user ? <NotificationBadge /> : null}
          <ThemeToggle />
          {user ? (
            <div className="relative" ref={menuRef}>
              <button onClick={() => setOpen(o=>!o)} className="rounded-md border px-3 py-2 text-sm hover:bg-gray-50 border-gray-200 dark:border-gray-800 dark:hover:bg-gray-900">
                Hi, <span className="font-semibold">{user.name}</span>
              </button>
              {open && (
                <div className="absolute right-0 mt-2 w-48 rounded-md border bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-800 shadow-lg overflow-hidden">
                  {user.is_admin ? (
                    <Link href="/users/new-paravet" className="block px-3 py-2 text-sm hover:bg-gray-50 dark:hover:bg-gray-800">Add Paravet</Link>
                  ) : null}
                  {user.is_admin ? (
                    <Link href="/users/paravets" className="block px-3 py-2 text-sm hover:bg-gray-50 dark:hover:bg-gray-800">Manage Paravets</Link>
                  ) : null}
                  {user.is_admin ? (
                    <Link href="/notifications" className="block px-3 py-2 text-sm hover:bg-gray-50 dark:hover:bg-gray-800">Notification Jobs</Link>
                  ) : null}
                  <button onClick={logout} className="block w-full text-left px-3 py-2 text-sm hover:bg-gray-50 dark:hover:bg-gray-800">Logout</button>
                </div>
              )}
            </div>
          ) : (
            <Link href="/login" className="rounded-md border px-3 py-2 text-sm hover:bg-gray-50 border-gray-200 dark:border-gray-800 dark:hover:bg-gray-900">
              Login
            </Link>
          )}
        </div>
      </div>
    </header>
  )
}


