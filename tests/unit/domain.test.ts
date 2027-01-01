import { describe, expect, it } from 'vitest'
import { createPayload, dateInput, updatePayload } from '@/lib/client/useCaseForm'
import { sameValue } from '@/lib/domain/compare'
import { can, permissionsFor } from '@/lib/domain/policy'
import { mapAbcToIpd } from '@/lib/domain/transferMapping'
import { getSessionSecret } from '@/lib/env'
import { sniffType } from '@/lib/uploads/files'

describe('permissions', () => {
  const paravet = { designation: 'paravet', isAdmin: false } as const
  const doctor = { designation: 'doctor', isAdmin: false } as const
  const admin = { designation: 'doctor', isAdmin: true } as const

  it('keeps clinical, lifecycle and staff powers away from paravets', () => {
    for (const permission of ['case:correct', 'case:transfer', 'case:close', 'case:archive', 'case:reopen', 'audit:case', 'audit:admin', 'staff:manage', 'notification:send'] as const) {
      expect(can(paravet, permission), permission).toBe(false)
    }
    expect(can(paravet, 'case:admit')).toBe(true)
  })

  it('gives an administrator everything a doctor has, and no role to a paravet flagged admin', () => {
    for (const permission of permissionsFor(doctor)) expect(can(admin, permission)).toBe(true)
    expect(can(doctor, 'staff:manage')).toBe(false)
    expect(can({ designation: 'paravet', isAdmin: true }, 'staff:manage')).toBe(false)
  })
})

describe('change detection', () => {
  it('ignores empty defaults a form adds', () => {
    expect(sameValue(undefined, { name: '', contact: '' })).toBe(true)
    expect(sameValue({ known: false }, { known: false, rabies: false, nineInOne: false })).toBe(true)
    expect(sameValue({ required: false, reports: [] }, { required: false, tests: [], reports: [] })).toBe(true)
    expect(sameValue(false, undefined)).toBe(false)
  })

  it('sends only what the user changed, with the version it was based on', () => {
    const base = { _id: '1', version: 3, status: 'active', treatments: [{ text: 'a' }], name: 'Bo', lastDripTime: '2026-01-01T04:30:00.000Z' }
    expect(updatePayload(base, { ...base })).toEqual({ expectedVersion: 3 })
    expect(updatePayload(base, { ...base, name: 'Boo', status: 'released', lastDripTime: undefined }))
      .toEqual({ expectedVersion: 3, name: 'Boo', lastDripTime: null })
    expect(createPayload({ name: 'Bo', status: 'active', releaseDate: undefined, treatments: [] })).toEqual({ name: 'Bo' })
    expect(dateInput('2026-03-09T18:30:00.000Z')).toBe('2026-03-10')
  })
})

describe('transfer mapping', () => {
  const source = {
    _id: 'abc1', tokenNumber: 'T-7', caseType: 'abc', feederName: 'F', feederContact: 'C', pickupLocality: 'L',
    kennelCluster: 'KL-2', prescription: 'P', surgeryTime: new Date('2026-01-02T03:00:00Z'), status: 'active',
    treatments: [{ date: new Date('2026-01-01T00:00:00Z'), text: 'day one', enteredBy: { userId: 'u', name: 'N' } }],
  }
  const result = mapAbcToIpd(source, 'High', { userId: 'd', name: 'Doc' }, new Date('2026-01-07T20:00:00Z'))

  it('carries clinical history and its provenance to the successor', () => {
    expect(result).toMatchObject({ name: 'T-7', caseType: 'ipd-opd', severity: 'High', prescription: 'P', transferredFromKennel: 'KL-2' })
    expect(result.treatments[0]).toMatchObject({ text: 'day one', enteredBy: { name: 'N' }, origin: { recordId: 'abc1', caseType: 'abc' } })
    expect(result.reporter).toEqual({ name: 'F', contact: 'C', address: 'L' })
    expect(source.treatments[0]).not.toHaveProperty('origin')
  })

  it('dates admission on the Indian calendar day of the transfer', () => {
    expect(result.admissionDate.toISOString()).toBe('2026-01-08T00:00:00.000Z')
  })
})

describe('configuration', () => {
  it('refuses missing, short and placeholder session secrets', () => {
    const previous = process.env.JWT_SECRET
    try {
      for (const value of [undefined, '', 'devsecret', 'a'.repeat(64), 'change-this-to-a-long-random-string-please']) {
        if (value === undefined) delete process.env.JWT_SECRET
        else process.env.JWT_SECRET = value
        expect(() => getSessionSecret(), String(value)).toThrow(/not configured|configured/i)
      }
    } finally {
      process.env.JWT_SECRET = previous
    }
  })
})

describe('upload type detection', () => {
  const pad = (bytes: string) => Buffer.concat([Buffer.from(bytes, 'latin1'), Buffer.alloc(16)])
  it('decides from content', () => {
    expect(sniffType(pad('\x89PNG\r\n\x1a\n'))).toBe('image/png')
    expect(sniffType(pad('%PDF-1.7'))).toBe('application/pdf')
    expect(sniffType(pad('<svg onload=alert(1)>'))).toBeNull()
    expect(sniffType(pad('<!doctype html>'))).toBeNull()
  })
})
