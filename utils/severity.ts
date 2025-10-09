export type Severity = 'Low' | 'Moderate' | 'High'

export function computeSeverity(conditions: string[]): Severity {
  const normalized = conditions.map(c => c.toLowerCase())
  if (normalized.includes('ckd')) return 'High'
  if (normalized.includes('liver failure')) return 'Moderate'
  if (normalized.includes('distemper') || normalized.includes('parvo')) return 'High'
  if (normalized.includes('pneumonia') || normalized.includes('heart problem')) return 'Moderate'
  if (normalized.includes('mammary tumor') || normalized.includes('aural fracture') || normalized.includes('fracture')) return 'Moderate'
  if (normalized.includes('tvt') || normalized.includes('abc')) return 'Low'
  return 'Low'
}


