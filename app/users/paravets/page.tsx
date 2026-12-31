'use client'
import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { request } from '@/lib/client/api'
import AdminOnly from '@/components/AdminOnly'

export default function ManageParavetsPage() {
  const [items, setItems] = useState<{ _id: string; name: string; email: string; designation: string; is_admin: boolean; disabled: boolean; createdAt: string }[]>([])
  const [loading, setLoading] = useState(true)
  const [pwd, setPwd] = useState<string>('')

  useEffect(() => {
    const load = async () => {
      setLoading(true)
      try {
        const meResponse = await fetch('/api/auth/me', { cache: 'no-store' })
        const me = await meResponse.json()
        if (!me?.user?.is_admin || me.user.designation !== 'doctor') return
        const res = await fetch('/api/users/paravets')
        const json = await res.json()
        if (!res.ok) throw new Error(json.message || 'Failed to load')
        setItems(json.items)
      } catch (e: unknown) {
        const error = e as Error
        toast.error(error?.message || 'Error')
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [])

  const reset = async (userId: string) => {
    if (!pwd) return toast.error('Enter new password below first')
    try {
      const res = await fetch('/api/users/paravets/reset', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ userId, newPassword: pwd }) })
      const json = await res.json()
      if (!res.ok) throw new Error(json.message || 'Reset failed')
      toast.success('Password updated')
      setPwd('')
    } catch (e: unknown) {
      const error = e as Error
      toast.error(error?.message || 'Error')
    }
  }

  const setAccess = async (userId: string, disabled: boolean) => {
    const reason = prompt(disabled ? 'Reason for revoking access' : 'Reason for restoring access')
    if (!reason) return
    try {
      await request(`/api/users/${userId}/access`, { method: 'POST', body: { disabled, reason } })
      setItems(current => current.map(u => (u._id === userId ? { ...u, disabled } : u)))
      toast.success(disabled ? 'Access revoked' : 'Access restored')
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : 'Error')
    }
  }

  return (
    <AdminOnly>
    <main className="mx-auto max-w-3xl p-6 page-transition">
      <h1 className="mb-4 text-2xl font-semibold">Manage Paravets</h1>
      <div className="mb-4 flex items-center gap-2">
        <input value={pwd} onChange={e=>setPwd(e.target.value)} placeholder="New password" type="password" className="rounded-md border bg-transparent px-3 py-2 border-gray-200 dark:border-gray-800" />
        <span className="text-xs text-gray-500">Select a paravet to apply this password</span>
      </div>
      {loading ? (
        <div>Loading…</div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900">
          <table className="min-w-full text-sm">
            <thead>
              <tr className="text-left">
                <th className="px-3 py-2">Name</th>
                <th className="px-3 py-2">Email</th>
                <th className="px-3 py-2">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200 dark:divide-gray-800">
              {items.map(u => (
                <tr key={u._id}>
                  <td className="px-3 py-2">{u.name}{u.disabled ? <span className="ml-2 text-xs text-red-600">Access revoked</span> : null}</td>
                  <td className="px-3 py-2">{u.email}</td>
                  <td className="px-3 py-2">
                    <button onClick={()=> reset(u._id)} className="rounded-md border px-3 py-1 text-sm hover:bg-gray-50 border-gray-200 dark:border-gray-800 dark:hover:bg-gray-900">Set Password</button>
                    <button onClick={()=> setAccess(u._id, !u.disabled)} className="ml-2 rounded-md border px-3 py-1 text-sm hover:bg-gray-50 border-gray-200 dark:border-gray-800 dark:hover:bg-gray-900">{u.disabled ? 'Restore Access' : 'Revoke Access'}</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
    </AdminOnly>
  )
}





