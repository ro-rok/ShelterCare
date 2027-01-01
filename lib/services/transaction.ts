import mongoose, { type ClientSession } from 'mongoose'
import AdmissionRequest from '@/models/AdmissionRequest'
import RegisteredDocument from '@/models/DocumentRegistry'
import NotificationJob from '@/models/NotificationJob'
import NotificationRequest from '@/models/NotificationRequest'
import DocumentUploadRate from '@/models/DocumentUploadRate'
import Session from '@/models/Session'
import LoginAttempt from '@/models/LoginAttempt'
import AuditEvent from '@/models/AuditEvent'
import Dog from '@/models/Dog'
import User from '@/models/User'

let indexes: Promise<unknown> | null = null

/** Uniqueness guarantees depend on indexes, so writes wait for them and fail if they cannot be built. */
export function ensureIndexes(): Promise<unknown> {
  indexes ??= Promise.all([
    Dog.init(), User.init(), AuditEvent.init(), AdmissionRequest.init(), RegisteredDocument.init(), NotificationJob.init(),
    NotificationRequest.init(), DocumentUploadRate.init(), Session.init(), LoginAttempt.init(),
  ]).catch(error => {
    indexes = null
    throw error
  })
  return indexes
}

/**
 * Runs `work` in a snapshot transaction. The driver re-runs it on transient errors and
 * retries an unknown commit result, so `work` must read everything it depends on and
 * await its operations one at a time.
 */
export async function inTransaction<T>(work: (session: ClientSession) => Promise<T>): Promise<T> {
  await ensureIndexes()
  const session = await mongoose.startSession()
  try {
    return await session.withTransaction(() => work(session), {
      readConcern: { level: 'snapshot' },
      writeConcern: { w: 'majority' },
      readPreference: 'primary',
    })
  } finally {
    await session.endSession()
  }
}
