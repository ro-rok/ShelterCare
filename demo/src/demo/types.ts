export type DemoRole = 'admin' | 'doctor' | 'paravet'
export type CaseStatus = 'active' | 'released' | 'deceased'
export type DocumentState = 'available' | 'detached'
export type NotificationStatus = 'pending' | 'retryable' | 'simulated' | 'failed' | 'cancelled' | 'uncertain'

export interface DemoTreatment {
  id: string
  day: string
  notes: string
  actorRole: DemoRole
  createdAt: string
}

export interface DemoCase {
  id: string
  caseId: string
  version: number
  caseType: 'abc' | 'ipd-opd'
  name: string
  tokenNumber?: string
  age?: number
  gender?: 'male' | 'female'
  identificationMark?: string
  admissionDate: string
  status: CaseStatus
  archived: boolean
  transferStatus: 'none' | 'moved-to-ipd' | 'moved-from-abc'
  successorId?: string
  predecessorId?: string
  severity: 'Low' | 'Moderate' | 'High'
  generalCondition: string[]
  prescriptionImages: string[]
  photos: string[]
  bloodTestReports: string[]
  bloodTestRequired: boolean
  treatments: DemoTreatment[]
  releasedAt?: string
  closureReason?: string
  createdAt: string
  updatedAt: string
}

export interface DemoDocument {
  id: string
  caseId?: string
  recordId?: string
  field: 'photos' | 'prescriptionImages' | 'bloodTest.reports'
  filename: string
  kind: 'image' | 'pdf'
  state: DocumentState
  uploadedBy: DemoRole
  createdAt: string
  detachedAt?: string
  detachedBy?: DemoRole
  detachReason?: string
}

export interface DemoNotification {
  id: string
  jobKey: string
  type: 'operational-alert' | 'manual-notification'
  category: 'high-severity' | 'blood-test' | 'manual'
  caseId?: string
  recordId?: string
  status: NotificationStatus
  attempts: number
  maxAttempts: number
  nextAttemptAt: string
  recipient: string
  scenario: 'success' | 'retryable-then-success' | 'retryable-failure' | 'permanent-failure' | 'ambiguous'
  lastErrorClass?: string
  history: Array<{ at: string; outcome: string; errorClass?: string }>
  cancellationReason?: string
  createdAt: string
  updatedAt: string
}

export interface DemoAudit {
  id: string
  recordId: string
  caseId?: string
  operation: string
  actorRole: DemoRole
  at: string
  reason?: string
  changes?: Record<string, unknown>
}

export interface DemoState {
  schemaVersion: 1
  role: DemoRole
  cases: DemoCase[]
  documents: DemoDocument[]
  notifications: DemoNotification[]
  audits: DemoAudit[]
  sequence: number
  notificationScenarioCursor: number
  createdAt: string
  updatedAt: string
}
