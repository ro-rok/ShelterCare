import { beforeAll, describe, expect, it } from 'vitest'
import { POST as archive } from '@/app/api/dogs/[id]/archive/route'
import { POST as deceased } from '@/app/api/dogs/[id]/deceased/route'
import { POST as release } from '@/app/api/dogs/[id]/release/route'
import { POST as reopen } from '@/app/api/dogs/[id]/reopen/route'
import { POST as transfer } from '@/app/api/dogs/[id]/transfer-to-ipd/route'
import Dog from '@/models/Dog'
import { today } from '@/lib/domain/calendar'
import { admitAbc, admitIpd } from '../fixtures'
import { auditFor, call, stored, team, type TestUser } from '../helpers'

let admin: TestUser, doctor: TestUser, paravet: TestUser
beforeAll(async () => ({ admin, doctor, paravet } = await team()))

const on = (id: string) => ({ params: { id } })
const send = (as: TestUser, id: string, body: object) => call(reopen, { as, body, ...on(id) })
const valid = (expectedVersion: number) => ({ expectedVersion, reason: 'Closed by mistake', confirmation: 'REOPEN' })
const closeAsReleased = async () => {
  const dog = await admitIpd(doctor)
  const closed = await call(release, { as: doctor, body: { expectedVersion: 0 }, ...on(dog._id) })
  expect(closed.status).toBe(200)
  return closed.json
}

describe('audited reopening of mistakenly closed cases', () => {
  it('is administrator-only and requires the version, reason and explicit confirmation', async () => {
    const dog = await closeAsReleased()
    expect((await send(doctor, dog._id, valid(1))).status).toBe(403)
    expect((await send(paravet, dog._id, valid(1))).status).toBe(403)
    expect((await send(admin, dog._id, { expectedVersion: 1, reason: 'Closed by mistake' })).status).toBe(400)
    expect((await send(admin, dog._id, { ...valid(1), confirmation: 'reopen' })).status).toBe(400)
    expect((await send(admin, dog._id, { ...valid(1), reason: 'no' })).status).toBe(400)
    expect((await send(admin, dog._id, valid(0))).status).toBe(409)
    expect((await stored(dog._id)).status).toBe('released')
  })

  it('reopens a released case as active, preserving closure details in history and audit', async () => {
    const dog = await closeAsReleased()
    const result = await send(admin, dog._id, valid(1))
    expect(result.status).toBe(200)
    expect(result.json).toMatchObject({ status: 'active', caseType: 'ipd-opd', version: 2 })
    expect(result.json.releaseDate).toBeUndefined()
    expect(result.json.closureHistory).toHaveLength(1)
    expect(result.json.closureHistory[0]).toMatchObject({
      status: 'released',
      releaseDate: `${today()}T00:00:00.000Z`,
      reopenedBy: { userId: admin.id },
      reopenReason: 'Closed by mistake',
    })

    const events = await auditFor(dog._id)
    expect(events.map(event => event.operation)).toEqual(['case.admit', 'case.release', 'case.reopen'])
    expect(((events[1]?.changes ?? {}) as Record<string, Record<string, unknown>>).releaseDate.after).toBeTruthy()
    expect(events[2]).toMatchObject({
      operation: 'case.reopen',
      reason: 'Closed by mistake',
      actor: { userId: admin.id, role: 'admin-doctor' },
    })
    expect(events[2].changes).toMatchObject({
      status: { before: 'released', after: 'active' },
      closure: { preservedIn: 'closureHistory' },
    })
    expect((((events[2]?.changes ?? {}) as Record<string, never | Record<string, Record<string, Record<string, unknown>>>>).closure?.before)?.releaseDate).toBeTruthy()
  })

  it('preserves the deceased date and cause rather than silently erasing them', async () => {
    const dog = await admitIpd(doctor)
    const closed = await call(deceased, { as: doctor, body: { expectedVersion: 0, cause: 'Synthetic cardiac failure' }, ...on(dog._id) })
    expect(closed.status).toBe(200)
    const result = await send(admin, dog._id, valid(1))
    expect(result.status).toBe(200)
    expect(result.json.deceased).toBeUndefined()
    expect(result.json.closureHistory[0]).toMatchObject({
      status: 'deceased',
      deceased: { cause: 'Synthetic cardiac failure' },
    })
    expect((await auditFor(dog._id)).map(event => event.operation)).toEqual(['case.admit', 'case.deceased', 'case.reopen'])
  })

  it('resumes the original ABC case type rather than turning it into another kind of case', async () => {
    const dog = await admitAbc(doctor)
    await call(release, { as: doctor, body: { expectedVersion: 0 }, ...on(dog._id) })
    const result = await send(admin, dog._id, valid(1))
    expect(result.status).toBe(200)
    expect(result.json).toMatchObject({ status: 'active', caseType: 'abc', tokenNumber: dog.tokenNumber })
  })

  it('reopens a legacy closed record even when the old closure details are incomplete', async () => {
    const dog = await admitIpd(doctor)
    await Dog.collection.updateOne({ _id: new Dog.base.Types.ObjectId(dog._id) }, { $set: { status: 'released' } })
    const result = await send(admin, dog._id, valid(0))
    expect(result.status).toBe(200)
    expect(result.json.closureHistory[0]).toMatchObject({ status: 'released' })
    expect(result.json.closureHistory[0]).not.toHaveProperty('releaseDate')
  })

  it('rejects active, archived and transferred historical ABC episodes', async () => {
    const active = await admitIpd(doctor)
    expect((await send(admin, active._id, valid(0))).json.code).toBe('INVALID_TRANSITION')

    const archived = await closeAsReleased()
    await call(archive, { as: admin, body: { expectedVersion: 1, reason: 'Duplicate record' }, ...on(archived._id) })
    expect((await send(admin, archived._id, valid(2))).json.code).toBe('CASE_LOCKED')

    const abc = await admitAbc(doctor)
    const moved = await call(transfer, {
      as: doctor,
      body: { expectedVersion: 0, severity: 'Low' },
      headers: { 'idempotency-key': 'reopen-transfer-test-001' },
      ...on(abc._id),
    })
    expect(moved.status).toBe(200)
    expect((await send(admin, abc._id, valid(moved.json.abcRecord.version))).json.code).toBe('INVALID_TRANSITION')
  })

  it('rejects a legacy source when only the successor still points back to it', async () => {
    const abc = await admitAbc(doctor)
    await call(release, { as: doctor, body: { expectedVersion: 0 }, ...on(abc._id) })
    const successor = await admitIpd(doctor)
    await Dog.collection.updateOne(
      { _id: new Dog.base.Types.ObjectId(successor._id) },
      { $set: { transferSourceId: abc._id } }, // legacy/inconsistent records can store the id as a string
    )

    const result = await send(admin, abc._id, valid(1))
    expect(result.status).toBe(409)
    expect(result.json).toMatchObject({ code: 'INVALID_TRANSITION', conflictingRecordId: successor._id })
    expect((await stored(abc._id)).status).toBe('released')
  })

  it('rejects reopening when another episode of the same case is already active', async () => {
    const closed = await closeAsReleased()
    const other = await admitIpd(doctor)
    await Dog.collection.updateMany(
      { _id: { $in: [new Dog.base.Types.ObjectId(closed._id), new Dog.base.Types.ObjectId(other._id)] } },
      { $set: { caseId: 'synthetic-shared-case' } },
    )
    const result = await send(admin, closed._id, valid(1))
    expect(result.status).toBe(409)
    expect(result.json).toMatchObject({ code: 'CONFLICTING_ACTIVE_CASE', conflictingRecordId: other._id })
    expect((await stored(closed._id)).status).toBe('released')
  })
})
