import { createHash } from 'node:crypto'

/**
 * Canonical form of a validated admission request. Object key order is insignificant;
 * dates compare as UTC instants; nulls, empty optional values and unticked nested
 * checkboxes are insignificant because they mean "not supplied" at admission.
 */
export function canonicalAdmissionValue(value: unknown, nested = false): unknown {
  if (value === undefined || value === null || value === '') return undefined
  if (value instanceof Date) return value.toISOString()
  if (Array.isArray(value)) {
    if (!value.length) return undefined
    return value.map(item => canonicalAdmissionValue(item, true) ?? null)
  }
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .map(([key, item]) => [key, canonicalAdmissionValue(item, true)] as const)
      .filter(([, item]) => item !== undefined)
      .sort(([a], [b]) => a.localeCompare(b))
    return entries.length ? Object.fromEntries(entries) : undefined
  }
  // Unticked nested checkboxes are the intake form's empty state, not meaningful content.
  return nested && value === false ? undefined : value
}

export function admissionRequestHash(input: unknown): string {
  return createHash('sha256').update(JSON.stringify(canonicalAdmissionValue(input))).digest('hex')
}
