import type { DemoCase } from '../demo/types'

interface Props {
  cases: DemoCase[]
  selectedId?: string
  onSelect(id: string): void
}

export default function CaseList({ cases, selectedId, onSelect }: Props) {
  return (
    <div className="case-list">
      {cases.map(item => (
        <button type="button" key={item.id} onClick={() => onSelect(item.id)} className={`case-card ${selectedId === item.id ? 'selected' : ''}`}>
          <span className="case-title">{item.caseType === 'abc' ? item.tokenNumber || item.name : item.name}</span>
          <span className="case-meta">{item.caseType.toUpperCase()} · {item.severity} · {item.status}</span>
          <span className="case-meta">{item.generalCondition.join(', ') || 'General'} · admitted {item.admissionDate}</span>
        </button>
      ))}
      {!cases.length ? <p className="empty">No synthetic cases match the current filters.</p> : null}
    </div>
  )
}
