import { randomBytes } from 'node:crypto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { POST as upload } from '@/app/api/documents/route'
import { POST as uploadToCase } from '@/app/api/dogs/[id]/documents/route'
import { GET as metadata } from '@/app/api/documents/[documentId]/route'
import { GET as content } from '@/app/api/documents/[documentId]/content/route'
import { POST as detach } from '@/app/api/documents/[documentId]/detach/route'
import { PUT as update } from '@/app/api/dogs/[id]/route'
import { POST as detachLegacy } from '@/app/api/dogs/[id]/documents/detach-legacy/route'
import { GET as reconcileGet, POST as reconcilePost } from '@/app/api/documents/reconcile/route'
import { POST as transfer } from '@/app/api/dogs/[id]/transfer-to-ipd/route'
import { POST as archive } from '@/app/api/dogs/[id]/archive/route'
import Dog from '@/models/Dog'
import RegisteredDocument from '@/models/DocumentRegistry'
import DocumentUploadRate from '@/models/DocumentUploadRate'
import { documentIdFromReference } from '@/lib/documents/references'
import { fakeDocumentProvider } from '@/lib/documents/provider'
import { reconcileDocuments } from '@/lib/services/documents'
import { admitAbc, admitIpd } from '../fixtures'
import { validPdf, validPng } from '../fileFixtures'
import { auditFor, call, makeUser, stored, team, type TestUser } from '../helpers'

process.env.DOCUMENT_PROVIDER = 'fake'

let admin: TestUser, doctor: TestUser, paravet: TestUser

const key = () => `doc-${randomBytes(12).toString('hex')}`
const form = (bytes: Buffer, name: string, type: string, fields: Record<string, string> = {}, fileCount = 1) => {
  const data = new FormData()
  for (let index = 0; index < fileCount; index++) data.append('file', new File([new Uint8Array(bytes)], name, { type }))
  for (const [field, value] of Object.entries(fields)) data.append(field, value)
  return data
}
const postUpload = (as: TestUser | undefined, bytes = validPng(), fields: Record<string, string> = { field: 'photos' }, headers: Record<string, string> = { 'idempotency-key': key() }) =>
  call(upload, { as, raw: form(bytes, fields.field === 'photos' ? 'scan.png' : 'report.pdf', fields.field === 'photos' ? 'image/png' : 'application/pdf', fields), headers })
const registry = async (reference: string) => RegisteredDocument.findOne({ documentId: documentIdFromReference(reference) }).lean()
const cronlessReconcile = () => reconcileDocuments({ dryRun: false, limit: 20 }, fakeDocumentProvider)

beforeEach(async () => {
  ;({ admin, doctor, paravet } = await team())
  fakeDocumentProvider.reset()
  await RegisteredDocument.deleteMany({})
  await DocumentUploadRate.deleteMany({})
})

describe('document upload validation and authorization', () => {
  it('requires authentication, a valid category and role-specific clinical permission', async () => {
    expect((await postUpload(undefined)).status).toBe(401)
    expect((await postUpload(paravet, validPng(), {})).status).toBe(400)
    const clinical = await postUpload(paravet, validPdf(), { field: 'bloodTest.reports' })
    expect(clinical.status).toBe(403)
    expect(fakeDocumentProvider.uploadCalls).toHaveLength(0)
  })

  it('checks actual bytes, size, filename consistency and exactly-one-file structure', async () => {
    const html = Buffer.from('<!doctype html><script>alert(1)</script>')
    expect((await postUpload(admin, html)).status).toBe(400)
    const oversized = Buffer.concat([validPng(), Buffer.alloc(3 * 1024 * 1024)])
    expect((await postUpload(admin, oversized)).status).toBe(413)
    const mismatched = await call(upload, {
      as: admin,
      raw: form(validPng(), 'payload.exe', 'image/png', { field: 'photos' }),
      headers: { 'idempotency-key': key() },
    })
    expect(mismatched.status).toBe(400)
    const two = await call(upload, {
      as: admin,
      raw: form(validPng(), 'scan.png', 'image/png', { field: 'photos' }, 2),
      headers: { 'idempotency-key': key() },
    })
    expect(two.status).toBe(400)
    expect(fakeDocumentProvider.uploadCalls).toHaveLength(0)
  })

  it('stores an authenticated-provider intent without exposing storage identifiers', async () => {
    const result = await postUpload(paravet)
    expect(result.status).toBe(201)
    expect(result.json.document.reference).toMatch(/^doc:[a-f0-9]{32}$/)
    expect(result.json.document).not.toHaveProperty('providerPublicId')
    expect(result.json.document).not.toHaveProperty('sha256')
    expect(fakeDocumentProvider.uploadCalls).toHaveLength(1)
    expect(fakeDocumentProvider.uploadCalls[0].deliveryType).toBe('authenticated')
    const storedDocument = await registry(result.json.document.reference)
    expect(storedDocument).toMatchObject({ state: 'available', providerState: 'confirmed', deliveryType: 'authenticated' })
  })

  it('replays duplicate submissions and rejects key reuse for different bytes', async () => {
    const idempotency = { 'idempotency-key': key() }
    const first = await postUpload(admin, validPng(), { field: 'photos' }, idempotency)
    const replay = await postUpload(admin, validPng(), { field: 'photos' }, idempotency)
    expect(first.status).toBe(201)
    expect(replay.status).toBe(200)
    expect(replay.json.document.documentId).toBe(first.json.document.documentId)
    expect(fakeDocumentProvider.uploadCalls).toHaveLength(1)

    const changed = validPng(1)
    const conflict = await postUpload(admin, changed, { field: 'photos' }, idempotency)
    expect(conflict.status).toBe(409)
    expect(conflict.json.code).toBe('IDEMPOTENCY_KEY_REUSED')
  })

  it('fences simultaneous retries of the same upload key to one provider attempt', async () => {
    const idempotency = { 'idempotency-key': key() }
    const originalUpload = fakeDocumentProvider.upload.bind(fakeDocumentProvider)
    let releaseGate!: () => void
    const gate = new Promise<void>(resolve => { releaseGate = resolve })
    fakeDocumentProvider.upload = async input => {
      const result = originalUpload(input)
      await gate
      return result
    }
    try {
      const firstPromise = postUpload(admin, validPng(), { field: 'photos' }, idempotency)
      await vi.waitFor(() => expect(fakeDocumentProvider.uploadCalls).toHaveLength(1))
      const concurrent = await postUpload(admin, validPng(), { field: 'photos' }, idempotency)
      expect(concurrent.status).toBe(409)
      expect(concurrent.json.code).toBe('UPLOAD_IN_PROGRESS')
      releaseGate()
      const first = await firstPromise
      expect(first.status).toBe(201)
      expect(fakeDocumentProvider.uploadCalls).toHaveLength(1)
    } finally {
      releaseGate?.()
      fakeDocumentProvider.upload = originalUpload
    }
  })

  it('bounds upload rate per actor', async () => {
    const uploader = await makeUser('doctor')
    let last = 0
    for (let index = 0; index < 13; index++) {
      const pdf = Buffer.concat([validPdf(), Buffer.from(`\n%${index}`)])
      last = (await postUpload(uploader, pdf, { field: 'bloodTest.reports' })).status
    }
    expect(last).toBe(429)
  })
})

describe('upload recovery and reconciliation', () => {
  it('marks definite provider rejection as failed without an untracked asset', async () => {
    fakeDocumentProvider.failNext('definite')
    const result = await postUpload(admin)
    expect(result.status).toBe(502)
    expect(result.json.code).toBe('PROVIDER_REJECTED')
    const row = await RegisteredDocument.findOne({}).lean()
    expect(row).toMatchObject({ state: 'failed', providerState: 'not-contacted', failureClass: 'provider-validation' })
  })

  it('recovers an ambiguous provider outcome by retrying the same upload key', async () => {
    fakeDocumentProvider.failNext('ambiguous')
    const idempotency = { 'idempotency-key': key() }
    const failed = await postUpload(admin, validPng(), { field: 'photos' }, idempotency)
    expect(failed.status).toBe(502)
    expect(failed.json.code).toBe('PROVIDER_OUTCOME_UNKNOWN')
    const uncertain = await RegisteredDocument.findOne({}).lean()
    expect(uncertain).toMatchObject({ state: 'cleanup-pending', providerState: 'uncertain' })

    const retried = await postUpload(admin, validPng(), { field: 'photos' }, idempotency)
    expect(retried.status).toBe(200)
    expect(retried.json.document.state).toBe('available')
    // Recovery inspects the deterministic asset identity instead of uploading accepted bytes again.
    expect(fakeDocumentProvider.uploadCalls).toHaveLength(1)
  })

  it('re-uploads only after reconciliation proves the provider object is absent', async () => {
    fakeDocumentProvider.failNext('timeout')
    const idempotency = { 'idempotency-key': key() }
    const failed = await postUpload(admin, validPng(), { field: 'photos' }, idempotency)
    expect(failed.status).toBe(502)
    const retried = await postUpload(admin, validPng(), { field: 'photos' }, idempotency)
    expect(retried.status).toBe(200)
    expect(retried.json.document.state).toBe('available')
    expect(fakeDocumentProvider.uploadCalls).toHaveLength(2)
  })

  it('fails a confirmed-missing uncertain upload and never calls provider deletion', async () => {
    fakeDocumentProvider.failNext('timeout')
    const result = await postUpload(admin)
    expect(result.status).toBe(502)
    await RegisteredDocument.collection.updateOne({}, { $set: { updatedAt: new Date(Date.now() - 20 * 60 * 1000) } })
    const dry = await reconcileDocuments({ dryRun: true, limit: 20 }, fakeDocumentProvider)
    expect(dry.wouldFail).toHaveLength(1)
    expect(await RegisteredDocument.findOne({}).lean()).toMatchObject({ state: 'cleanup-pending' })
    const reconciled = await cronlessReconcile()
    expect(reconciled.failed).toBe(1)
    expect(await RegisteredDocument.findOne({}).lean()).toMatchObject({ state: 'failed', failureClass: 'provider-not-found' })
    expect((await cronlessReconcile()).failed).toBe(0)
    expect(fakeDocumentProvider.deleteCalls).toHaveLength(0)
  })

  it('reports old unassociated uploads as cleanup candidates without destructive deletion', async () => {
    const result = await postUpload(admin)
    expect(result.status).toBe(201)
    await RegisteredDocument.updateOne({}, { $set: { uploadedAt: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000) } })
    const reconciled = await reconcileDocuments({ dryRun: true, limit: 20 }, fakeDocumentProvider)
    expect(reconciled.orphanCandidates).toHaveLength(1)
    expect(reconciled.providerDeletesAttempted).toBe(0)
    expect(fakeDocumentProvider.deleteCalls).toHaveLength(0)
  })
})

describe('document reconciliation endpoint', () => {
  it('uses cron authorization and keeps scheduler GET invocations read-only', async () => {
    expect((await call(reconcileGet)).status).toBe(401)
    const cronHeaders = { authorization: `Bearer ${process.env.CRON_SECRET}` }
    const dry = await call(reconcileGet, { method: 'GET', headers: cronHeaders, query: '?apply=true&limit=5' })
    expect(dry.status).toBe(200)
    expect(dry.json.dryRun).toBe(true)
    const post = await call(reconcilePost, { method: 'POST', headers: cronHeaders })
    expect(post.status).toBe(200)
    expect(post.json).toHaveProperty('providerDeletesAttempted', 0)
  })
})

describe('case association, private delivery and detachment', () => {
  const uploadAttached = async () => {
    const dog = await admitIpd(doctor)
    const data = form(validPng(), 'scan.png', 'image/png', { field: 'photos' })
    const result = await call(uploadToCase, {
      as: paravet,
      raw: data,
      headers: { 'idempotency-key': key() },
      params: { id: dog._id },
    })
    return { dog, result }
  }

  it('associates registry and case atomically and hides provider identity', async () => {
    const { dog, result } = await uploadAttached()
    expect(result.status).toBe(201)
    const reference = result.json.document.reference
    expect(result.json.record.photos).toContain(reference)
    const row = await registry(reference)
    expect(row).toMatchObject({ recordId: dog._id, caseId: dog.caseId, state: 'available', field: 'photos' })
    expect((await stored(dog._id)).photos).toContain(reference)
  })

  it('authorizes content through the application and uses a short-lived provider URL', async () => {
    const { result } = await uploadAttached()
    const documentId = result.json.document.documentId
    expect((await call(content, { params: { documentId } })).status).toBe(401)
    const deniedMetadata = await call(metadata, { as: await makeUser('paravet'), params: { documentId } })
    expect(deniedMetadata.status).toBe(200) // case-linked operational metadata is visible to staff
    const response = await call(content, { as: paravet, params: { documentId } })
    expect(response.status).toBe(307)
    expect(response.res.headers.get('location')).toContain('fake-cloudinary.test/download/')
    expect(response.res.headers.get('cache-control')).toContain('no-store')
  })

  it('lets only the uploader or a doctor retrieve an unattached upload for pre-admission preview', async () => {
    const uploaded = await postUpload(paravet)
    expect(uploaded.status).toBe(201)
    const documentId = uploaded.json.document.documentId
    const own = await call(content, { as: paravet, params: { documentId } })
    expect(own.status).toBe(307)
    const other = await makeUser('paravet')
    expect((await call(content, { as: other, params: { documentId } })).status).toBe(404)
    expect((await call(metadata, { as: other, params: { documentId } })).status).toBe(404)
    expect((await call(content, { as: doctor, params: { documentId } })).status).toBe(307)
  })

  it('rejects ordinary removal of a registered reference', async () => {
    const { dog, result } = await uploadAttached()
    const current = await stored(dog._id)
    const removed = await call(update, {
      as: doctor,
      method: 'PUT',
      body: { expectedVersion: current.version, photos: current.photos.filter((url: string) => url !== result.json.document.reference) },
      params: { id: dog._id },
    })
    expect(removed.status).toBe(409)
    expect(removed.json.code).toBe('DOCUMENT_DETACH_REQUIRED')
  })

  it('lets doctors detach with reason and preserves metadata while denying content', async () => {
    const { dog, result } = await uploadAttached()
    const documentId = result.json.document.documentId
    const version = result.json.document.version
    const forbidden = await call(detach, {
      as: paravet,
      body: { expectedVersion: version, reason: 'wrong animal synthetic', confirmation: 'DETACH' },
      params: { documentId },
    })
    expect(forbidden.status).toBe(403)

    const detached = await call(detach, {
      as: doctor,
      body: { expectedVersion: version, reason: 'wrong animal synthetic', confirmation: 'DETACH' },
      params: { documentId },
    })
    expect(detached.status).toBe(200)
    expect(detached.json.document.state).toBe('detached')
    expect((await stored(dog._id)).photos).not.toContain(result.json.document.reference)
    const row = await registry(result.json.document.reference)
    expect(row).toMatchObject({ state: 'detached', detachReason: 'wrong animal synthetic', providerState: 'confirmed' })
    expect(row?.providerPublicId).toBeTruthy()
    expect((await call(content, { as: doctor, params: { documentId } })).status).toBe(409)
    expect((await call(content, { as: paravet, params: { documentId } })).status).toBe(404)
    const audit = await auditFor(documentId)
    expect(audit.some(event => event.operation === 'document.detach' && event.reason === 'wrong animal synthetic')).toBe(true)
  })

  it('independent review regression: detaching from an archived case removes the frozen reference', async () => {
    const { dog, result } = await uploadAttached()
    const documentId = result.json.document.documentId
    const reference = result.json.document.reference
    const current = await stored(dog._id)
    expect((await call(archive, {
      as: admin,
      body: { expectedVersion: current.version, reason: 'synthetic archival before detach' },
      params: { id: dog._id },
    })).status).toBe(200)
    expect((await stored(dog._id)).photos).toContain(reference)

    const metadataNow = await call(metadata, { as: admin, params: { documentId } })
    const detached = await call(detach, {
      as: admin,
      body: { expectedVersion: metadataNow.json.document.version, reason: 'wrong animal synthetic', confirmation: 'DETACH' },
      params: { documentId },
    })
    expect(detached.status).toBe(200)
    // The archived record is frozen for ordinary writes, but a dangling detached reference
    // must not survive in it: the audited detachment removes it even there.
    expect((await stored(dog._id)).photos).not.toContain(reference)
  })

  it('does not let the legacy endpoint bypass registered document detachment state', async () => {
    const { dog, result } = await uploadAttached()
    const current = await stored(dog._id)
    const bypass = await call(detachLegacy, {
      as: doctor,
      body: {
        expectedVersion: current.version,
        field: 'photos',
        url: result.json.document.reference,
        reason: 'wrong endpoint synthetic',
        confirmation: 'DETACH',
      },
      params: { id: dog._id },
    })
    expect(bypass.status).toBe(400)
    expect((await stored(dog._id)).photos).toContain(result.json.document.reference)
    expect((await registry(result.json.document.reference))?.state).toBe('available')
  })

  it('prevents one registered document from being attached to a second case', async () => {
    const uploaded = await postUpload(paravet)
    expect(uploaded.status).toBe(201)
    const reference = uploaded.json.document.reference
    await admitIpd(doctor, { photos: [reference] })
    const second = await call((await import('@/app/api/dogs/route')).POST, {
      as: doctor,
      headers: { 'idempotency-key': key() },
      body: { name: 'Synthetic Duplicate', photos: [reference], reporter: { name: 'Synthetic Reporter' } },
    })
    expect(second.status).toBe(409)
    expect(second.json.code).toBe('DOCUMENT_CASE_MISMATCH')
  })

  it('does not let one paravet attach another uploader\'s unattached document', async () => {
    const uploaded = await postUpload(doctor)
    expect(uploaded.status).toBe(201)
    await expect(admitIpd(paravet, { photos: [uploaded.json.document.reference] })).rejects.toThrow(/403/)
    expect(fakeDocumentProvider.uploadCalls).toHaveLength(1)
  })

  it('enforces the bounded document count before contacting the provider', async () => {
    const dog = await admitIpd(doctor)
    const refs = {
      photos: Array.from({ length: 20 }, () => `doc:${randomBytes(16).toString('hex')}`),
      prescriptionImages: Array.from({ length: 20 }, () => `doc:${randomBytes(16).toString('hex')}`),
      prescriptionPdfs: Array.from({ length: 10 }, () => `doc:${randomBytes(16).toString('hex')}`),
    }
    await Dog.collection.updateOne({ _id: new Dog.base.Types.ObjectId(dog._id) }, { $set: refs })
    const data = form(validPng(), 'scan.png', 'image/png', { field: 'photos' })
    const result = await call(uploadToCase, {
      as: doctor,
      raw: data,
      headers: { 'idempotency-key': key() },
      params: { id: dog._id },
    })
    expect(result.status).toBe(409)
    expect(result.json.code).toBe('DOCUMENT_LIMIT')
    expect(fakeDocumentProvider.uploadCalls).toHaveLength(0)
  })

  it('rejects uploads to terminal cases', async () => {
    const dog = await admitIpd(doctor)
    await stored(dog._id)
    const { PUT: put } = await import('@/app/api/dogs/[id]/route')
    void put
    const released = await import('@/app/api/dogs/[id]/release/route').then(module => module.POST)
    const release = await call(released, { as: doctor, body: { expectedVersion: 0 }, params: { id: dog._id } })
    expect(release.status).toBe(200)
    const data = form(validPng(), 'scan.png', 'image/png', { field: 'photos' })
    const result = await call(uploadToCase, {
      as: doctor,
      raw: data,
      headers: { 'idempotency-key': key() },
      params: { id: dog._id },
    })
    expect(result.status).toBe(409)
    expect(fakeDocumentProvider.uploadCalls).toHaveLength(0)
  })


  it('copies references across transfer and detaches them from every episode', async () => {
    const source = await admitAbc(doctor)
    const data = form(validPng(), 'scan.png', 'image/png', { field: 'photos' })
    const uploaded = await call(uploadToCase, {
      as: doctor,
      raw: data,
      headers: { 'idempotency-key': key() },
      params: { id: source._id },
    })
    expect(uploaded.status).toBe(201)
    const moved = await call(transfer, {
      as: doctor,
      body: { expectedVersion: 1, severity: 'Moderate' },
      headers: { 'idempotency-key': key() },
      params: { id: source._id },
    })
    expect(moved.status).toBe(200)
    const successorId = moved.json.ipdRecord._id
    expect(moved.json.ipdRecord.photos).toContain(uploaded.json.document.reference)

    const currentDocument = await call(metadata, { as: doctor, params: { documentId: uploaded.json.document.documentId } })
    expect(currentDocument.status).toBe(200)
    const detached = await call(detach, {
      as: doctor,
      body: { expectedVersion: currentDocument.json.document.version, reason: 'wrong episode synthetic', confirmation: 'DETACH' },
      params: { documentId: uploaded.json.document.documentId },
    })
    expect(detached.status).toBe(200)
    expect((await stored(source._id)).photos).not.toContain(uploaded.json.document.reference)
    expect((await stored(successorId)).photos).not.toContain(uploaded.json.document.reference)
    expect((await registry(uploaded.json.document.reference))?.episodeIds).toEqual(expect.arrayContaining([source._id, successorId]))
  })

  it('refuses to propagate a registered reference whose registry ownership does not match the logical case', async () => {
    const source = await admitAbc(doctor)
    const data = form(validPng(), 'scan.png', 'image/png', { field: 'photos' })
    const uploaded = await call(uploadToCase, {
      as: doctor,
      raw: data,
      headers: { 'idempotency-key': key() },
      params: { id: source._id },
    })
    expect(uploaded.status).toBe(201)
    await RegisteredDocument.updateOne({ documentId: uploaded.json.document.documentId }, { $set: { caseId: 'different-logical-case' } })
    const moved = await call(transfer, {
      as: doctor,
      body: { expectedVersion: 1, severity: 'Moderate' },
      headers: { 'idempotency-key': key() },
      params: { id: source._id },
    })
    expect(moved.status).toBe(409)
    expect(moved.json.code).toBe('DOCUMENT_REGISTRY_INCONSISTENT')
    expect(await Dog.countDocuments({ transferSourceId: new Dog.base.Types.ObjectId(source._id) })).toBe(0)
  })

  it('detaches an exact legacy public reference only through the audited legacy endpoint', async () => {
    const dog = await admitIpd(doctor)
    const legacyUrl = 'https://res.cloudinary.com/synthetic/image/upload/v1/sheltercare/legacy.jpg'
    await Dog.collection.updateOne(
      { _id: new Dog.base.Types.ObjectId(dog._id) },
      { $set: { photos: [...((await stored(dog._id)).photos ?? []), legacyUrl] } },
    )
    const current = await stored(dog._id)
    const ordinaryRemoval = await call(update, {
      as: doctor,
      method: 'PUT',
      body: { expectedVersion: current.version, photos: current.photos.filter((url: string) => url !== legacyUrl) },
      params: { id: dog._id },
    })
    expect(ordinaryRemoval.status).toBe(409)
    expect(ordinaryRemoval.json.code).toBe('DOCUMENT_DETACH_REQUIRED')
    expect((await stored(dog._id)).photos).toContain(legacyUrl)
    const result = await call(detachLegacy, {
      as: doctor,
      body: { expectedVersion: current.version, field: 'photos', url: legacyUrl, reason: 'legacy wrong image synthetic', confirmation: 'DETACH' },
      params: { id: dog._id },
    })
    expect(result.status).toBe(200)
    expect((await stored(dog._id)).photos).not.toContain(legacyUrl)
    expect((await auditFor(dog._id)).some(event => event.operation === 'document.detach-legacy')).toBe(true)

    const missing = await call(detachLegacy, {
      as: doctor,
      body: { expectedVersion: current.version + 1, field: 'photos', url: 'https://evil.example/x.jpg', reason: 'missing synthetic', confirmation: 'DETACH' },
      params: { id: dog._id },
    })
    expect(missing.status).toBe(404)
  })
})
