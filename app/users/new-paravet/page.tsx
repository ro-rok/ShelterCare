'use client'
import { useState } from 'react'
import toast from 'react-hot-toast'
import AdminOnly from '@/components/AdminOnly'

export default function NewParavetPage() {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, password, designation: 'paravet' })
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.message || 'Failed to create paravet')
      toast.success('Paravet added')
      setName(''); setEmail(''); setPassword('')
    } catch (e: unknown) {
      const error = e as Error
      toast.error(error?.message || 'Error')
    } finally {
      setLoading(false)
    }
  }

  return (
    <AdminOnly>
    <main className="mx-auto max-w-md p-6 page-transition">
      <h1 className="mb-6 text-2xl font-semibold">Add Paravet</h1>
      <form onSubmit={onSubmit} className="space-y-4">
        <div>
          <label className="block text-sm font-medium">Name</label>
          <input value={name} onChange={e=>setName(e.target.value)} required className="mt-1 w-full rounded-md border bg-transparent px-3 py-2 border-gray-200 dark:border-gray-800" />
        </div>
        <div>
          <label className="block text-sm font-medium">Email</label>
          <input type="email" value={email} onChange={e=>setEmail(e.target.value)} required className="mt-1 w-full rounded-md border bg-transparent px-3 py-2 border-gray-200 dark:border-gray-800" />
        </div>
        <div>
          <label className="block text-sm font-medium">Password</label>
          <input type="password" value={password} onChange={e=>setPassword(e.target.value)} required minLength={12} placeholder="At least 12 characters" className="mt-1 w-full rounded-md border bg-transparent px-3 py-2 border-gray-200 dark:border-gray-800" />
        </div>
        <button disabled={loading} className="w-full rounded-md bg-primary-600 px-4 py-2 text-white disabled:opacity-50">{loading ? 'Creating…' : 'Create Paravet'}</button>
      </form>
    </main>
    </AdminOnly>
  )
}





