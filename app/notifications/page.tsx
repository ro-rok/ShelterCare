'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { newIdempotencyKey, request } from '@/lib/client/api'

interface Job {
  id: string
  type: string
  category: string
  status: string
  attempts: number
  maxAttempts: number
  nextAttemptAt?: string
  lastErrorClass?: string
  providerMessageId?: string
  createdAt?: string
  recipients?: Array<{ name: string }>
  attemptHistory?: Array<{ at: string; outcome: string; errorClass?: string }>
}

interface JobsResponse { items: Job[]; page: number; pages: number; total: number }

const scenarios = [
  ['success', 'Simulated success'],
  ['retryable-then-success', 'Temporary failure, then success'],
  ['retryable-failure', 'Always temporary failure'],
  ['permanent-failure', 'Permanent failure'],
  ['ambiguous', 'Uncertain outcome'],
  ['timeout', 'Provider timeout'],
  ['delay', 'Delayed success'],
] as const

const simulationControlsEnabled = process.env.NODE_ENV !== 'production'

export default function NotificationsPage() {
  const [admin, setAdmin] = useState<boolean | null>(null)
  const [jobs, setJobs] = useState<JobsResponse>({ items: [], page: 1, pages: 1, total: 0 })
  const [page, setPage] = useState(1)
  const [message, setMessage] = useState('')
  const [scenario, setScenario] = useState<(typeof scenarios)[number][0]>('success')
  const [busy, setBusy] = useState(false)
  const pendingNotificationKey = useRef<{ fingerprint: string; key: string } | null>(null)

  const load = useCallback(async (target = 1) => {
    try {
      setJobs(await request<JobsResponse>(`/api/notifications/jobs?page=${target}&limit=20`))
    } catch {
      setJobs({ items: [], page: 1, pages: 1, total: 0 })
    }
  }, [])

  useEffect(() => {
    fetch('/api/auth/me', { cache: 'no-store' })
      .then(r => r.json())
      .then(j => {
        const allowed = Boolean(j?.user?.is_admin)
        setAdmin(allowed)
        if (allowed) void load(1)
      })
      .catch(() => setAdmin(false))
  }, [load])

  const queue = async () => {
    if (!message.trim()) return
    setBusy(true)
    try {
      const fingerprint = `${message.trim()}:${simulationControlsEnabled ? scenario : 'production'}`
      if (pendingNotificationKey.current?.fingerprint !== fingerprint) {
        pendingNotificationKey.current = { fingerprint, key: newIdempotencyKey() }
      }
      await request('/api/notify', {
        method: 'POST',
        headers: { 'Idempotency-Key': pendingNotificationKey.current.key },
        body: { message: message.trim(), ...(simulationControlsEnabled ? { simulatedOutcome: scenario } : {}) },
      })
      pendingNotificationKey.current = null
      setMessage('')
      toast.success('Simulated notification queued')
      await load(1)
      setPage(1)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not queue notification')
    } finally {
      setBusy(false)
    }
  }

  const action = async (job: Job, kind: 'cancel' | 'requeue') => {
    const uncertainty = kind === 'requeue' && job.status === 'uncertain' ? 'The simulated provider outcome is uncertain; retry only after deciding that a duplicate invocation is acceptable. ' : ''
    const reason = prompt(`${uncertainty}Reason for ${kind} (required)`)
    if (!reason || reason.trim().length < 5) return
    try {
      await request(`/api/notifications/jobs/${job.id}/${kind}`, { method: 'POST', body: { reason: reason.trim() } })
      toast.success(`Notification ${kind === 'cancel' ? 'cancelled' : 'requeued'}`)
      await load(page)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Action failed')
    }
  }

  if (admin === false) return <main className="p-6">Administrator access is required.</main>
  if (admin === null) return <main className="p-6">Loading…</main>

  return (
    <main className="mx-auto max-w-6xl p-6">
      <h1 className="text-2xl font-bold">Notification jobs</h1>
      <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">
        Stage 3 uses a deterministic simulated provider only. No WhatsApp, Twilio or Meta message is sent. Uncertain jobs require operator judgement because an interrupted provider invocation cannot be proven not to have happened.
      </p>

      <section className="mt-5 rounded border border-gray-200 dark:border-gray-800 p-4">
        <h2 className="font-semibold">Queue a simulated operational message</h2>
        <div className="mt-3 grid gap-3 md:grid-cols-[1fr_260px_auto]">
          <input value={message} onChange={e => setMessage(e.target.value)} maxLength={1000} placeholder="Synthetic staff message" className="rounded border border-gray-300 dark:border-gray-700 bg-transparent px-3 py-2" />
          {simulationControlsEnabled ? (
            <select value={scenario} onChange={e => setScenario(e.target.value as typeof scenario)} className="rounded border border-gray-300 dark:border-gray-700 bg-transparent px-3 py-2">
              {scenarios.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          ) : <div className="self-center text-sm text-gray-500">Standard simulated outcome</div>}
          <button type="button" disabled={busy || !message.trim()} onClick={queue} className="rounded bg-primary-600 px-4 py-2 text-white disabled:opacity-50">Queue</button>
        </div>
      </section>

      <section className="mt-6 overflow-x-auto rounded border border-gray-200 dark:border-gray-800">
        <table className="min-w-full text-sm">
          <thead className="bg-gray-50 dark:bg-gray-900">
            <tr>
              {['Status', 'Kind', 'Recipient', 'Attempts', 'Next execution', 'Failure', 'Actions'].map(head => <th key={head} className="px-3 py-2 text-left">{head}</th>)}
            </tr>
          </thead>
          <tbody>
            {jobs.items.map(job => (
              <tr key={job.id} className="border-t border-gray-100 dark:border-gray-800 align-top">
                <td className="px-3 py-2 font-medium">{job.status}</td>
                <td className="px-3 py-2">{job.type}<br /><span className="text-xs text-gray-500">{job.category}</span></td>
                <td className="px-3 py-2">{job.recipients?.[0]?.name ?? '—'}</td>
                <td className="px-3 py-2">{job.attempts}/{job.maxAttempts}</td>
                <td className="px-3 py-2">{job.nextAttemptAt ? new Date(job.nextAttemptAt).toLocaleString() : '—'}</td>
                <td className="px-3 py-2">
                  {job.lastErrorClass ?? '—'}
                  {job.attemptHistory?.length ? <div className="text-xs text-gray-500">{job.attemptHistory.slice(-2).map(a => `${a.outcome}${a.errorClass ? `: ${a.errorClass}` : ''}`).join(' → ')}</div> : null}
                </td>
                <td className="px-3 py-2 space-x-2">
                  {['pending', 'retryable', 'uncertain'].includes(job.status) ? <button type="button" onClick={() => action(job, 'cancel')} className="text-red-600 hover:underline">Cancel</button> : null}
                  {['failed', 'uncertain'].includes(job.status) && job.attempts < job.maxAttempts ? <button type="button" onClick={() => action(job, 'requeue')} className="text-blue-600 hover:underline">Retry</button> : null}
                </td>
              </tr>
            ))}
            {!jobs.items.length ? <tr><td colSpan={7} className="px-3 py-8 text-center text-gray-500">No notification jobs yet.</td></tr> : null}
          </tbody>
        </table>
      </section>
      <div className="mt-3 flex items-center gap-3 text-sm">
        <button type="button" disabled={page <= 1} onClick={() => { setPage(page - 1); void load(page - 1) }} className="rounded border px-3 py-1 disabled:opacity-50">Previous</button>
        <span>Page {jobs.page} of {jobs.pages} · {jobs.total} jobs</span>
        <button type="button" disabled={page >= jobs.pages} onClick={() => { setPage(page + 1); void load(page + 1) }} className="rounded border px-3 py-1 disabled:opacity-50">Next</button>
      </div>
    </main>
  )
}
