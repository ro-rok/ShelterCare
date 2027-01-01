import { describe, expect, it } from 'vitest'
import { sanitizeAuditValue } from '@/lib/services/auditHistory'

describe('audit response sanitizer', () => {
  it('redacts credential-like and personal keys even in malformed legacy shapes', () => {
    const sanitized = sanitizeAuditValue({
      nested: { Contact: '+919999999999', FeederName: 'person', TOKEN: 'secret' },
      ordinary: { before: 'a', after: 'b' },
    }) as Record<string, never>
    expect(JSON.stringify(sanitized)).not.toContain('9999999999')
    expect(JSON.stringify(sanitized)).not.toContain('secret')
    expect(sanitized).toMatchObject({
      nested: { Contact: { redacted: true }, FeederName: { redacted: true }, TOKEN: { redacted: true } },
      ordinary: { before: 'a', after: 'b' },
    })
  })

  it('bounds arrays and deep objects instead of reflecting unbounded legacy data', () => {
    const array = sanitizeAuditValue(Array.from({ length: 60 }, (_, i) => i)) as unknown[]
    expect(array).toHaveLength(51)
    expect(array.at(-1)).toBe('[10 more omitted]')

    let deep: Record<string, unknown> = { value: 'end' }
    for (let i = 0; i < 20; i++) deep = { next: deep }
    expect(JSON.stringify(sanitizeAuditValue(deep))).toContain('[truncated]')
  })
})
