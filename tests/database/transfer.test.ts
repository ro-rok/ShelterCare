// Real MongoDB transactions. Faults are injected by the server itself (failCommand),
// so the driver's retry behaviour is exercised rather than imitated.
import mongoose from 'mongoose'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { PUT as update } from '@/app/api/dogs/[id]/route'
import { POST as transfer } from '@/app/api/dogs/[id]/transfer-to-ipd/route'
import AuditEvent from '@/models/AuditEvent'
import Dog from '@/models/Dog'
import { admitAbc } from '../fixtures'
import { auditFor, call, makeUser, stored, type TestUser } from '../helpers'

let doctor: TestUser, other: TestUser
beforeAll(async () => ([doctor, other] = await Promise.all([makeUser('doctor'), makeUser('doctor')])))
afterEach(async () => {
  vi.restoreAllMocks()
  await failpoint('off')
})

let sequence = 0
const newKey = () => `synthetic-key-${String(++sequence).padStart(6, '0')}`

const move = (id: string, options: { as?: TestUser; key?: string; severity?: string; version?: number } = {}) =>
  call(transfer, {
    as: options.as ?? doctor,
    params: { id },
    headers: { 'idempotency-key': options.key ?? newKey() },
    body: { expectedVersion: options.version ?? 0, severity: options.severity ?? 'Moderate' },
  })

const successors = (sourceId: string) =>
  Dog.collection.find({ transferSourceId: new mongoose.Types.ObjectId(sourceId) }).toArray()

function failpoint(mode: 'off' | { times: number }, data?: object) {
  return mongoose.connection.db!.admin().command({ configureFailPoint: 'failCommand', mode, ...(data ? { data } : {}) })
}

async function expectUntouched(id: string) {
  expect(await stored(id)).toMatchObject({ transferStatus: 'none', version: 0, status: 'active' })
  expect((await stored(id)).transferLink).toBeUndefined()
  expect(await successors(id)).toHaveLength(0)
  expect(await auditFor(id)).toHaveLength(1) // admission only
}

async function expectLinked(id: string) {
  const source = await stored(id)
  const [successor, ...extra] = await successors(id)
  expect(extra).toHaveLength(0)
  expect(source).toMatchObject({ transferStatus: 'moved-to-ipd', version: 1, caseId: successor.caseId })
  expect(String(source.transferLink.linkedRecordId)).toBe(String(successor._id))
  expect(String(successor.transferLink.linkedRecordId)).toBe(id)
  expect(successor).toMatchObject({ caseType: 'ipd-opd', transferStatus: 'moved-from-abc', version: 0 })
  expect((await auditFor(id)).map(e => e.operation)).toEqual(['case.admit', 'case.transfer-out'])
  expect((await auditFor(String(successor._id))).map(e => e.operation)).toEqual(['case.transfer-in'])
  return successor
}

describe('transfer', () => {
  it('creates two linked records and keeps the source data and documents', async () => {
    const source = await admitAbc(doctor)
    const result = await move(source._id)
    expect(result.status).toBe(200)
    expect(result.json.replayed).toBe(false)
    expect(result.json.ipdRecord).not.toHaveProperty('transferKey')
    const successor = await expectLinked(source._id)
    expect(successor.photos).toEqual((await stored(source._id)).photos)
    expect(successor.name).toBe(source.tokenNumber)
  })

  it('needs an Idempotency-Key and the version that was reviewed', async () => {
    const source = await admitAbc(doctor)
    const noKey = await call(transfer, { as: doctor, params: { id: source._id }, body: { expectedVersion: 0, severity: 'Low' } })
    expect(noKey.status).toBe(400)
    await call(update, { as: doctor, method: 'PUT', params: { id: source._id }, body: { expectedVersion: 0, remarks: 'changed since review' } })
    expect((await move(source._id, { version: 0 })).json.code).toBe('VERSION_CONFLICT')
    expect(await successors(source._id)).toHaveLength(0)
  })
})

describe('simultaneous and repeated requests', () => {
  it.each([1, 2, 3, 4, 5])('lets exactly one of many simultaneous transfers succeed (round %i)', async () => {
    const source = await admitAbc(doctor)
    const results = await Promise.all(Array.from({ length: 8 }, (_, i) => move(source._id, { as: i % 2 ? other : doctor })))
    expect(results.map(r => r.status).sort()).toEqual([200, 409, 409, 409, 409, 409, 409, 409])
    for (const lost of results.filter(r => r.status === 409)) {
      expect(['ALREADY_TRANSFERRED', 'VERSION_CONFLICT']).toContain(lost.json.code)
    }
    await expectLinked(source._id)
  })

  it('answers simultaneous duplicates of one submission with the same result', async () => {
    const source = await admitAbc(doctor)
    const key = newKey()
    const results = await Promise.all(Array.from({ length: 8 }, () => move(source._id, { key })))
    expect(results.map(r => r.status)).toEqual(Array(8).fill(200))
    expect(new Set(results.map(r => r.json.ipdRecord._id)).size).toBe(1)
    expect(results.filter(r => !r.json.replayed)).toHaveLength(1)
    await expectLinked(source._id)
  })

  it('replays a committed transfer and refuses a different request under the same key', async () => {
    const source = await admitAbc(doctor)
    const key = newKey()
    const first = await move(source._id, { key })
    const again = await move(source._id, { key })
    expect(again).toMatchObject({ status: 200, json: { replayed: true } })
    expect(again.json.ipdRecord._id).toBe(first.json.ipdRecord._id)

    expect((await move(source._id, { key, severity: 'High' })).json.code).toBe('IDEMPOTENCY_KEY_REUSED')
    const second = await admitAbc(doctor)
    expect((await move(second._id, { key })).json.code).toBe('IDEMPOTENCY_KEY_REUSED')
    expect(await successors(second._id)).toHaveLength(0)

    const fresh = await move(source._id)
    expect(fresh).toMatchObject({ status: 409, json: { code: 'ALREADY_TRANSFERRED', linkedRecordId: first.json.ipdRecord._id } })
    // Another user sending the same key string does not receive the first user's result.
    expect((await move(source._id, { as: other, key })).status).toBe(409)
  })

  it('never lets an edit and a transfer of the same version both succeed', async () => {
    for (let round = 0; round < 5; round++) {
      const source = await admitAbc(doctor)
      const [edited, moved] = await Promise.all([
        call(update, { as: other, method: 'PUT', params: { id: source._id }, body: { expectedVersion: 0, remarks: 'late edit' } }),
        move(source._id),
      ])
      expect([edited.status, moved.status].sort()).toEqual([200, 409])
      if (moved.status === 200) await expectLinked(source._id)
      else expect(await successors(source._id)).toHaveLength(0)
    }
  })
})

describe('failure atomicity', () => {
  it.each([
    ['the successor insert', () => vi.spyOn(Dog, 'create').mockRejectedValueOnce(new Error('injected'))],
    ['the audit write', () => vi.spyOn(AuditEvent, 'insertMany').mockRejectedValueOnce(new Error('injected'))],
  ])('leaves nothing behind when %s fails, and a retry succeeds', async (_name, inject) => {
    const source = await admitAbc(doctor)
    const key = newKey()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    inject()
    expect((await move(source._id, { key })).status).toBe(500)
    await expectUntouched(source._id)

    expect((await move(source._id, { key })).status).toBe(200)
    await expectLinked(source._id)
  })

  it('rolls back when the server refuses the commit', async () => {
    const source = await admitAbc(doctor)
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await failpoint({ times: 1 }, { failCommands: ['commitTransaction'], errorCode: 2 })
    expect((await move(source._id)).status).toBe(500)
    await expectUntouched(source._id)
  })

  it('re-runs the whole transaction after a transient error', async () => {
    const source = await admitAbc(doctor)
    const create = vi.spyOn(Dog, 'create')
    await failpoint({ times: 1 }, { failCommands: ['insert'], errorCode: 112, errorLabels: ['TransientTransactionError'] })
    expect((await move(source._id)).status).toBe(200)
    expect(create).toHaveBeenCalledTimes(2)
    await expectLinked(source._id)
  })

  it('retries a commit whose outcome is unknown without applying it twice', async () => {
    const source = await admitAbc(doctor)
    await failpoint({ times: 1 }, { failCommands: ['commitTransaction'], writeConcernError: { code: 91, errmsg: 'injected shutdown' } })
    expect((await move(source._id)).status).toBe(200)
    await expectLinked(source._id)
  })

  it('returns the committed result when the commit succeeds but an error comes back', async () => {
    const source = await admitAbc(doctor)
    await failpoint({ times: 1 }, { failCommands: ['commitTransaction'], writeConcernError: { code: 100, errmsg: 'injected write concern failure' } })
    const result = await move(source._id)
    expect(result).toMatchObject({ status: 200, json: { replayed: true } })
    const successor = await expectLinked(source._id)
    expect(result.json.ipdRecord._id).toBe(String(successor._id))
  })
})

describe('database-enforced identity', () => {
  it('cannot hold two successors for one source', async () => {
    const source = await admitAbc(doctor)
    await move(source._id)
    const transferSourceId = new mongoose.Types.ObjectId(source._id)
    await expect(Dog.create({ name: 'duplicate', transferSourceId })).rejects.toMatchObject({ code: 11000 })

    // Even if the source's status were lost, as the old migration could do.
    await Dog.collection.updateOne({ _id: transferSourceId }, { $set: { transferStatus: 'none', version: 0 }, $unset: { transferLink: 1 } })
    expect((await move(source._id)).json.code).toBe('ALREADY_TRANSFERRED')
    expect(await successors(source._id)).toHaveLength(1)
  })

  it('also recognises a legacy successor link even when the id was stored as a string', async () => {
    const source = await admitAbc(doctor)
    await Dog.collection.insertOne({
      name: 'legacy successor',
      transferLink: { linkedRecordId: source._id, direction: 'ipd-from-abc' },
    })
    expect((await move(source._id)).json.code).toBe('ALREADY_TRANSFERRED')
    expect((await stored(source._id)).transferStatus).toBe('none')
  })
})
