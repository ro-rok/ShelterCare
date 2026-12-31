import { beforeAll, describe, expect, it } from 'vitest'
import { POST as login } from '@/app/api/auth/login/route'
import { POST as register } from '@/app/api/auth/register/route'
import { GET as listDogs } from '@/app/api/dogs/route'
import { POST as access } from '@/app/api/users/[id]/access/route'
import { POST as reset } from '@/app/api/users/paravets/reset/route'
import { GET as listStaff } from '@/app/api/users/paravets/route'
import LoginAttempt from '@/models/LoginAttempt'
import User from '@/models/User'
import { auditFor, call, team, type TestUser } from '../helpers'

let admin: TestUser, doctor: TestUser
beforeAll(async () => ({ admin, doctor } = await team()))

const account = (email: string) => ({ name: 'Synthetic New', email, password: 'synthetic-pass-1234', designation: 'paravet' })
const signIn = async (email: string, password: string) => {
  await LoginAttempt.deleteMany({})
  return (await call(login, { body: { email, password } })).status
}

describe('creating accounts', () => {
  it('is for administrators, and cannot create another administrator', async () => {
    expect((await call(register, { body: account('a@example.test') })).status).toBe(401)
    expect((await call(register, { as: doctor, body: account('a@example.test') })).status).toBe(403)
    expect((await call(register, { as: admin, body: { ...account('a@example.test'), is_admin: true } })).status).toBe(400)
    expect(await User.exists({ email: 'a@example.test' })).toBeNull()
  })

  it('stores only a hash, audits the creation and rejects duplicates', async () => {
    const created = await call(register, { as: admin, body: account('new@example.test') })
    expect(created.status).toBe(201)
    expect(created.json).not.toHaveProperty('password')
    const saved = await User.findById(created.json._id).select('+password').lean()
    expect(saved!.password).toMatch(/^\$2/)
    expect((await auditFor(created.json._id))[0]).toMatchObject({ operation: 'staff.create', actor: { userId: admin.id } })
    expect((await call(register, { as: admin, body: account('NEW@example.test') })).status).toBe(409)
    expect(await signIn('new@example.test', 'synthetic-pass-1234')).toBe(200)

    const listed = await call(listStaff, { as: admin })
    expect(JSON.stringify(listed.json)).not.toMatch(/password|\$2[aby]\$/)
  })
})

describe('resetting and revoking', () => {
  it('replaces the password, signs the account out and audits it without secrets', async () => {
    await call(register, { as: admin, body: account('reset@example.test') })
    const user = (await User.findOne({ email: 'reset@example.test' }))!
    const login1 = await call(login, { body: { email: 'reset@example.test', password: 'synthetic-pass-1234' } })
    const token = login1.res.cookies.get('sc_session')!.value

    const result = await call(reset, { as: admin, body: { userId: String(user._id), newPassword: 'another-synthetic-pass' } })
    expect(result.status).toBe(200)
    expect((await call(listDogs, { as: token })).status).toBe(401)
    expect(await signIn('reset@example.test', 'synthetic-pass-1234')).toBe(401)
    expect(await signIn('reset@example.test', 'another-synthetic-pass')).toBe(200)
    const events = await auditFor(String(user._id))
    expect(events.filter(event => event.recordType === 'staff').at(-1)!.operation).toBe('staff.reset-password')
    expect(JSON.stringify(events)).not.toContain('another-synthetic-pass')
    expect((await call(reset, { as: admin, body: { userId: '0'.repeat(24), newPassword: 'another-synthetic-pass' } })).status).toBe(404)
  })

  it('revokes and restores access with a reason', async () => {
    const setAccess = (as: TestUser, id: string, body: object) => call(access, { as, params: { id }, body })
    expect((await setAccess(admin, doctor.id, { disabled: true })).status).toBe(400)
    expect((await setAccess(admin, doctor.id, { disabled: true, reason: 'Left the shelter' })).status).toBe(200)
    expect((await call(listDogs, { as: doctor })).status).toBe(401)
    expect(await signIn(doctor.email, doctor.password)).toBe(401)
    expect((await setAccess(admin, doctor.id, { disabled: false, reason: 'Returned' })).status).toBe(200)
    expect(await signIn(doctor.email, doctor.password)).toBe(200)
    // The old session stays dead after restoration.
    expect((await call(listDogs, { as: doctor })).status).toBe(401)
    expect((await setAccess(admin, admin.id, { disabled: true, reason: 'Myself' })).status).toBe(409)
  })
})
