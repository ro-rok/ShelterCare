import { beforeAll, describe, expect, it } from 'vitest'
import { POST as release } from '@/app/api/dogs/[id]/release/route'
import { POST as reopen } from '@/app/api/dogs/[id]/reopen/route'
import { admitIpd } from '../fixtures'
import { auditFor, call, makeUser, stored, type TestUser } from '../helpers'

let admin: TestUser, doctor: TestUser
beforeAll(async () => ([admin, doctor] = await Promise.all([makeUser('admin'), makeUser('doctor')])))

const on = (id: string) => ({ params: { id } })
const body = (expectedVersion: number) => ({ expectedVersion, reason: 'Closed by mistake', confirmation: 'REOPEN' })

describe('concurrent reopening', () => {
  it('accepts at most one simultaneous reopen and writes one history entry', async () => {
    const dog = await admitIpd(doctor)
    await call(release, { as: doctor, body: { expectedVersion: 0 }, ...on(dog._id) })
    const results = await Promise.all(Array.from({ length: 6 }, () => call(reopen, { as: admin, body: body(1), ...on(dog._id) })))

    expect(results.filter(result => result.status === 200)).toHaveLength(1)
    expect(results.filter(result => result.status === 409)).toHaveLength(5)
    expect(await stored(dog._id)).toMatchObject({ status: 'active', version: 2 })
    expect((await stored(dog._id)).closureHistory).toHaveLength(1)
    expect((await auditFor(dog._id)).filter(event => event.operation === 'case.reopen')).toHaveLength(1)
  })
})
