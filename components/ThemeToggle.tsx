'use client'
import { useEffect, useState } from 'react'

export default function ThemeToggle() {
  const [dark, setDark] = useState(false)
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
    
    // Use the exact pattern from Tailwind v4 docs
    const shouldBeDark = localStorage.theme === 'dark' || 
      (!('theme' in localStorage) && window.matchMedia('(prefers-color-scheme: dark)').matches)
    
    setDark(shouldBeDark)
    document.documentElement.classList.toggle('dark', shouldBeDark)
  }, [])

  const toggle = () => {
    const newDark = !dark
    setDark(newDark)
    
    if (newDark) {
      localStorage.theme = 'dark'
    } else {
      localStorage.theme = 'light'
    }
    
    document.documentElement.classList.toggle('dark', newDark)
  }

  if (!mounted) {
    return <div className="p-2 w-10 h-10 rounded-md border border-gray-200" />
  }

  return (
    <button 
      onClick={toggle} 
      className="p-2 rounded-md border border-gray-200 dark:border-gray-800 hover:bg-gray-50 dark:hover:bg-gray-900 transition-colors"
    >
      {dark ? '🌙' : '☀️'}
    </button>
  )
}


