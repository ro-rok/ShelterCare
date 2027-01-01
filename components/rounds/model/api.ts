/* The one boundary between the screens and whatever keeps the records. The working app implements it over
   HTTP; the public demo implements it in the browser with invented data. Screens import neither. */
import type { AdmitInput, Audit, Case, CaseQuery, CaseType, CaseView, Doc, DocField, Job, MediaRef, Page, Severity, Staff } from './types'

export type ErrorCode =
  | 'VALIDATION_FAILED' | 'INVALID_CREDENTIALS' | 'UNAUTHENTICATED' | 'FORBIDDEN' | 'FIELD_FORBIDDEN' | 'NOT_FOUND' | 'VERSION_CONFLICT' | 'RECORD_CLOSED' | 'AMBIGUOUS_ENTRY' | 'INVALID_STATE' | 'JOB_ACTIVE'
  | 'TOO_LARGE' | 'DOCUMENT_LIMIT' | 'RATE_LIMITED' | 'UPLOAD_IN_PROGRESS' | 'PROVIDER_OUTCOME_UNKNOWN' | 'UNAVAILABLE' | 'OFFLINE' | 'NO_RESPONSE'

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode,
    message: string,
    readonly details: { fields?: Record<string, string>; retryAfter?: number; current?: Case } = {},
    /** The server's X-Request-Id, when it answered. */
    readonly requestId?: string,
  ) { super(message) }
  /** The request may have been applied. The record is checked before anything is sent again. */
  get ambiguous() { return this.code === 'NO_RESPONSE' || this.code === 'PROVIDER_OUTCOME_UNKNOWN' }
}

/** 16 random bytes as hex: one per intended change, reused when that same change is retried. */
export const newKey = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('')

export interface Photo { id: string; file: File }
export interface StaffInput { name: string; email: string; password: string; designation: 'doctor' | 'paravet' }

export interface Api {
  /** Changes after every confirmed write, so live lists know to read again. */
  subscribe: (listener: () => void) => () => void
  revision: () => number

  /** null when nobody is signed in. The only source of who the person is and what they may do. */
  session(): Promise<Staff | null>
  /** Called when the server says the session is over, so the app can show sign-in without losing drafts. */
  onSignedOut(listener: () => void): () => void
  login(email: string, password: string): Promise<Staff>
  logout(): Promise<void>

  listCases(query: CaseQuery): Promise<Page<Case>>
  /** Every open case. */
  worklist(): Promise<Case[]>
  getCase(id: string): Promise<CaseView>
  history(id: string, page: number): Promise<Page<Audit>>

  admit(input: AdmitInput, photos: Photo[], key: string, onStep?: (done: number, total: number) => void): Promise<{ record: Case; replayed: boolean }>
  updateCase(id: string, expectedVersion: number, patch: Partial<Case>): Promise<Case>
  correct(id: string, expectedVersion: number, reason: string, patch: Partial<Case>): Promise<Case>
  recordTreatment(id: string, expectedVersion: number, text: string): Promise<Case>
  correctTreatment(id: string, expectedVersion: number, x: { day: string; text: string; reason: string; entryId?: string }): Promise<Case>
  transfer(id: string, expectedVersion: number, severity: Severity, key: string): Promise<{ successorId: string }>
  release(id: string, expectedVersion: number, x: { releaseDate?: string; dropBackBy?: string; vaccinationDate?: string }): Promise<void>
  deceased(id: string, expectedVersion: number, cause: string): Promise<void>
  archive(id: string, expectedVersion: number, reason: string): Promise<void>
  reopen(id: string, expectedVersion: number, reason: string, confirmation: string): Promise<void>

  upload(recordId: string, field: DocField, file: File, key: string): Promise<void>
  documentInfo(media: MediaRef): Promise<Doc>
  /** An address the browser can show or open. Access is checked when it is requested. */
  contentUrl(ref: string): string
  detach(ref: string, version: number, reason: string, confirmation: string): Promise<void>
  detachLegacy(record: Case, media: MediaRef, reason: string, confirmation: string): Promise<void>

  listJobs(page: number): Promise<Page<Job>>
  queueJob(message: string, key: string): Promise<void>
  cancelJob(id: string, reason: string): Promise<void>
  requeueJob(id: string, reason: string): Promise<void>
  /** Only the demo can run the worker by hand. In the working app it runs on a schedule. */
  runJobs?: () => Promise<number>

  listStaff(): Promise<Staff[]>
  createStaff(x: StaffInput): Promise<void>
  resetPassword(id: string, password: string): Promise<void>
  setAccess(id: string, disabled: boolean, reason: string): Promise<void>
  setNotification(id: string, x: { enabled: boolean; destination?: string; reason: string }): Promise<void>
  adminAudit(page: number): Promise<Page<Audit>>
}

export type { CaseType }
