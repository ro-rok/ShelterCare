import { beforeAll, describe, expect, it } from 'vitest'
import { POST as archive } from '@/app/api/dogs/[id]/archive/route'
import { POST as correct } from '@/app/api/dogs/[id]/correct/route'
import { POST as deceased } from '@/app/api/dogs/[id]/deceased/route'
import { POST as release } from '@/app/api/dogs/[id]/release/route'
import { GET as read, PUT as update } from '@/app/api/dogs/[id]/route'
import { POST as transfer } from '@/app/api/dogs/[id]/transfer-to-ipd/route'
import { POST as treat } from '@/app/api/dogs/[id]/treatments/route'
import { GET as pending } from '@/app/api/dogs/pending-treatments/route'
import { GET as list, POST as admit } from '@/app/api/dogs/route'
import { GET as stats } from '@/app/api/dogs/stats/route'
import { addDays, today } from '@/lib/domain/calendar'
import { admissionKey, admitAbc, admitIpd, availablePhoto } from '../fixtures'
import { auditFor, call, stored, team, type TestUser } from '../helpers'

let admin: TestUser, doctor: TestUser, paravet: TestUser
beforeAll(async () => ({ admin, doctor, paravet } = await team()))

const on = (id: string) => ({ params: { id } })
const get = async (id: string) => (await call(read, { as: doctor, ...on(id) })).json
const key = () => ({ 'idempotency-key': `test-${Math.random().toString(36).slice(2).padEnd(16, '0')}` })

describe('admission', () => {
  it('sets identity, severity and attribution on the server', async () => {
    const dog = await admitIpd(paravet, { generalCondition: ['CKD'], severity: 'Low' })
    const saved = await stored(dog._id)
    expect(saved).toMatchObject({ status: 'active', transferStatus: 'none', version: 0, severity: 'High' })
    expect(saved.admittedBy).toEqual({ userId: paravet.id, role: 'paravet' })
    expect(saved.caseId).toMatch(/^[0-9a-f-]{36}$/)
    expect((await auditFor(dog._id))[0]).toMatchObject({ operation: 'case.admit', actor: { userId: paravet.id, role: 'paravet' } })
  })

  it('refuses restricted clinical content from a paravet', async () => {
    for (const extra of [{ remarks: 'Start drug' }, { prescription: 'x' }, { bloodTest: { required: true } }, { surgeryTime: `${today()}T10:00` }]) {
      const result = await call(admit, { as: paravet, headers: admissionKey(), body: { name: 'S', ...extra } })
      expect(result.status, JSON.stringify(extra)).toBe(403)
    }
  })

  it('requires a token and date for ABC, and refuses files hosted elsewhere', async () => {
    expect((await call(admit, { as: doctor, headers: admissionKey(), body: { caseType: 'abc' } })).status).toBe(400)
    for (const url of ['https://evil.example/x.jpg', 'https://images.unsplash.com/photo-example.jpg', 'javascript:alert(1)', 'http://res.cloudinary.com/x.jpg']) {
      expect((await call(admit, { as: doctor, headers: admissionKey(), body: { name: 'S', photos: [url] } })).status).toBe(400)
    }
  })
})

describe('field permissions and versions', () => {
  it('lets a paravet record logistics but not clinical decisions', async () => {
    const first = await availablePhoto(paravet)
    const dog = await admitIpd(doctor, { generalCondition: ['Fracture'], photos: [first] })
    const send = (body: object) => call(update, { as: paravet, method: 'PUT', body, ...on(dog._id) })
    for (const change of [{ severity: 'Low' }, { generalCondition: [] }, { remarks: 'x' }, { vaccination: { known: true } }, { tokenNumber: 'T-99' }, { microchipped: true }]) {
      expect((await send({ expectedVersion: 0, ...change })).status, JSON.stringify(change)).toBe(403)
    }
    expect((await send({ expectedVersion: 0, photos: [] })).status).toBe(403)

    const second = await availablePhoto(paravet)
    const logged = await send({ expectedVersion: 0, lastDripTime: `${today()}T00:00`, photos: [first, second] })
    expect(logged.status).toBe(200)
    expect(logged.json.version).toBe(1)
    expect(logged.json.severity).toBe(dog.severity)
  })

  it('lets a paravet correct ordinary demographics, with attribution and audit history', async () => {
    const dog = await admitIpd(doctor, { name: 'Original', age: 2, gender: 'male', identificationMark: 'White chest' })
    const result = await call(update, {
      as: paravet,
      method: 'PUT',
      body: { expectedVersion: 0, name: 'Corrected Name', age: 3, gender: 'female', identificationMark: 'Black ear tip' },
      ...on(dog._id),
    })
    expect(result.status).toBe(200)
    expect(result.json).toMatchObject({ name: 'Corrected Name', age: 3, gender: 'female', identificationMark: 'Black ear tip', version: 1 })
    expect((await auditFor(dog._id)).at(-1)).toMatchObject({
      operation: 'case.update',
      actor: { userId: paravet.id, role: 'paravet' },
      changes: {
        name: { before: 'Original', after: 'Corrected Name' },
        age: { before: 2, after: 3 },
        gender: { before: 'male', after: 'female' },
      },
    })
  })

  it('rejects a mixed paravet submission atomically when even one field is prohibited', async () => {
    const dog = await admitIpd(doctor, { name: 'Original' })
    const beforeAudits = await auditFor(dog._id)
    const result = await call(update, {
      as: paravet,
      method: 'PUT',
      body: { expectedVersion: 0, name: 'Allowed in isolation', remarks: 'clinical instruction' },
      ...on(dog._id),
    })
    expect(result.status).toBe(403)
    expect(await stored(dog._id)).toMatchObject({ name: 'Original', version: 0 })
    expect((await stored(dog._id)).remarks).toBeUndefined()
    expect(await auditFor(dog._id)).toHaveLength(beforeAudits.length)
  })

  it('refuses a stale edit instead of overwriting the newer one', async () => {
    const dog = await admitIpd(doctor)
    const send = (body: object) => call(update, { as: doctor, method: 'PUT', body, ...on(dog._id) })
    expect((await send({ expectedVersion: 0, remarks: 'first' })).status).toBe(200)
    const stale = await send({ expectedVersion: 0, remarks: 'second' })
    expect(stale.status).toBe(409)
    expect(stale.json).toMatchObject({ code: 'VERSION_CONFLICT', currentVersion: 1 })
    expect((await get(dog._id)).remarks).toBe('first')
  })

  it('does not create history for a save that changes nothing', async () => {
    const dog = await admitIpd(doctor)
    const result = await call(update, { as: doctor, method: 'PUT', body: { expectedVersion: 0, remarks: '' }, ...on(dog._id) })
    expect(result.json.version).toBe(0)
    expect(await auditFor(dog._id)).toHaveLength(1)
  })

  it('keeps contact details out of the audit trail', async () => {
    const dog = await admitIpd(doctor)
    await call(update, { as: doctor, method: 'PUT', body: { expectedVersion: 0, reporter: { name: 'New', contact: '+919999999999' } }, ...on(dog._id) })
    const event = (await auditFor(dog._id))[1]
    expect(event.changes).toEqual({ reporter: { changed: true, redacted: true } })
    expect(JSON.stringify(event)).not.toContain('9999999999')
  })

  it('returns 400 for a bad identifier and 404 for an unknown one', async () => {
    expect((await call(read, { as: doctor, ...on('nope') })).status).toBe(400)
    expect((await call(read, { as: doctor, ...on('0'.repeat(24)) })).status).toBe(404)
  })
})

describe('lifecycle', () => {
  it('releases once, then locks the record against every ordinary change', async () => {
    const dog = await admitAbc(doctor)
    const released = await call(release, { as: doctor, body: { expectedVersion: 0, dropBackBy: 'Synthetic Driver', vaccinationDate: today() }, ...on(dog._id) })
    expect(released.json).toMatchObject({ status: 'released', releaseDate: `${today()}T00:00:00.000Z`, dropBackBy: 'Synthetic Driver' })

    const version = released.json.version
    const attempts = [
      call(update, { as: admin, method: 'PUT', body: { expectedVersion: version, remarks: 'x' }, ...on(dog._id) }),
      call(treat, { as: doctor, body: { expectedVersion: version, text: 'x' }, ...on(dog._id) }),
      call(release, { as: doctor, body: { expectedVersion: version }, ...on(dog._id) }),
      call(deceased, { as: doctor, body: { expectedVersion: version, cause: 'x' }, ...on(dog._id) }),
      call(transfer, { as: doctor, body: { expectedVersion: version, severity: 'Low' }, headers: key(), ...on(dog._id) }),
    ]
    for (const result of await Promise.all(attempts)) {
      expect(result.status).toBe(409)
      expect(result.json).toMatchObject({ code: 'CASE_LOCKED', state: 'released' })
    }
  })

  it('requires a cause and a plausible date to mark a death', async () => {
    const dog = await admitIpd(doctor)
    const send = (body: object) => call(deceased, { as: doctor, body, ...on(dog._id) })
    expect((await send({ expectedVersion: 0, cause: ' ' })).status).toBe(400)
    expect((await send({ expectedVersion: 0, cause: 'x', date: addDays(today(), -30) })).status).toBe(400)
    expect((await send({ expectedVersion: 0, cause: 'x', date: addDays(today(), 1) })).status).toBe(400)
    const done = await send({ expectedVersion: 0, cause: 'Synthetic cause' })
    expect(done.json).toMatchObject({ status: 'deceased', deceased: { cause: 'Synthetic cause' } })
    expect((await call(release, { as: doctor, body: { expectedVersion: 1 }, ...on(dog._id) })).status).toBe(409)
  })

  it('allows a reasoned correction of a closed record without reopening it', async () => {
    const dog = await admitIpd(doctor)
    await call(release, { as: doctor, body: { expectedVersion: 0 }, ...on(dog._id) })
    const send = (body: object) => call(correct, { as: doctor, body, ...on(dog._id) })
    const releaseDate = addDays(today(), -1)

    expect((await send({ expectedVersion: 1, changes: { releaseDate } })).status).toBe(400)
    expect((await send({ expectedVersion: 1, reason: 'Wrong day entered', changes: { status: 'active' } })).status).toBe(400)
    expect((await send({ expectedVersion: 1, reason: 'Wrong day entered', changes: { releaseDate: addDays(today(), -9) } })).status).toBe(400)
    expect((await send({ expectedVersion: 1, reason: 'Wrong day entered', changes: { deceased: { date: today(), cause: 'x' } } })).status).toBe(400)

    const fixed = await send({ expectedVersion: 1, reason: 'Wrong day entered', changes: { releaseDate } })
    expect(fixed.json).toMatchObject({ status: 'released', releaseDate: `${releaseDate}T00:00:00.000Z` })
    const event = (await auditFor(dog._id)).at(-1)!
    expect(event).toMatchObject({ operation: 'case.correct', reason: 'Wrong day entered', actor: { userId: doctor.id } })
    expect(event.changes).toHaveProperty('releaseDate.before')
  })

  it('refuses to transfer anything but an open ABC episode', async () => {
    const ipd = await admitIpd(doctor)
    const result = await call(transfer, { as: doctor, body: { expectedVersion: 0, severity: 'Low' }, headers: key(), ...on(ipd._id) })
    expect(result).toMatchObject({ status: 409, json: { code: 'INVALID_TRANSITION' } })
  })
})

describe('archival', () => {
  it('hides and freezes a record without deleting it', async () => {
    const dog = await admitIpd(doctor, { name: 'Synthetic Archive Me', generalCondition: ['CKD'] })
    const before = (await call(stats, { as: doctor })).json
    const send = (as: TestUser, body: object) => call(archive, { as, body, ...on(dog._id) })

    expect((await send(doctor, { expectedVersion: 0, reason: 'Duplicate entry' })).status).toBe(403)
    expect((await send(admin, { expectedVersion: 0 })).status).toBe(400)
    expect((await send(admin, { expectedVersion: 0, reason: 'Duplicate entry' })).status).toBe(200)

    const listed = await call(list, { as: doctor, query: '?q=Synthetic+Archive+Me' })
    expect(listed.json.total).toBe(0)
    expect((await call(stats, { as: doctor })).json.ipdOpdActive).toBe(before.ipdOpdActive - 1)
    expect((await call(pending, { as: doctor })).json.dogs.map((d: { _id: string }) => String(d._id))).not.toContain(dog._id)
    expect(await get(dog._id)).toMatchObject({ archiveReason: 'Duplicate entry', archivedBy: { userId: admin.id } })
    expect((await call(update, { as: admin, method: 'PUT', body: { expectedVersion: 1, remarks: 'x' }, ...on(dog._id) })).status).toBe(409)
    expect((await call(correct, { as: admin, body: { expectedVersion: 1, reason: 'Try anyway', changes: { remarks: 'x' } }, ...on(dog._id) })).status).toBe(409)
  })
})

describe('independent review regression: legacy records without a status field', () => {
  it('counts and lists pre-migration open records in operational views', async () => {
    // Records created before the status field existed are open cases in every write path;
    // operational views must agree instead of silently dropping them.
    const baseline = (await call(stats, { as: doctor })).json
    const pendingBefore = (await call(pending, { as: doctor })).json.count
    await (await import('mongoose')).default.connection.collection('dogs')!.insertOne({
      caseId: 'legacy-pending-case',
      name: 'Legacy No Status',
      caseType: 'ipd-opd',
      severity: 'Low',
      admissionDate: new Date('2026-01-01T00:00:00.000Z'),
      treatments: [],
      photos: [],
      prescriptionImages: [],
      prescriptionPdfs: [],
      version: 0,
      createdAt: new Date('2026-01-01T02:00:00.000Z'),
      updatedAt: new Date('2026-01-01T02:00:00.000Z'),
    })
    expect((await call(stats, { as: doctor })).json.ipdOpdActive).toBe(baseline.ipdOpdActive + 1)
    const after = await call(pending, { as: doctor })
    expect(after.json.count).toBe(pendingBefore + 1)
    expect(after.json.dogs.some((entry: { name?: string }) => entry.name === 'Legacy No Status')).toBe(true)
  })
})

describe('listing', () => {
  it('treats search text literally and hides internal fields', async () => {
    const dog = await admitIpd(doctor, { name: 'Regex (a+)+ dog' })
    const found = await call(list, { as: paravet, query: `?q=${encodeURIComponent('(a+)+')}` })
    expect(found.json.items.map((d: { _id: string }) => d._id)).toEqual([dog._id])
    expect(found.json.items[0]).not.toHaveProperty('__v')
    expect(found.json.items[0]).not.toHaveProperty('transferKey')
    expect((await call(list, { as: paravet, query: '?severity=&q=' })).status).toBe(200)
    expect((await call(list, { as: paravet, query: '?limit=1000' })).status).toBe(400)
  })

  it('includes the whole of the last day in a date range', async () => {
    await admitIpd(doctor, { name: 'Range dog', admissionDate: today() })
    const found = await call(list, { as: doctor, query: `?q=Range+dog&admissionFrom=${today()}&admissionTo=${today()}` })
    expect(found.json.total).toBe(1)
  })
})
