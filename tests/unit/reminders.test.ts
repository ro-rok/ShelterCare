import { describe, expect, it } from 'vitest'
import { bloodTestDue } from '@/lib/services/reminders'

const now = new Date('2026-01-10T12:00:00Z')

describe('blood-test reminder eligibility', () => {
  it('uses the explicit report date or the newest server-stamped uploaded report', () => {
    expect(bloodTestDue({ bloodTest: { required: false } }, now)).toEqual({ due: false, days: 0 })
    expect(bloodTestDue({ bloodTest: { required: true, reports: [] } }, now).due).toBe(true)
    expect(bloodTestDue({ bloodTest: { required: true, lastReportDate: new Date('2026-01-07T12:00:00Z'), reports: [] } }, now)).toEqual({ due: true, days: 3 })
    expect(bloodTestDue({ bloodTest: { required: true, lastReportDate: new Date('2026-01-08T12:00:00Z'), reports: [] } }, now)).toEqual({ due: false, days: 2 })
    expect(bloodTestDue({ bloodTest: { required: true, reports: [{ uploadedAt: new Date('2026-01-07T12:00:00Z') }] } }, now)).toEqual({ due: true, days: 3 })
    expect(bloodTestDue({ bloodTest: { required: true, reports: [{ uploadedAt: new Date('2026-01-08T12:00:00Z') }] } }, now)).toEqual({ due: false, days: 2 })
  })
})
