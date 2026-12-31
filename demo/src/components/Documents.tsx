import { useState } from 'react'
import type { DemoDocument } from '../demo/types'

interface Props {
  documents: DemoDocument[]
  canDetach: boolean
  onAttach(field: 'photos' | 'prescriptionImages' | 'bloodTest.reports'): void
  canAttachClinical: boolean
  onDetach(documentId: string, reason: string): void
}

export default function Documents({ documents, canDetach, canAttachClinical, onAttach, onDetach }: Props) {
  const [pendingDetach, setPendingDetach] = useState<string | null>(null)
  const [reason, setReason] = useState('')

  const confirm = (id: string) => {
    onDetach(id, reason)
    setPendingDetach(null)
    setReason('')
  }

  return (
    <section className="panel">
      <h3>Documents (simulated private registry)</h3>
      <p className="hint">Synthetic metadata only. No Cloudinary request or real file upload occurs.</p>
      <div className="button-row">
        <button type="button" onClick={() => onAttach('photos')}>Associate synthetic photo</button>
        <button type="button" onClick={() => onAttach('prescriptionImages')}>Associate prescription image</button>
        {canAttachClinical ? <button type="button" onClick={() => onAttach('bloodTest.reports')}>Associate synthetic blood PDF</button> : null}
      </div>
      <div className="document-grid">
        {documents.map(document => (
          <div key={document.id} className={`document ${document.state}`}>
            {document.state === 'available' ? (
              <a className="fixture-link" href={document.kind === 'pdf' ? '/synthetic-report.pdf' : '/synthetic-photo.svg'} target="_blank" rel="noreferrer">
                {document.kind === 'pdf' ? <span className="document-icon">PDF</span> : <span className="fixture-image" role="img" aria-label="Synthetic animal fixture" />}
              </a>
            ) : <div className="document-icon">{document.kind === 'pdf' ? 'PDF' : 'IMG'}</div>}
            <strong>{document.filename}</strong>
            <span>{document.field} · {document.state}</span>
            <span>uploaded by {document.uploadedBy}</span>
            {document.state === 'detached' ? <span className="warning">Detached: {document.detachReason}</span> : null}
            {document.state === 'available' && canDetach && pendingDetach !== document.id ? (
              <button type="button" className="danger-link" onClick={() => { setPendingDetach(document.id); setReason('') }}>Detach with audit</button>
            ) : null}
            {document.state === 'available' && canDetach && pendingDetach === document.id ? (
              <div className="inline-confirm">
                <input
                  value={reason}
                  onChange={event => setReason(event.target.value)}
                  placeholder="Detachment reason (min 5 characters)"
                  maxLength={500}
                  aria-label="Detachment reason"
                />
                <div className="button-row">
                  <button type="button" className="danger-link" disabled={reason.trim().length < 5} onClick={() => confirm(document.id)}>Confirm detach</button>
                  <button type="button" className="link" onClick={() => { setPendingDetach(null); setReason('') }}>Cancel</button>
                </div>
              </div>
            ) : null}
          </div>
        ))}
        {!documents.length ? <p className="empty">No documents associated with this synthetic case.</p> : null}
      </div>
    </section>
  )
}
