import mongoose from 'mongoose'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { PUT as update } from '@/app/api/dogs/[id]/route'
import { POST as release } from '@/app/api/dogs/[id]/release/route'
import { POST as treat } from '@/app/api/dogs/[id]/treatments/route'
import { POST as access } from '@/app/api/users/[id]/access/route'
import AuditEvent from '@/models/AuditEvent'
import User from '@/models/User'
import { admitIpd } from '../fixtures'
import { auditFor, call, makeUser, stored, type TestUser } from '../helpers'

let doctor: TestUser, paravet: TestUser
beforeAll(async () => ([doctor, paravet] = await Promise.all([makeUser('doctor'), makeUser('paravet')])))

const on = (id: string) => ({ params: { id } })

describe('conflicting writes', () => {
  it('accepts exactly one of several edits based on the same version', async () => {
    const dog = await admitIpd(doctor)
    const results = await Promise.all(
      Array.from({ length: 6 }, (_, i) => call(update, { as: doctor, method: 'PUT', body: { expectedVersion: 0, remarks: `edit ${i}` }, ...on(dog._id) })),
    )
    expect(results.filter(r => r.status === 200)).toHaveLength(1)
    expect(results.filter(r => r.status === 409)).toHaveLength(5)
    expect((await stored(dog._id)).version).toBe(1)
    expect(await auditFor(dog._id)).toHaveLength(2)
  })

  it('does not lose a treatment entry to a simultaneous one', async () => {
    const dog = await admitIpd(doctor)
    const results = await Promise.all([doctor, paravet].map(as => call(treat, { as, body: { expectedVersion: 0, text: `by ${as.id}` }, ...on(dog._id) })))
    expect(results.map(r => r.status).sort()).toEqual([200, 409])
    const winner = results.find(r => r.status === 200)!
    expect((await stored(dog._id)).treatments).toHaveLength(1)
    expect((await stored(dog._id)).treatments[0].text).toBe(winner.json.treatment.text)
  })

  it('cannot both release a case and record on the open version', async () => {
    const dog = await admitIpd(doctor)
    const results = await Promise.all([
      call(release, { as: doctor, body: { expectedVersion: 0 }, ...on(dog._id) }),
      call(treat, { as: paravet, body: { expectedVersion: 0, text: 'x' }, ...on(dog._id) }),
    ])
    expect(results.map(r => r.status).sort()).toEqual([200, 409])
  })

  it('rolls a record change back when its audit event cannot be written', async () => {
    const dog = await admitIpd(doctor)
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(AuditEvent, 'insertMany').mockRejectedValueOnce(new Error('injected'))
    expect((await call(update, { as: doctor, method: 'PUT', body: { expectedVersion: 0, remarks: 'x' }, ...on(dog._id) })).status).toBe(500)
    expect(await stored(dog._id)).toMatchObject({ version: 0 })
    expect((await stored(dog._id)).remarks).toBeUndefined()
    vi.restoreAllMocks()
  })

  it('cannot leave the shelter without an administrator when two revoke each other', async () => {
    for (let round = 0; round < 4; round++) {
      await User.updateMany({}, { is_admin: false })
      const [a, b] = await Promise.all([makeUser('admin'), makeUser('admin')])
      const revoke = (as: TestUser, id: string) => call(access, { as, params: { id }, body: { disabled: true, reason: 'Synthetic race' } })
      const results = await Promise.all([revoke(a, b.id), revoke(b, a.id)])
      expect(results.filter(r => r.status === 200).length).toBe(1)
      expect(await User.countDocuments({ is_admin: true, disabledAt: null })).toBe(1)
    }
    expect(mongoose.connection.readyState).toBe(1)
  })
})
