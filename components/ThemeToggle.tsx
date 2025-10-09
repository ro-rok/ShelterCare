'use client'
import { useEffect, useState } from 'react'

export default function ThemeToggle() {
  const [mounted, setMounted] = useState(false)
  const [dark, setDark] = useState(false)

  useEffect(() => {
    setMounted(true)
    const isDark = typeof window !== 'undefined' && localStorage.getItem('theme') === 'dark'
    if (isDark) document.documentElement.classList.add('dark')
    setDark(isDark)
  }, [])

  if (!mounted) return (
    <div className="w-10 h-6 bg-gray-200 dark:bg-gray-700 rounded-full animate-pulse" />
  )

  const toggle = () => {
    const next = !dark
    setDark(next)
    if (next) {
      document.documentElement.classList.add('dark')
      localStorage.setItem('theme', 'dark')
    } else {
      document.documentElement.classList.remove('dark')
      localStorage.setItem('theme', 'light')
    }
  }

  return (
    <button 
      onClick={toggle} 
      className="relative w-10 h-6 bg-gray-200 dark:bg-gray-700 rounded-full transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:ring-offset-2 dark:focus:ring-offset-gray-950"
    >
      <div 
        className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow-md transform transition-transform duration-200 ${
          dark ? 'translate-x-4' : 'translate-x-0'
        }`}
      >
        <div className="w-full h-full flex items-center justify-center">
          {dark ? (
            <span className="text-xs">🌙</span>
          ) : (
            <span className="text-xs">☀️</span>
          )}
        </div>
      </div>
    </button>
  )
}


