'use client'
import { useState } from 'react'
import toast from 'react-hot-toast'

export default function LoginPage() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    try {
      const res = await fetch('/api/auth/login', { 
        method: 'POST', 
        headers: { 'Content-Type': 'application/json' }, 
        body: JSON.stringify({ email, password }) 
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.message || 'Login failed')
      toast.success('Welcome back')
      window.location.href = '/'
    } catch (e: unknown) {
      const error = e as Error
      toast.error(error.message || 'Login failed')
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="mx-auto max-w-md p-6 page-transition">
      <h1 className="mb-6 text-3xl font-bold">Sign in</h1>
      <form onSubmit={onSubmit} className="space-y-4">
        <div>
          <label className="block text-sm font-medium">Email</label>
          <input 
            type="email" 
            value={email} 
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => setEmail(e.target.value)} 
            required 
            className="mt-1 w-full rounded-md border bg-transparent px-3 py-2 border-gray-200 dark:border-gray-800" 
          />
        </div>
        <div>
          <label className="block text-sm font-medium">Password</label>
          <input 
            type="password" 
            value={password} 
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => setPassword(e.target.value)} 
            required 
            className="mt-1 w-full rounded-md border bg-transparent px-3 py-2 border-gray-200 dark:border-gray-800" 
          />
        </div>
        <button 
          disabled={loading} 
          className="w-full rounded-md bg-primary-600 px-4 py-2 text-white disabled:opacity-50"
        >
          {loading ? 'Signing in...' : 'Sign in'}
        </button>
      </form>
    </main>
  )
}