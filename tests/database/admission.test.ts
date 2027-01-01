// Real MongoDB replica-set checks for admission idempotency. Faults are server-injected.
import mongoose from 'mongoose'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { POST as admit } from '@/app/api/dogs/route'
import { PUT as update } from '@/app/api/dogs/[id]/route'
import AdmissionRequest from '@/models/AdmissionRequest'
import AuditEvent from '@/models/AuditEvent'
import Dog from '@/models/Dog'
import { call, makeUser, type TestUser } from '../helpers'

let doctor: TestUser, other: TestUser
beforeAll(async () => ([doctor, other] = await Promise.all([makeUser('doctor'), makeUser('doctor')])))
afterEach(async () => {
  vi.restoreAllMocks()
  await mongoose.connection.db!.admin().command({ configureFailPoint: 'failCommand', mode: 'off' })
})

let sequence = 0
const key = () => `admission-test-${String(++sequence).padStart(6, '0')}`
const payload = (name = `Synthetic Idempotent ${sequence}`) => ({
  name,
  admissionDate: '2026-01-10',
  photos: [],
  reporter: { name: 'Synthetic Reporter' },
})
const send = (as: TestUser, body: object, idempotencyKey?: string) =>
  call(admit, { as, body, headers: idempotencyKey ? { 'idempotency-key': idempotencyKey } : {} })
const countNamed = (name: string) => Dog.collection.countDocuments({ name })
const failpoint = (data: object) =>
  mongoose.connection.db!.admin().command({ configureFailPoint: 'failCommand', mode: { times: 1 }, data })

describe('admission idempotency contract', () => {
  it('requires a well-formed client key', async () => {
    expect((await send(doctor, payload('No key'))).status).toBe(400)
    expect((await send(doctor, payload('Bad key'), 'short')).status).toBe(400)
    expect(await countNamed('No key')).toBe(0)
  })

  it('replays the exact committed response, even after the record later changes', async () => {
    const idempotencyKey = key()
    const body = payload()
    const first = await send(doctor, body, idempotencyKey)
    expect(first.status).toBe(201)
    expect(first.res.headers.get('idempotent-replay')).toBeNull()

    expect((await call(update, {
      as: doctor,
      method: 'PUT',
      params: { id: first.json._id },
      body: { expectedVersion: 0, remarks: 'changed after the original response' },
    })).status).toBe(200)

    const again = await send(doctor, body, idempotencyKey)
    expect(again.status).toBe(200)
    expect(again.res.headers.get('idempotent-replay')).toBe('true')
    expect(again.json).toEqual(first.json)
    expect(await countNamed(body.name)).toBe(1)
    expect(await AdmissionRequest.countDocuments({ key: `${doctor.id}:${idempotencyKey}` })).toBe(1)
  })

  it('treats object order, equivalent dates and omitted empty values as the same request', async () => {
    const idempotencyKey = key()
    const first = await send(doctor, {
      name: 'Canonical Admission', admissionDate: '2026-01-10', age: null, photos: [], prescriptionImages: [],
      bloodTest: { required: false, tests: [], reports: [] },
    }, idempotencyKey)
    expect(first.status).toBe(201)
    const equivalent = await send(doctor, {
      admissionDate: '2026-01-10T10:00:00+05:30', name: 'Canonical Admission',
    }, idempotencyKey)
    expect(equivalent.status).toBe(200)
    expect(equivalent.json).toEqual(first.json)
    expect(await countNamed('Canonical Admission')).toBe(1)
  })

  it('rejects a conflicting request under the same key without writing a second record', async () => {
    const idempotencyKey = key()
    expect((await send(doctor, payload('Original Request'), idempotencyKey)).status).toBe(201)
    const conflicting = await send(doctor, payload('Conflicting Request'), idempotencyKey)
    expect(conflicting.status).toBe(409)
    expect(conflicting.json.code).toBe('IDEMPOTENCY_KEY_REUSED')
    expect(await countNamed('Conflicting Request')).toBe(0)
  })

  it('scopes a key to its actor and never deduplicates admissions by demographics', async () => {
    const idempotencyKey = key()
    const body = payload('Same Looking Animal')
    expect((await send(doctor, body, idempotencyKey)).status).toBe(201)
    expect((await send(other, body, idempotencyKey)).status).toBe(201)
    expect((await send(doctor, body, key())).status).toBe(201)
    expect(await countNamed('Same Looking Animal')).toBe(3)
  })
})

describe('simultaneous admission submissions', () => {
  it('creates at most one record for concurrent copies of one submission', async () => {
    const idempotencyKey = key()
    const body = payload('Concurrent One')
    const results = await Promise.all(Array.from({ length: 8 }, () => send(doctor, body, idempotencyKey)))

    expect(results.filter(result => result.status === 201)).toHaveLength(1)
    expect(results.filter(result => result.status === 200)).toHaveLength(7)
    expect(new Set(results.map(result => result.json._id)).size).toBe(1)
    expect(await countNamed('Concurrent One')).toBe(1)
    expect(await AdmissionRequest.countDocuments({ key: `${doctor.id}:${idempotencyKey}` })).toBe(1)
    expect(await AuditEvent.countDocuments({ operation: 'case.admit', recordId: results[0].json._id })).toBe(1)
  })

  it('does not collapse simultaneous independent admissions merely because they look alike', async () => {
    const body = payload('Concurrent Independent')
    const results = await Promise.all(Array.from({ length: 4 }, () => send(doctor, body, key())))
    expect(results.map(result => result.status)).toEqual(Array(4).fill(201))
    expect(new Set(results.map(result => result.json._id)).size).toBe(4)
    expect(await countNamed('Concurrent Independent')).toBe(4)
  })
})

describe('admission rollback and ambiguous commits', () => {
  it('rolls back the admission and idempotency record when the audit write fails', async () => {
    const idempotencyKey = key()
    const body = payload('Audit Rollback')
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(AuditEvent, 'insertMany').mockRejectedValueOnce(new Error('injected'))

    expect((await send(doctor, body, idempotencyKey)).status).toBe(500)
    expect(await countNamed('Audit Rollback')).toBe(0)
    expect(await AdmissionRequest.countDocuments({ key: `${doctor.id}:${idempotencyKey}` })).toBe(0)
    vi.restoreAllMocks()

    expect((await send(doctor, body, idempotencyKey)).status).toBe(201)
    expect(await countNamed('Audit Rollback')).toBe(1)
  })

  it('rolls back when the server refuses the transaction commit', async () => {
    const idempotencyKey = key()
    const body = payload('Commit Refused')
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await failpoint({ failCommands: ['commitTransaction'], errorCode: 2 })
    expect((await send(doctor, body, idempotencyKey)).status).toBe(500)
    expect(await countNamed('Commit Refused')).toBe(0)
    expect(await AdmissionRequest.countDocuments({ key: `${doctor.id}:${idempotencyKey}` })).toBe(0)
  })

  it('returns the committed admission when the commit outcome was ambiguous', async () => {
    const idempotencyKey = key()
    const body = payload('Ambiguous Commit')
    await failpoint({ failCommands: ['commitTransaction'], writeConcernError: { code: 100, errmsg: 'injected write concern failure' } })
    const result = await send(doctor, body, idempotencyKey)
    expect(result.status).toBe(200)
    expect(result.res.headers.get('idempotent-replay')).toBe('true')
    expect(await countNamed('Ambiguous Commit')).toBe(1)
    expect((await send(doctor, body, idempotencyKey)).json).toEqual(result.json)
  })

  it('enforces the idempotency key in the database rather than only in application code', async () => {
    const idempotencyKey = key()
    const body = payload('Unique Key')
    expect((await send(doctor, body, idempotencyKey)).status).toBe(201)
    await expect(AdmissionRequest.create({
      key: `${doctor.id}:${idempotencyKey}`,
      actorId: doctor.id,
      requestHash: 'different',
      recordId: new mongoose.Types.ObjectId().toString(),
      response: {},
    })).rejects.toMatchObject({ code: 11000 })
  })
})
