import { useEffect, useMemo, useState } from 'react'
import AdmitForm from './components/AdmitForm'
import CaseDetail from './components/CaseDetail'
import CaseList from './components/CaseList'
import NotificationPanel from './components/NotificationPanel'
import { DemoRuleError } from './demo/actions'
import { BrowserDemoAdapter } from './demo/adapter'
import { canDemo, roleLabel } from './demo/policy'
import { DEMO_STORAGE_KEY, DemoStore, validateDemoState } from './demo/storage'
import type { DemoRole, DemoState } from './demo/types'

export default function App() {
  const store = useMemo(() => {
    let storage: Storage | null = null
    try { storage = window.localStorage } catch { storage = null }
    return new DemoStore(storage)
  }, [])
  const adapter = useMemo(() => new BrowserDemoAdapter(store), [store])
  const [state, setState] = useState<DemoState>(store.state)
  const [selectedId, setSelectedId] = useState(store.state.cases[0]?.id)
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('all')
  const [severity, setSeverity] = useState('all')
  const [view, setView] = useState<'cases' | 'notifications'>('cases')
  const [error, setError] = useState('')

  useEffect(() => {
    const listener = (event: StorageEvent) => {
      if (event.key !== DEMO_STORAGE_KEY || !event.newValue) return
      try {
        const envelope = JSON.parse(event.newValue) as { state?: unknown }
        const next = validateDemoState(envelope.state)
        if (next) {
          store.replaceExternal(next)
          setState(store.state)
        }
      } catch { /* malformed cross-tab data is ignored */ }
    }
    window.addEventListener('storage', listener)
    return () => window.removeEventListener('storage', listener)
  }, [store])

  const act = (operation: () => DemoState, after?: (next: DemoState) => void) => {
    try {
      const next = operation()
      setState(next)
      setError('')
      after?.(next)
    } catch (cause) {
      setError(cause instanceof DemoRuleError ? cause.message : 'The simulated operation could not be completed')
    }
  }

  const filtered = state.cases.filter(item => {
    const text = `${item.name} ${item.tokenNumber ?? ''} ${item.generalCondition.join(' ')}`.toLowerCase()
    return (!query || text.includes(query.toLowerCase())) &&
      (status === 'all' || item.status === status) &&
      (severity === 'all' || item.severity === severity)
  })
  const selected = state.cases.find(item => item.id === selectedId) ?? filtered[0]

  return (
    <main>
      <header className="hero">
        <div>
          <p className="eyebrow">Public synthetic demonstration</p>
          <h1>ShelterCare operations demo</h1>
          <p>
            Browser-local data only. This static build has no MongoDB connection, no production cookies,
            no Cloudinary access and no messaging-provider access. Role switching is simulated.
          </p>
        </div>
        <div className="role-box">
          <span>Current role</span>
          <strong>{roleLabel(state.role)}</strong>
          <div className="button-row">
            {(['paravet', 'doctor', 'admin'] as DemoRole[]).map(role => (
              <button type="button" key={role} className={state.role === role ? 'primary' : ''} onClick={() => act(() => adapter.switchRole(role))}>{role}</button>
            ))}
          </div>
        </div>
      </header>

      <div className={`persistence ${store.mode}`}>
        {store.persistenceMessage}
        <button type="button" className="reset" onClick={() => { if (confirm('Reset all browser-local demo data?')) { const next = store.reset(); setState(next); setSelectedId(next.cases[0]?.id) } }}>Reset demo</button>
      </div>
      {error ? <div className="error">{error}</div> : null}

      <nav className="tabs">
        <button type="button" className={view === 'cases' ? 'active' : ''} onClick={() => setView('cases')}>Cases and documents</button>
        <button type="button" className={view === 'notifications' ? 'active' : ''} onClick={() => setView('notifications')}>Notification jobs ({state.notifications.length})</button>
      </nav>

      {view === 'cases' ? (
        <>
          <section className="toolbar panel">
            <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search synthetic cases" />
            <select value={status} onChange={e => setStatus(e.target.value)}><option value="all">All statuses</option><option value="active">Active</option><option value="released">Released</option><option value="deceased">Deceased</option></select>
            <select value={severity} onChange={e => setSeverity(e.target.value)}><option value="all">All severities</option><option value="Low">Low</option><option value="Moderate">Moderate</option><option value="High">High</option></select>
            <AdmitForm disabled={!canDemo(state.role, 'admit')} onAdmit={input => act(() => adapter.admit(input), next => setSelectedId(next.cases[0]?.id))} />
          </section>
          <div className="workspace">
            <CaseList cases={filtered} selectedId={selected?.id} onSelect={setSelectedId} />
            {selected ? (
              <CaseDetail
                key={selected.id}
                item={selected}
                allCases={state.cases}
                documents={state.documents.filter(document => document.caseId === selected.caseId && (document.state === 'detached' || selected.photos.includes(document.id) || selected.prescriptionImages.includes(document.id) || selected.bloodTestReports.includes(document.id)))}
                audits={state.audits.filter(entry => entry.caseId === selected.caseId || entry.recordId === selected.id)}
                role={state.role}
                onCorrect={(patch, reason) => act(() => adapter.correctDemographics(selected.id, patch, reason))}
                onTreatment={notes => act(() => adapter.addTreatment(selected.id, notes))}
                onTransfer={() => act(() => adapter.transfer(selected.id), next => setSelectedId(next.cases[0]?.id))}
                onClose={reason => act(() => adapter.close(selected.id, reason))}
                onReopen={reason => act(() => adapter.reopen(selected.id, reason))}
                onAttach={field => act(() => adapter.attachDocument(selected.id, field))}
                onDetach={(id, reason) => act(() => adapter.detachDocument(id, reason))}
              />
            ) : <section className="panel empty">Select or admit a synthetic case.</section>}
          </div>
        </>
      ) : (
        <NotificationPanel
          jobs={state.notifications}
          role={state.role}
          onSchedule={() => act(() => adapter.scheduleNotifications())}
          onWorker={() => act(() => adapter.runNotificationWorker())}
          onCancel={(id, reason) => act(() => adapter.cancelNotification(id, reason))}
          onRequeue={(id, reason) => act(() => adapter.requeueNotification(id, reason))}
        />
      )}

      <footer>
        Revorks recruiter demonstration. Synthetic animals, staff, documents and notification outcomes only.
        Production transactional guarantees are evidenced by backend replica-set tests, not by this browser simulation.
      </footer>
    </main>
  )
}
