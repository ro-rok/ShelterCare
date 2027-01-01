// Client-safe. Decides whether an edit actually changes a field.

/** Reduces a value so that "absent", "", [] and unticked sub-boxes compare equal. */
export function comparable(value: unknown, nested = false): unknown {
  if (value === undefined || value === null || value === '') return undefined
  if (value instanceof Date) return value.toISOString()
  if (Array.isArray(value)) return value.length ? value.map(item => comparable(item, true)) : undefined
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .map(([key, item]) => [key, comparable(item, true)] as const)
      .filter(([, item]) => item !== undefined)
      .sort(([a], [b]) => a.localeCompare(b))
    return entries.length ? Object.fromEntries(entries) : undefined
  }
  return nested && value === false ? undefined : value
}

export const sameValue = (a: unknown, b: unknown) => JSON.stringify(comparable(a)) === JSON.stringify(comparable(b))
