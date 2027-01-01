/* What the screens work with. The production adapter maps the API's records to these, and the public
   demo builds the same shapes from invented data. Shelter days are 'YYYY-MM-DD' in Asia/Kolkata. */
export type Role = 'paravet' | 'doctor' | 'admin'
export type Severity = 'Low' | 'Moderate' | 'High'
export type CaseType = 'abc' | 'ipd-opd'
export type Status = 'active' | 'released' | 'deceased'
export type TransferStatus = 'none' | 'moved-to-ipd' | 'moved-from-abc'
export type HealthArea = 'ears' | 'noseThroat' | 'mouthTeeth' | 'genitals' | 'bodyCoat'
export type DocField = 'photos' | 'prescriptionImages' | 'prescriptionPdfs' | 'bloodTest.reports' | 'gpsPickupLocationPhoto' | 'gpsDropLocationPhoto'

export interface Entry {
  /** Unique on screen. `entryId` is missing on some older records and is then left out of corrections. */
  key: string
  entryId?: string
  /** null = an older entry that was saved without a date. */
  date: string | null
  text: string
  enteredBy: string
  enteredById?: string
  enteredAt: string | null
  revision: number
  /** Set on entries carried over from the earlier episode. */
  origin?: { recordId: string }
  lateEntry?: boolean
  correctedBy?: string
  correctedById?: string
  correctedAt?: string
}

/** A file named by a record. `value` is an opaque `doc:` reference, or a link saved before document protection. */
export interface MediaRef { value: string; field: DocField; filename?: string; uploadedAt?: string }

export interface Reporter { name?: string; contact?: string; address?: string }

export interface Case {
  id: string
  /** Shared by linked episodes of the same animal. */
  caseId: string
  version: number
  caseType: CaseType
  name: string
  tokenNumber?: string
  age?: number
  gender?: 'male' | 'female'
  identificationMark?: string
  microchipped?: boolean
  microchipNumber?: string
  status: Status
  transferStatus: TransferStatus
  transferLink?: { id: string; day: string | null }
  transferredFromKennel?: string
  /** Empty on a few older records that never had one. */
  admissionDate: string
  releaseDate?: string
  deceased?: { cause: string; date: string | null }
  severity: Severity
  generalCondition: string[]
  health: Partial<Record<HealthArea, boolean>>
  healthNotes: Partial<Record<HealthArea, string>>
  vaccination: { known: boolean; rabies?: boolean; nineInOne?: boolean }
  vaccinationDate?: string
  bloodTest: { required: boolean; tests: string[]; lastReportDate?: string }
  surgeryTime?: string
  prescription?: string
  remarks?: string
  pickupLocality?: string
  reporter?: Reporter
  feederName?: string
  feederContact?: string
  pickupCabDriver?: string
  kennelCluster?: string
  pickupBy?: string
  dropBackBy?: string
  lastFeedingTime?: string
  lastDripTime?: string
  treatments: Entry[]
  media: MediaRef[]
  closureHistory: { kind: string; at: string; reopenedBy: string; reopenedReason: string }[]
  archivedAt?: string
  /** The record keeps who admitted it by account and role, not by name. */
  admittedBy?: { userId?: string; name?: string; role?: 'doctor' | 'paravet' }
  createdAt: string
  updatedAt: string
  /** Only the public demo sets this: parameters for its identification drawing. */
  look?: { coat: string; patch: string; ears: 'up' | 'flop' | 'half'; mark: 'blaze' | 'eye' | 'mask' | 'none' }
}

export type DocState = 'pending-upload' | 'cleanup-pending' | 'available' | 'detached' | 'failed'
export interface Doc {
  ref: string
  field: DocField
  name: string
  mime: string
  size: number
  state: DocState
  version: number
  uploadedBy: string
  uploadedAt: string | null
}

export type JobStatus = 'pending' | 'claimed' | 'retryable' | 'simulated' | 'sent' | 'failed' | 'cancelled' | 'uncertain'
export interface Job {
  id: string
  category: 'high-severity' | 'blood-test' | 'manual'
  caseId?: string
  recordId?: string
  /** Staff names only. Destinations are never returned to the interface. */
  recipients: string[]
  status: JobStatus
  attempts: number
  maxAttempts: number
  nextAt?: string
  failure?: string
  reason?: string
  createdAt: string
}

export interface Staff {
  id: string
  name: string
  email: string
  role: Role
  disabled: boolean
  notify: boolean
  hasDestination: boolean
}

export interface Change { field: string; from?: string; to?: string; redacted?: boolean }
export interface Audit {
  id: string
  at: string
  actor: string
  role: Role | null
  operation: string
  recordType: string
  recordId: string
  /** Whose account a staff or sign-in event is about. */
  subject?: string
  reason?: string
  changes: Change[]
}

export interface Page<T> { items: T[]; total: number; page: number; pages: number; pageSize: number }
export interface CaseView {
  record: Case
  /** Every episode of this animal that the record links to, oldest first, this one included. */
  episodes: Case[]
}

export interface CaseQuery {
  q?: string
  caseType?: '' | CaseType
  status?: '' | 'active' | 'released' | 'deceased' | 'moved-to-ipd'
  severity?: '' | Severity
  condition?: string
  vaccination?: '' | 'known' | 'unknown'
  from?: string
  to?: string
  sort?: 'createdAt' | 'admissionDate' | 'severity' | 'name'
  order?: 'asc' | 'desc'
  page?: number
}

export interface AdmitInput extends Partial<Omit<Case, 'id' | 'caseId' | 'version' | 'media' | 'treatments'>> {
  caseType: CaseType
}
