import mongoose from 'mongoose'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import RegisteredDocument from '@/models/DocumentRegistry'
import { validateDocumentContent } from '@/lib/documents/validation'
import { FakeDocumentProvider } from '@/lib/documents/provider'
import { uploadDocument } from '@/lib/services/documents'
import Dog from '@/models/Dog'
import { admitIpd } from '../fixtures'
import { validPng } from '../fileFixtures'
import { database, makeUser, type TestUser } from '../helpers'

let uploader: TestUser
let actor: {
  id: string; name: string; email: string; designation: 'doctor'; isAdmin: false; sessionId: string
}
let provider: FakeDocumentProvider

beforeEach(async () => {
  await database()
  await mongoose.connection.collection('users')?.deleteMany({})
  await mongoose.connection.collection('sessions')?.deleteMany({})
  await mongoose.connection.collection('documents')?.deleteMany({})
  await mongoose.connection.collection('documentuploadrates')?.deleteMany({})
  uploader = await makeUser('doctor')
  actor = { id: uploader.id, name: uploader.name, email: uploader.email, designation: 'doctor', isAdmin: false, sessionId: 'db-documents' }
  provider = new FakeDocumentProvider()
})

afterEach(async () => {
  await mongoose.connection.db!.admin().command({ configureFailPoint: 'failCommand', mode: 'off' })
})

const uploadInput = () => {
  const buffer = validPng()
  return { buffer, filename: 'database-test.png', content: validateDocumentContent(buffer), fields: {} }
}
const uploadOnce = (key: string) => uploadDocument(actor, uploadInput(), { field: 'photos', idempotencyKey: key }, 'db-request', provider)
const failpoint = (data: object) => mongoose.connection.db!.admin().command({
  configureFailPoint: 'failCommand', mode: { times: 1 }, data,
})

describe('document upload recovery against a real replica set', () => {
  it('does not contact the provider when the durable intent cannot be written', async () => {
    const key = 'db-upload-before-provider'
    await failpoint({ failCommands: ['insert'], errorCode: 2 })
    await expect(uploadOnce(key)).rejects.toBeTruthy()
    expect(provider.uploadCalls).toHaveLength(0)
    await mongoose.connection.db!.admin().command({ configureFailPoint: 'failCommand', mode: 'off' })

    const retried = await uploadOnce(key)
    expect(retried.document.state).toBe('available')
    expect(provider.uploadCalls).toHaveLength(1)
    expect(await RegisteredDocument.countDocuments({})).toBe(1)
  })

  it('recovers when a database update fails after a successful provider upload', async () => {
    const key = 'db-upload-after-provider'
    const faultingProvider = new FakeDocumentProvider()
    const originalUpload = faultingProvider.upload.bind(faultingProvider)
    let armed = true
    faultingProvider.upload = async input => {
      const result = await originalUpload(input)
      if (armed) {
        armed = false
        await failpoint({ failCommands: ['update'], errorCode: 2 })
      }
      return result
    }
    const input = uploadInput()
    await expect(uploadDocument(actor, input, { field: 'photos', idempotencyKey: key }, 'db-request', faultingProvider)).rejects.toBeTruthy()
    expect(faultingProvider.assets.size).toBe(1)
    expect(await RegisteredDocument.findOne({}).lean()).toMatchObject({ state: 'cleanup-pending', providerState: 'uncertain' })

    await mongoose.connection.db!.admin().command({ configureFailPoint: 'failCommand', mode: 'off' })
    const retried = await uploadDocument(actor, input, { field: 'photos', idempotencyKey: key }, 'db-request', faultingProvider)
    expect(retried.document.state).toBe('available')
    expect(await RegisteredDocument.countDocuments({})).toBe(1)
  })

  it('fences a stale uploader after its provider-contact lease expires', async () => {
    const key = 'db-upload-stale-lease-fence'
    let releaseFirst!: () => void
    const gate = new Promise<void>(resolve => { releaseFirst = resolve })
    const slowProvider: FakeDocumentProvider = Object.assign(Object.create(Object.getPrototypeOf(provider)), provider, {
      upload: async (input: Parameters<FakeDocumentProvider['upload']>[0]) => {
        provider.uploadCalls.push({ ...input, buffer: Buffer.from(input.buffer) })
        await gate
        const assetId = `fake-${provider.assets.size + 1}`
        provider.assets.set(input.publicId, { input, assetId })
        return { providerPublicId: input.publicId, providerAssetId: assetId }
      },
    })
    // Avoid double-recording the fake provider call in the custom slow path.
    provider.uploadCalls = []
    const first = uploadDocument(actor, uploadInput(), { field: 'photos', idempotencyKey: key }, 'db-request', slowProvider).catch(error => error)
    // The first provider call is in flight; force its lease to expire before it finishes.
    while (!provider.uploadCalls.length) await new Promise(resolve => setTimeout(resolve, 5))
    await RegisteredDocument.updateOne({}, { $set: { uploadLeaseExpiresAt: new Date(Date.now() - 1000) } })

    const replacement = await uploadDocument(actor, uploadInput(), { field: 'photos', idempotencyKey: key }, 'db-request', provider)
    expect(replacement.document.state).toBe('available')
    releaseFirst()
    const firstOutcome = await first
    expect(firstOutcome).toMatchObject({ code: 'PROVIDER_OUTCOME_UNKNOWN' })
    expect(await RegisteredDocument.countDocuments({})).toBe(1)
    expect(await RegisteredDocument.findOne({}).lean()).toMatchObject({ state: 'available', providerState: 'confirmed' })
  })

  it('heartbeats a long provider upload so a concurrent retry does not acquire its live lease', async () => {
    const key = 'db-upload-heartbeat'
    const slowProvider = new FakeDocumentProvider()
    const originalUpload = slowProvider.upload.bind(slowProvider)
    slowProvider.upload = async input => {
      await new Promise(resolve => setTimeout(resolve, 120))
      return originalUpload(input)
    }
    const input = uploadInput()
    const first = uploadDocument(actor, input, { field: 'photos', idempotencyKey: key, uploadLeaseMs: 50 }, 'db-request', slowProvider)
    await new Promise(resolve => setTimeout(resolve, 70))
    await expect(uploadDocument(actor, input, { field: 'photos', idempotencyKey: key, uploadLeaseMs: 50 }, 'db-request', slowProvider))
      .rejects.toMatchObject({ code: 'UPLOAD_IN_PROGRESS' })
    const completed = await first
    expect(completed.document.state).toBe('available')
    expect(slowProvider.uploadCalls).toHaveLength(1)
    expect(await RegisteredDocument.countDocuments({})).toBe(1)
  })

  it('bounds a hung provider call and reconciles the late provider write without duplicate bytes', async () => {
    const key = 'db-upload-provider-timeout'
    const slowProvider = new FakeDocumentProvider()
    const originalUpload = slowProvider.upload.bind(slowProvider)
    slowProvider.upload = async input => {
      await new Promise(resolve => setTimeout(resolve, 120))
      return originalUpload(input)
    }
    const input = uploadInput()
    await expect(uploadDocument(actor, input, { field: 'photos', idempotencyKey: key, providerTimeoutMs: 50 }, 'db-request', slowProvider))
      .rejects.toMatchObject({ code: 'PROVIDER_OUTCOME_UNKNOWN' })
    await new Promise(resolve => setTimeout(resolve, 100))
    const retried = await uploadDocument(actor, input, { field: 'photos', idempotencyKey: key, providerTimeoutMs: 50 }, 'db-request', slowProvider)
    expect(retried.document.state).toBe('available')
    expect(slowProvider.uploadCalls).toHaveLength(1)
    expect(await RegisteredDocument.countDocuments({})).toBe(1)
  })

  it('does not upload again when retrying an already confirmed provider write', async () => {
    const key = 'db-upload-confirmed-retry'
    const first = await uploadOnce(key)
    expect(provider.uploadCalls).toHaveLength(1)
    await RegisteredDocument.updateOne({ documentId: first.document.documentId }, {
      $set: { state: 'cleanup-pending', providerState: 'confirmed' },
    })
    const retried = await uploadOnce(key)
    expect(retried.document.state).toBe('available')
    expect(provider.uploadCalls).toHaveLength(1)
  })

  it('never exceeds the per-category cap under concurrent uploads racing the last slot', async () => {
    // Capacity is re-proven inside the attaching transaction: even when several uploads
    // race the final slot of a category, the version-guarded write and the snapshot
    // transaction admit at most one of them.
    const dog = await admitIpd(uploader)
    await Dog.collection.updateOne(
      { _id: new Dog.base.Types.ObjectId(String(dog._id)) },
      { $set: { photos: Array.from({ length: 19 }, () => `doc:${'0'.repeat(32)}`) } },
    )
    const race = Array.from({ length: 4 }, (_, index) =>
      uploadDocument(actor, uploadInput(), { field: 'photos', idempotencyKey: `db-cap-race-${index}`, recordId: String(dog._id) }, 'db-request', provider))
    const results = await Promise.allSettled(race)
    const succeeded = results.filter(result => result.status === 'fulfilled')
    expect(succeeded.length).toBe(1)
    for (const rejected of results.filter(result => result.status === 'rejected')) {
      expect((rejected as PromiseRejectedResult).reason).toMatchObject({ status: 409 })
    }
    const after = await Dog.findById(dog._id).lean()
    expect(after!.photos!.filter((photo: string) => photo !== `doc:${'0'.repeat(32)}`)).toHaveLength(1)
    expect(after!.photos).toHaveLength(20)
  })

  it('keeps one registry row and one provider write for simultaneous duplicate submissions', async () => {
    const key = 'db-upload-concurrent-duplicates'
    const results = await Promise.allSettled(Array.from({ length: 8 }, () => uploadOnce(key)))
    expect(results.some(result => result.status === 'fulfilled')).toBe(true)
    for (const rejected of results.filter(result => result.status === 'rejected')) {
      expect((rejected as PromiseRejectedResult).reason).toMatchObject({ code: 'UPLOAD_IN_PROGRESS' })
    }
    expect(await RegisteredDocument.countDocuments({})).toBe(1)
    expect(provider.uploadCalls).toHaveLength(1)

    const replays = await Promise.all(Array.from({ length: 4 }, () => uploadOnce(key)))
    expect(replays.every(result => result.replayed)).toBe(true)
    expect(provider.uploadCalls).toHaveLength(1)
    expect(await RegisteredDocument.countDocuments({})).toBe(1)
  })
})
