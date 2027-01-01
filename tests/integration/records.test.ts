import { beforeAll, describe, expect, it } from 'vitest'
import { POST as transfer } from '@/app/api/dogs/[id]/transfer-to-ipd/route'
import { POST as correct } from '@/app/api/dogs/[id]/treatments/correct/route'
import { POST as treat } from '@/app/api/dogs/[id]/treatments/route'
import AuditEvent from '@/models/AuditEvent'
import Dog from '@/models/Dog'
import { addDays, dayToDate, today } from '@/lib/domain/calendar'
import { admitAbc, admitIpd } from '../fixtures'
import { auditFor, call, stored, team, type TestUser } from '../helpers'

let doctor: TestUser, paravet: TestUser
beforeAll(async () => ({ doctor, paravet } = await team()))

const on = (id: string) => ({ params: { id } })
const record = (as: TestUser, id: string, body: object) => call(treat, { as, body, ...on(id) })
const yesterday = () => addDays(today(), -1)

const withPastEntry = async () => {
  const dog = await admitIpd(doctor)
  await Dog.collection.updateOne(
    { _id: new Dog.base.Types.ObjectId(dog._id) },
    { $set: { treatments: [{ date: dayToDate(yesterday()), text: 'legacy entry', enteredBy: { userId: paravet.id, name: paravet.name }, enteredAt: new Date() }] } },
  )
  return dog
}

describe('daily treatment entries', () => {
  it('attributes entries to the signed-in user, never to the request', async () => {
    const dog = await admitIpd(doctor)
    expect((await record(paravet, dog._id, { expectedVersion: 0, text: 'x', enteredBy: { name: 'Someone Else' } })).status).toBe(400)
    const saved = await record(paravet, dog._id, { expectedVersion: 0, text: 'Observed eating' })
    expect(saved.json.treatment).toMatchObject({ enteredBy: { userId: paravet.id, name: paravet.name }, revision: 1 })
    expect(saved.json.record.version).toBe(1)
  })

  it('keeps the earlier text and author when the same day is changed', async () => {
    const dog = await admitIpd(doctor)
    await record(doctor, dog._id, { expectedVersion: 0, text: 'first' })
    const second = await record(paravet, dog._id, { expectedVersion: 1, text: 'second' })
    expect(second.json.record.treatments).toHaveLength(1)
    expect(second.json.treatment).toMatchObject({ text: 'second', revision: 2, enteredBy: { userId: paravet.id } })
    const event = (await auditFor(dog._id)).at(-1)!
    expect(event.changes).toMatchObject({ treatment: { before: { text: 'first', enteredBy: { userId: doctor.id } }, after: { text: 'second' } } })
  })

  it('refuses a stale save and ignores an identical repeat', async () => {
    const dog = await admitIpd(doctor)
    await record(doctor, dog._id, { expectedVersion: 0, text: 'first' })
    expect((await record(paravet, dog._id, { expectedVersion: 0, text: 'clobber' })).status).toBe(409)
    expect((await record(doctor, dog._id, { expectedVersion: 1, text: 'first' })).json.record.version).toBe(1)
  })

  it('locks past days and refuses future or malformed ones', async () => {
    const dog = await admitIpd(doctor)
    expect((await record(doctor, dog._id, { expectedVersion: 0, text: 'x', date: yesterday() })).json.code).toBe('PAST_LOCKED')
    expect((await record(doctor, dog._id, { expectedVersion: 0, text: 'x', date: addDays(today(), 1) })).status).toBe(400)
    expect((await record(doctor, dog._id, { expectedVersion: 0, text: 'x', date: '2026-02-30' })).status).toBe(400)
    expect((await record(doctor, dog._id, { expectedVersion: 0, text: '   ' })).status).toBe(400)
  })
})

describe('corrections', () => {
  const send = (as: TestUser, id: string, body: object) => call(correct, { as, body, ...on(id) })

  it('lets a doctor correct history with a reason, keeping the original author', async () => {
    const dog = await withPastEntry()
    const body = { expectedVersion: 0, date: yesterday(), text: 'corrected', reason: 'Wrong dose written' }
    expect((await send(paravet, dog._id, body)).status).toBe(403)
    expect((await send(doctor, dog._id, { ...body, reason: undefined })).status).toBe(400)

    const result = await send(doctor, dog._id, body)
    expect(result.json.treatment).toMatchObject({ text: 'corrected', enteredBy: { userId: paravet.id }, correctedBy: { userId: doctor.id }, revision: 2 })
    expect((await auditFor(dog._id)).at(-1)).toMatchObject({ operation: 'treatment.correct', reason: 'Wrong dose written', changes: { treatment: { before: { text: 'legacy entry' } } } })
  })

  it('records a missed day as a marked late entry, inside the episode only', async () => {
    const dog = await admitIpd(doctor)
    const base = { expectedVersion: 0, text: 'from paper notes', reason: 'Entered late' }
    expect((await send(doctor, dog._id, { ...base, date: addDays(today(), -20) })).status).toBe(400)
    const result = await send(doctor, dog._id, { ...base, date: yesterday() })
    expect(result.json.treatment).toMatchObject({ lateEntry: true, enteredBy: { userId: doctor.id } })
  })

  it('keeps inherited history unchanged on the successor except by correction', async () => {
    const source = await admitAbc(doctor)
    await record(paravet, source._id, { expectedVersion: 0, text: 'abc observation' })
    const moved = await call(transfer, { as: doctor, body: { expectedVersion: 1, severity: 'Low' }, headers: { 'idempotency-key': 'records-test-key-0001' }, ...on(source._id) })
    const successor = moved.json.ipdRecord

    expect(successor.treatments[0]).toMatchObject({ text: 'abc observation', enteredBy: { userId: paravet.id }, origin: { recordId: source._id, caseType: 'abc' } })
    // Today's entry on the successor is added beside the inherited one.
    const added = await record(doctor, successor._id, { expectedVersion: 0, text: 'ipd observation' })
    expect(added.json.record.treatments.map((t: { text: string }) => t.text)).toEqual(['abc observation', 'ipd observation'])
    // The source episode stays as it was.
    expect((await record(doctor, source._id, { expectedVersion: moved.json.abcRecord.version, text: 'x' })).status).toBe(409)
    expect((await stored(source._id)).treatments.map((t: { text: string }) => t.text)).toEqual(['abc observation'])
  })
})

describe('audit trail', () => {
  it('cannot be edited or deleted through the application', async () => {
    const dog = await admitIpd(doctor)
    await expect(AuditEvent.deleteMany({ recordId: dog._id })).rejects.toThrow('append-only')
    await expect(AuditEvent.updateMany({ recordId: dog._id }, { operation: 'x' })).rejects.toThrow('append-only')
    const event = (await AuditEvent.findOne({ recordId: dog._id }))!
    event.operation = 'x'
    await expect(event.save()).rejects.toThrow('append-only')
  })
})

// The earlier app saved entries without validating them: typing in a day's box and
// erasing it again stored empty text. Such records must stay fully usable.
describe('records holding blank or incomplete entries from the earlier app', () => {
  const legacy = async () => {
    const dog = await admitAbc(doctor)
    await Dog.collection.updateOne(
      { _id: new Dog.base.Types.ObjectId(dog._id) },
      {
        $set: {
          treatments: [
            { date: dayToDate(addDays(today(), -3)), text: '', enteredBy: { userId: 'pending', name: 'Pending' }, enteredAt: new Date() },
            { date: dayToDate(addDays(today(), -2)), text: '' },
            { date: dayToDate(yesterday()), text: 'kept', enteredBy: { userId: doctor.id, name: doctor.name }, enteredAt: new Date() },
          ],
          bloodTest: { required: true, reports: [{ url: 'https://res.cloudinary.com/synthetic/report.pdf' }] },
        },
      },
    )
    return dog
  }

  it('records and corrects treatments without touching the blank entries', async () => {
    const dog = await legacy()
    const saved = await record(paravet, dog._id, { expectedVersion: 0, text: 'today' })
    expect(saved.status).toBe(200)
    const fixed = await call(correct, {
      as: doctor,
      body: { expectedVersion: 1, date: addDays(today(), -3), text: 'filled in', reason: 'Synthetic correction' },
      ...on(dog._id),
    })
    expect(fixed.status).toBe(200)
    expect((await stored(dog._id)).treatments.map((t: { text: string }) => t.text)).toEqual(['filled in', '', 'kept', 'today'])
    // Nothing is invented for entries that lacked a time or an author.
    expect((await stored(dog._id)).treatments[1].enteredBy?.userId).toBeUndefined()
    expect((await stored(dog._id)).treatments[1].enteredAt).toBeUndefined()
  })

  it('transfers the case and carries every entry and report over', async () => {
    const dog = await legacy()
    const result = await call(transfer, {
      as: doctor,
      headers: { 'idempotency-key': 'synthetic-legacy-transfer-01' },
      body: { expectedVersion: 0, severity: 'Low' },
      ...on(dog._id),
    })
    expect(result.status).toBe(200)
    expect(result.json.ipdRecord.treatments.map((t: { text: string }) => t.text)).toEqual(['', '', 'kept'])
    expect(result.json.ipdRecord.bloodTest.reports).toHaveLength(1)
  })
})

describe('records holding undated entries from the earlier app', () => {
  it('still records today and appears in operational reports without inventing a date', async () => {
    const dog = await admitIpd(doctor)
    await Dog.collection.updateOne(
      { _id: new Dog.base.Types.ObjectId(dog._id) },
      { $set: { treatments: [{ text: 'legacy undated entry' }] } },
    )

    const saved = await record(paravet, dog._id, { expectedVersion: 0, text: 'today is still recordable' })
    expect(saved.status).toBe(200)
    expect((await stored(dog._id)).treatments).toHaveLength(2)
    expect((await stored(dog._id)).treatments[0]).not.toHaveProperty('date')

    const pending = await call((await import('@/app/api/dogs/pending-treatments/route')).GET, { as: doctor })
    expect(pending.status).toBe(200)
  })
})
