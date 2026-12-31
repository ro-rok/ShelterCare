import { randomBytes } from 'node:crypto'
import { beforeAll, describe, expect, it } from 'vitest'
import { GET as adminAudit } from '@/app/api/audit/admin/route'
import { POST as login } from '@/app/api/auth/login/route'
import { POST as logout } from '@/app/api/auth/logout/route'
import { POST as register } from '@/app/api/auth/register/route'
import { GET as caseAudit } from '@/app/api/dogs/[id]/audit/route'
import { PUT as update } from '@/app/api/dogs/[id]/route'
import { POST as transfer } from '@/app/api/dogs/[id]/transfer-to-ipd/route'
import { POST as access } from '@/app/api/users/[id]/access/route'
import { POST as reset } from '@/app/api/users/paravets/reset/route'
import { admitAbc, admitIpd } from '../fixtures'
import { call, team, type TestUser } from '../helpers'

let admin: TestUser, doctor: TestUser, paravet: TestUser
beforeAll(async () => ({ admin, doctor, paravet } = await team()))

describe('case audit history', () => {
  it('is available to doctors and administrators but not paravets or anonymous users', async () => {
    const dog = await admitIpd(doctor)
    expect((await call(caseAudit, { as: doctor, params: { id: dog._id } })).status).toBe(200)
    expect((await call(caseAudit, { as: admin, params: { id: dog._id } })).status).toBe(200)
    expect((await call(caseAudit, { as: paravet, params: { id: dog._id } })).status).toBe(403)
    expect((await call(caseAudit, { params: { id: dog._id } })).status).toBe(401)
  })

  it('returns bounded pages in stable order with privacy-preserving changes', async () => {
    const dog = await admitIpd(doctor)
    expect((await call(update, {
      as: doctor,
      method: 'PUT',
      params: { id: dog._id },
      body: {
        expectedVersion: 0,
        reporter: { name: 'Synthetic Reporter', contact: '9999999999', address: 'Synthetic address' },
        remarks: 'first update',
      },
    })).status).toBe(200)
    expect((await call(update, {
      as: doctor,
      method: 'PUT',
      params: { id: dog._id },
      body: { expectedVersion: 1, remarks: 'second update' },
    })).status).toBe(200)

    const first = await call(caseAudit, { as: doctor, params: { id: dog._id }, query: '?limit=2&page=1' })
    const second = await call(caseAudit, { as: doctor, params: { id: dog._id }, query: '?limit=2&page=2' })
    expect(first.status).toBe(200)
    expect(first.json).toMatchObject({ total: 4, pages: 2, page: 1, limit: 2 })
    expect(first.json.items).toHaveLength(2)
    expect(second.json.items).toHaveLength(2)
    expect(new Set([...first.json.items, ...second.json.items].map((event: { id: string }) => event.id)).size).toBe(4)

    const operations = first.json.items.map((event: { operation: string }) => event.operation)
    expect(operations).toContain('case.update')
    const text = JSON.stringify(first.json)
    expect(text).not.toContain('9999999999')
    expect(text).not.toContain('Synthetic address')
    expect(text).not.toContain('requestId')
    expect(first.json.items[0]).not.toHaveProperty('password')
    expect(first.json.items[0]).not.toHaveProperty('sessionId')

    const operationFiltered = await call(caseAudit, { as: doctor, params: { id: dog._id }, query: '?operation=case.update' })
    expect(operationFiltered.status).toBe(200)
    expect(operationFiltered.json.items.every((event: { operation: string }) => event.operation === 'case.update')).toBe(true)

    for (const query of ['?page=0', '?limit=101', '?operation=DROP TABLE', '?from=bad-date', '?from=2027-01-02&to=2027-01-01']) {
      expect((await call(caseAudit, { as: doctor, params: { id: dog._id }, query })).status).toBe(400)
    }
  })

  it('preserves episode linkage across the two-record transfer design', async () => {
    const source = await admitAbc(doctor)
    const moved = await call(transfer, {
      as: doctor,
      params: { id: source._id },
      headers: { 'idempotency-key': `audit-transfer-${randomBytes(8).toString('hex')}` },
      body: { expectedVersion: 0, severity: 'Moderate' },
    })
    expect(moved.status).toBe(200)
    const successorId = moved.json.ipdRecord._id

    for (const id of [source._id, successorId]) {
      const history = await call(caseAudit, { as: doctor, params: { id } })
      expect(history.status).toBe(200)
      const operations = new Set(history.json.items.map((event: { operation: string }) => event.operation))
      expect(operations.has('case.transfer-out')).toBe(true)
      expect(operations.has('case.transfer-in')).toBe(true)
    }
  })
})

describe('administrative audit history', () => {
  it('shows staff and security events only to administrators, with validated filters', async () => {
    const suffix = randomBytes(4).toString('hex')
    const email = `audit-${suffix}@example.test`
    const password = 'synthetic-audit-pass-1234'
    const created = await call(register, { as: admin, body: { name: 'Synthetic Audit Staff', email, password, designation: 'paravet' } })
    expect(created.status).toBe(201)
    expect((await call(reset, { as: admin, body: { userId: created.json._id, newPassword: 'replacement-synthetic-pass' } })).status).toBe(200)
    expect((await call(access, { as: admin, params: { id: created.json._id }, body: { disabled: true, reason: 'Synthetic audit test' } })).status).toBe(200)

    const session = await call(login, { body: { email: doctor.email, password: doctor.password } })
    expect(session.status).toBe(200)
    expect((await call(logout, { as: session.res.cookies.get('sc_session')!.value })).status).toBe(200)

    expect((await call(adminAudit, { as: doctor })).status).toBe(403)
    expect((await call(adminAudit, { as: paravet })).status).toBe(403)
    expect((await call(adminAudit)).status).toBe(401)

    const result = await call(adminAudit, { as: admin, query: `?recordId=${created.json._id}` })
    expect(result.status).toBe(200)
    const operations = new Set(result.json.items.map((event: { operation: string }) => event.operation))
    expect(operations.has('staff.create')).toBe(true)
    expect(operations.has('staff.reset-password')).toBe(true)
    expect(operations.has('staff.revoke')).toBe(true)
    const serialized = JSON.stringify(result.json)
    expect(serialized).not.toContain(password)
    expect(serialized).not.toContain('replacement-synthetic-pass')
    expect(serialized).not.toMatch(/\$2[aby]\$/)
    expect(serialized).not.toContain(email)

    const security = await call(adminAudit, { as: admin, query: '?recordType=security&operation=security.login&limit=5' })
    expect(security.status).toBe(200)
    expect(security.json.items.length).toBeGreaterThan(0)
    expect(security.json.items.every((event: { recordType: string; operation: string }) => event.recordType === 'security' && event.operation === 'security.login')).toBe(true)

    const staffOnly = await call(adminAudit, { as: admin, query: '?recordType=staff' })
    expect(staffOnly.status).toBe(200)
    expect(staffOnly.json.items.every((event: { recordType: string }) => event.recordType === 'staff')).toBe(true)
    expect(staffOnly.json.items.some((event: { recordType: string }) => event.recordType === 'case')).toBe(false)

    for (const query of ['?recordType=case', '?limit=101', '?actorId=not-an-object-id', '?from=2027-01-02&to=2027-01-01']) {
      expect((await call(adminAudit, { as: admin, query })).status).toBe(400)
    }
  })
})
