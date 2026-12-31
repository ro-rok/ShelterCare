import type { DemoAudit, DemoCase, DemoDocument, DemoNotification, DemoState } from './types'

const now = () => new Date().toISOString()
const day = (offset: number) => {
  const value = new Date(Date.now() + offset * 86_400_000)
  return value.toISOString().slice(0, 10)
}

export function seedDemoState(): DemoState {
  const at = now()
  const cases: DemoCase[] = [
    {
      id: 'case-abc-1', caseId: 'logical-abc-1', version: 0, caseType: 'abc', name: 'ABC-1024', tokenNumber: 'ABC-1024',
      age: 3, gender: 'female', identificationMark: 'Synthetic white chest patch', admissionDate: day(-6), status: 'active', archived: false,
      transferStatus: 'none', severity: 'Low', generalCondition: ['ABC'], photos: ['doc-seed-photo-1'], prescriptionImages: [],
      bloodTestReports: [], bloodTestRequired: false, treatments: [{ id: 'treatment-seed-1', day: day(-1), notes: 'Synthetic post-operative observation: eating and stable.', actorRole: 'paravet', createdAt: at }],
      createdAt: at, updatedAt: at,
    },
    {
      id: 'case-ipd-1', caseId: 'logical-ipd-1', version: 0, caseType: 'ipd-opd', name: 'Synthetic Bruno',
      age: 6, gender: 'male', identificationMark: 'Synthetic limp on left hind leg', admissionDate: day(-3), status: 'active', archived: false,
      transferStatus: 'none', severity: 'High', generalCondition: ['CKD'], photos: ['doc-seed-photo-2'], prescriptionImages: ['doc-seed-prescription-1'],
      bloodTestReports: [], bloodTestRequired: true, treatments: [{ id: 'treatment-seed-2', day: day(-1), notes: 'Synthetic fluids administered; appetite low.', actorRole: 'doctor', createdAt: at }],
      createdAt: at, updatedAt: at,
    },
    {
      id: 'case-ipd-2', caseId: 'logical-ipd-2', version: 0, caseType: 'ipd-opd', name: 'Synthetic Meera',
      age: 2, gender: 'female', admissionDate: day(-10), status: 'released', archived: false,
      transferStatus: 'none', severity: 'Moderate', generalCondition: ['Fracture'], photos: [], prescriptionImages: [],
      bloodTestReports: [], bloodTestRequired: false, treatments: [], releasedAt: day(-1), closureReason: 'Synthetic recovery and release', createdAt: at, updatedAt: at,
    },
  ]
  const documents: DemoDocument[] = [
    { id: 'doc-seed-photo-1', caseId: 'logical-abc-1', recordId: 'case-abc-1', field: 'photos', filename: 'synthetic-abc-photo.svg', kind: 'image', state: 'available', uploadedBy: 'paravet', createdAt: at },
    { id: 'doc-seed-photo-2', caseId: 'logical-ipd-1', recordId: 'case-ipd-1', field: 'photos', filename: 'synthetic-bruno-photo.svg', kind: 'image', state: 'available', uploadedBy: 'paravet', createdAt: at },
    { id: 'doc-seed-prescription-1', caseId: 'logical-ipd-1', recordId: 'case-ipd-1', field: 'prescriptionImages', filename: 'synthetic-prescription.svg', kind: 'image', state: 'available', uploadedBy: 'doctor', createdAt: at },
  ]
  const notifications: DemoNotification[] = []
  const audits: DemoAudit[] = cases.flatMap(item => [{
    id: `audit-seed-${item.id}`, recordId: item.id, caseId: item.caseId, operation: 'case.admit', actorRole: 'doctor' as const,
    at, changes: { caseType: item.caseType, severity: item.severity },
  }])
  return { schemaVersion: 1, role: 'paravet', cases, documents, notifications, audits, sequence: 100, notificationScenarioCursor: 0, createdAt: at, updatedAt: at }
}
