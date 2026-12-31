import { describe, expect, it } from 'vitest'
import { createCaseSchema, listQuerySchema, transferSchema, updateCaseSchema } from '@/lib/api/validation'
import { createStaffSchema } from '@/lib/api/staffValidation'
import { admissionRequestHash, canonicalAdmissionValue } from '@/lib/services/idempotency'
import { addDays, today } from '@/lib/domain/calendar'

const serverControlled = {
  status: 'released',
  treatments: [],
  version: 9,
  caseId: 'x',
  transferLink: {},
  transferStatus: 'none',
  transferSourceId: 'x',
  admittedBy: { userId: 'x' },
  releaseDate: today(),
  deceased: {},
  archivedAt: today(),
  createdAt: today(),
  updatedAt: today(),
  enteredBy: {},
  _id: 'x',
}

describe('request schemas', () => {
  it.each(Object.entries(serverControlled))('refuses a client-supplied %s', (field, value) => {
    expect(updateCaseSchema.safeParse({ expectedVersion: 0, [field]: value }).success).toBe(false)
    expect(createCaseSchema.safeParse({ [field]: value }).success).toBe(false)
  })

  it('requires the version an edit was based on', () => {
    expect(updateCaseSchema.safeParse({ name: 'x' }).success).toBe(false)
    expect(transferSchema.safeParse({ severity: 'Low' }).success).toBe(false)
  })

  it('refuses invalid enum values, oversized text and bad dates', () => {
    const bad = [
      { severity: 'Extreme' },
      { gender: 'unknown' },
      { remarks: 'x'.repeat(4001) },
      { age: -1 },
      { generalCondition: Array(31).fill('CKD') },
      { lastDripTime: addDays(today(), 3) + 'T10:00' },
      { vaccinationDate: '2026-02-30' },
      { vaccinationDate: addDays(today(), 2) },
      { health: { brain: 'x' } },
    ]
    for (const change of bad) expect(updateCaseSchema.safeParse({ expectedVersion: 0, ...change }).success, JSON.stringify(change)).toBe(false)
  })

  it('allows a surgery to be scheduled ahead and a field to be cleared', () => {
    const parsed = updateCaseSchema.parse({ expectedVersion: 1, surgeryTime: `${addDays(today(), 3)}T09:00`, lastDripTime: '' })
    expect(parsed.surgeryTime).toBeInstanceOf(Date)
    expect(parsed.lastDripTime).toBeNull()
  })

  it('never accepts an administrator flag', () => {
    const account = { name: 'A', email: 'a@example.test', password: 'long-enough-password', designation: 'doctor' }
    expect(createStaffSchema.safeParse(account).success).toBe(true)
    expect(createStaffSchema.safeParse({ ...account, is_admin: true }).success).toBe(false)
    expect(createStaffSchema.safeParse({ ...account, designation: 'admin' }).success).toBe(false)
    expect(createStaffSchema.safeParse({ ...account, password: 'short' }).success).toBe(false)
  })

  it('limits list queries to known filters and sort fields', () => {
    expect(listQuerySchema.safeParse({ sort: 'severity:desc,admissionDate:asc' }).success).toBe(true)
    expect(listQuerySchema.safeParse({ sort: 'feederContact:asc' }).success).toBe(false)
    expect(listQuerySchema.safeParse({ limit: '500' }).success).toBe(false)
    expect(listQuerySchema.safeParse({ $where: '1' }).success).toBe(false)
  })
})

describe('admission request canonicalisation', () => {
  it('ignores object order and admission-time nulls but preserves meaningful order and values', () => {
    const date = new Date('2026-01-10T00:00:00.000Z')
    const a = { name: 'A', age: null, admissionDate: date, reporter: { name: 'R', contact: undefined }, photos: [] }
    const b = { photos: [], reporter: { name: 'R' }, admissionDate: date, name: 'A' }
    expect(canonicalAdmissionValue(a)).toEqual(canonicalAdmissionValue(b))
    expect(admissionRequestHash(a)).toBe(admissionRequestHash(b))
    expect(admissionRequestHash({ ...b, name: 'B' })).not.toBe(admissionRequestHash(a))
    expect(admissionRequestHash({ list: [1, 2] })).not.toBe(admissionRequestHash({ list: [2, 1] }))
  })
})
