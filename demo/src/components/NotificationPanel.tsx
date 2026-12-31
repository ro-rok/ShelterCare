import { useState } from 'react'
import { canDemo } from '../demo/policy'
import type { DemoNotification, DemoRole } from '../demo/types'

interface Props {
  jobs: DemoNotification[]
  role: DemoRole
  onSchedule(): void
  onWorker(): void
  onCancel(id: string, reason: string): void
  onRequeue(id: string, reason: string): void
}

export default function NotificationPanel({ jobs, role, onSchedule, onWorker, onCancel, onRequeue }: Props) {
  const manageable = canDemo(role, 'manage-notifications')
  const [pending, setPending] = useState<{ id: string; kind: 'cancel' | 'requeue' } | null>(null)
  const [reason, setReason] = useState('')
  const confirmAction = () => {
    if (!pending) return
    if (pending.kind === 'cancel') onCancel(pending.id, reason)
    else onRequeue(pending.id, reason)
    setPending(null)
    setReason('')
  }
  return (
    <section className="notifications">
      <div className="panel">
        <h2>Simulated notification jobs</h2>
        <p className="hint">Deterministic browser-local simulation only: no Twilio, Meta or WhatsApp request is made. Operational reminders use the same statuses as the production job engine, but browser-local execution does not claim MongoDB lease or transaction guarantees.</p>
        {manageable ? (
          <div className="button-row">
            <button type="button" className="primary" onClick={onSchedule}>Run scheduler</button>
            <button type="button" onClick={onWorker}>Run worker</button>
          </div>
        ) : <p className="hint">The production notification-management APIs are administrator-only. Switch to the simulated administrator role to view or manage jobs.</p>}
      </div>
      {manageable ? (
      <div className="table-wrap">
        <table>
          <thead><tr>{['Status', 'Category', 'Case', 'Attempts', 'Failure', 'History', 'Actions'].map(head => <th key={head}>{head}</th>)}</tr></thead>
          <tbody>
            {jobs.map(job => (
              <tr key={job.id}>
                <td><span className={`job-status ${job.status}`}>{job.status}</span><br /><small>{job.scenario}</small></td>
                <td>{job.category}</td>
                <td>{job.recordId ?? 'manual'}</td>
                <td>{job.attempts}/{job.maxAttempts}</td>
                <td>{job.lastErrorClass ?? job.cancellationReason ?? '—'}</td>
                <td>{job.history.slice(-3).map(entry => entry.outcome).join(' → ') || 'not run'}</td>
                <td>
                  {manageable && pending?.id !== job.id && ['pending', 'retryable', 'uncertain'].includes(job.status) ? <button type="button" className="danger-link" onClick={() => { setPending({ id: job.id, kind: 'cancel' }); setReason('') }}>Cancel</button> : null}
                  {manageable && pending?.id !== job.id && ['failed', 'uncertain'].includes(job.status) && job.attempts < job.maxAttempts ? <button type="button" className="link" onClick={() => { setPending({ id: job.id, kind: 'requeue' }); setReason('') }}>Retry</button> : null}
                  {manageable && pending?.id === job.id ? (
                    <span className="inline-confirm">
                      <input
                        value={reason}
                        onChange={event => setReason(event.target.value)}
                        placeholder={`${pending.kind === 'cancel' ? 'Cancellation' : 'Retry'} reason (min 5 characters)`}
                        maxLength={500}
                        aria-label="Notification action reason"
                      />
                      <button type="button" disabled={reason.trim().length < 5} onClick={confirmAction}>Confirm {pending.kind}</button>
                      <button type="button" className="link" onClick={() => { setPending(null); setReason('') }}>Back</button>
                    </span>
                  ) : null}
                </td>
              </tr>
            ))}
            {!jobs.length ? <tr><td colSpan={7} className="empty">No jobs yet. Run the scheduler after selecting a case with high severity or a blood-test requirement.</td></tr> : null}
          </tbody>
        </table>
      </div>
      ) : null}
    </section>
  )
}
