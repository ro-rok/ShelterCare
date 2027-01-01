import { describe, expect, it } from 'vitest'
import DocumentUploadRate from '@/models/DocumentUploadRate'
import Dog from '@/models/Dog'
import LoginAttempt from '@/models/LoginAttempt'
import NotificationJob from '@/models/NotificationJob'
import RegisteredDocument from '@/models/DocumentRegistry'
import Session from '@/models/Session'
import { connectDB } from '@/lib/db'
import { ensureIndexes } from '@/lib/services/transaction'

describe('durable index initialization', () => {
  it('builds the unique and expiry indexes relied on by stage workflows', async () => {
    await connectDB()
    await ensureIndexes()
    const [documents, rates, sessions, logins, jobs, dogs] = await Promise.all([
      RegisteredDocument.collection.indexes(),
      DocumentUploadRate.collection.indexes(),
      Session.collection.indexes(),
      LoginAttempt.collection.indexes(),
      NotificationJob.collection.indexes(),
      Dog.collection.indexes(),
    ])
    expect(documents.some(index => index.unique && JSON.stringify(index.key) === JSON.stringify({ uploadKey: 1 }))).toBe(true)
    expect(documents.some(index => JSON.stringify(index.key) === JSON.stringify({ state: 1, uploadedAt: 1 }))).toBe(true)
    expect(jobs.some(index => index.unique && JSON.stringify(index.key) === JSON.stringify({ jobKey: 1 }))).toBe(true)
    expect(jobs.some(index => index.unique && JSON.stringify(index.key) === JSON.stringify({ idempotencyKey: 1 }))).toBe(true)
    // Stage 4 browse/scan/count compounds (see models/Dog.ts for the measured rationale).
    expect(dogs.some(index => JSON.stringify(index.key) === JSON.stringify({ archivedAt: 1, createdAt: -1, _id: 1 }))).toBe(true)
    expect(dogs.some(index => JSON.stringify(index.key) === JSON.stringify({ archivedAt: 1, status: 1, _id: 1 }))).toBe(true)
    expect(dogs.some(index => JSON.stringify(index.key) === JSON.stringify({ archivedAt: 1, status: 1, caseType: 1, transferStatus: 1, severity: 1 }))).toBe(true)
    for (const indexes of [rates, sessions, logins]) {
      expect(indexes.some(index => index.expireAfterSeconds === 0 && JSON.stringify(index.key) === JSON.stringify({ expiresAt: 1 }))).toBe(true)
    }
  })
})
