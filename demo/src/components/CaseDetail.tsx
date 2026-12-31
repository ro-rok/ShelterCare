import { useState } from 'react'
import { canDemo } from '../demo/policy'
import type { DemoAudit, DemoCase, DemoDocument, DemoRole } from '../demo/types'
import Documents from './Documents'

interface Props {
  item: DemoCase
  allCases: DemoCase[]
  documents: DemoDocument[]
  audits: DemoAudit[]
  role: DemoRole
  onCorrect(patch: { name?: string; age?: number; gender?: 'male' | 'female'; identificationMark?: string }, reason: string): void
  onTreatment(notes: string): void
  onTransfer(): void
  onClose(reason: string): void
  onReopen(reason: string): void
  onAttach(field: 'photos' | 'prescriptionImages' | 'bloodTest.reports'): void
  onDetach(documentId: string, reason: string): void
}

export default function CaseDetail(props: Props) {
  const { item, documents, audits, role } = props
  const [name, setName] = useState(item.name)
  const [age, setAge] = useState(item.age?.toString() ?? '')
  const [gender, setGender] = useState(item.gender ?? 'female')
  const [mark, setMark] = useState(item.identificationMark ?? '')
  const [reason, setReason] = useState('')
  const [lifecycleReason, setLifecycleReason] = useState('')
  const [notes, setNotes] = useState('')
  const active = item.status === 'active' && item.transferStatus !== 'moved-to-ipd' && !item.archived
  const successor = props.allCases.find(entry => entry.id === item.successorId)
  const predecessor = props.allCases.find(entry => entry.id === item.predecessorId)

  const corrected = () => props.onCorrect({
    name: name.trim() || undefined,
    age: age ? Number(age) : undefined,
    gender,
    identificationMark: mark.trim() || undefined,
  }, reason)

  return (
    <article className="detail">
      <header className="detail-header">
        <div>
          <h2>{item.caseType === 'abc' ? item.tokenNumber || item.name : item.name}</h2>
          <p>{item.caseType.toUpperCase()} · logical case {item.caseId} · version {item.version}</p>
        </div>
        <span className={`status ${item.status}`}>{item.transferStatus === 'moved-to-ipd' ? 'transferred' : item.status}</span>
      </header>
      {successor ? <p className="hint">Transferred to <strong>{successor.name}</strong>; audit remains linked across both episodes.</p> : null}
      {predecessor ? <p className="hint">Transferred from <strong>{predecessor.tokenNumber || predecessor.name}</strong>.</p> : null}

      <div className="action-bar">
        {canDemo(role, 'transfer') && active && item.caseType === 'abc' ? <button type="button" onClick={props.onTransfer}>Transfer ABC → IPD</button> : null}
        {(canDemo(role, 'close') && active) || (canDemo(role, 'reopen') && item.status !== 'active') ? (
          <span className="lifecycle-action">
            <input
              value={lifecycleReason}
              onChange={event => setLifecycleReason(event.target.value)}
              placeholder={active ? 'Release reason (required)' : 'Administrator reopen reason (required)'}
              maxLength={500}
              aria-label="Lifecycle reason"
            />
            {canDemo(role, 'close') && active ? (
              <button type="button" disabled={lifecycleReason.trim().length < 5} onClick={() => { props.onClose(lifecycleReason); setLifecycleReason('') }}>Release case</button>
            ) : null}
            {canDemo(role, 'reopen') && item.status !== 'active' ? (
              <button type="button" disabled={lifecycleReason.trim().length < 5} onClick={() => { props.onReopen(lifecycleReason); setLifecycleReason('') }}>Reopen (admin)</button>
            ) : null}
          </span>
        ) : null}
      </div>

      <section className="panel">
        <h3>Demographic correction</h3>
        <div className="form-grid">
          <label>Name<input value={name} onChange={e => setName(e.target.value)} disabled={!active} /></label>
          <label>Age<input type="number" min="0" max="40" value={age} onChange={e => setAge(e.target.value)} disabled={!active} /></label>
          <label>Gender<select value={gender} onChange={e => setGender(e.target.value as 'male' | 'female')} disabled={!active}><option value="female">Female</option><option value="male">Male</option></select></label>
          <label>Identification mark<input value={mark} onChange={e => setMark(e.target.value)} disabled={!active} /></label>
          <label className="wide">Correction reason<input value={reason} onChange={e => setReason(e.target.value)} disabled={!active} placeholder="Why is this correction necessary?" /></label>
        </div>
        <button type="button" disabled={!active || !canDemo(role, 'correct-demographics')} onClick={corrected}>Save audited correction</button>
      </section>

      <section className="panel">
        <h3>Daily treatment</h3>
        <textarea value={notes} onChange={e => setNotes(e.target.value)} disabled={!active || !canDemo(role, 'treatment')} placeholder="Synthetic observation or care note" />
        <button type="button" disabled={!active || !canDemo(role, 'treatment') || notes.trim().length < 3} onClick={() => { props.onTreatment(notes); setNotes('') }}>Record treatment</button>
        <h4>Treatment history</h4>
        <ul className="timeline">
          {item.treatments.map(treatment => <li key={treatment.id}><strong>{treatment.day}</strong> · {treatment.notes} <span>({treatment.actorRole})</span></li>)}
          {!item.treatments.length ? <li>No treatment entries yet.</li> : null}
        </ul>
      </section>

      <Documents
        documents={documents}
        canDetach={canDemo(role, 'detach-document')}
        canAttachClinical={role !== 'paravet'}
        onAttach={props.onAttach}
        onDetach={(id, detachReason) => props.onDetach(id, detachReason)}
      />

      <section className="panel">
        <h3>Audit history (simulated)</h3>
        {canDemo(role, 'view-audit') ? (
          <ul className="timeline">
            {audits.map(entry => (
              <li key={entry.id}>
                <strong>{entry.operation}</strong> by {entry.actorRole} at {new Date(entry.at).toLocaleString()}
                {entry.reason ? <span> — {entry.reason}</span> : null}
              </li>
            ))}
            {!audits.length ? <li>No audit entries for this episode.</li> : null}
          </ul>
        ) : <p className="hint">Case audit history is visible to simulated doctor and administrator roles, matching the production permission boundary.</p>}
      </section>
    </article>
  )
}
