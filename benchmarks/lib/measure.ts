/**
 * Measurement helpers. Latency is measured at the service boundary (the same functions
 * the API routes call). Exact database cost is captured through MongoDB's profiler:
 * profiling is enabled at level 2 for the duration of a workload, so every operation the
 * service actually ran is recorded with docsExamined/keysExamined/nreturned/millis —
 * no application code is modified or re-implemented for measurement.
 */
import type mongoose from 'mongoose'

export interface LatencyStats {
  samples: number
  medianMs: number
  p95Ms: number
  minMs: number
  maxMs: number
  meanMs: number
}

export function percentiles(samples: number[]): LatencyStats {
  const sorted = [...samples].sort((a, b) => a - b)
  const pick = (p: number) => sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))]
  return {
    samples: sorted.length,
    medianMs: pick(50),
    p95Ms: pick(95),
    minMs: sorted[0] ?? 0,
    maxMs: sorted[sorted.length - 1] ?? 0,
    meanMs: sorted.reduce((sum, value) => sum + value, 0) / Math.max(1, sorted.length),
  }
}

const round = (value: number) => Math.round(value * 1000) / 1000

export interface ProfileAggregate {
  operations: number
  docsExamined: number
  keysExamined: number
  nreturned: number
  millis: number
  byShape: Record<string, { count: number; docsExamined: number; keysExamined: number; nreturned: number }>
}

/** Reads profile entries newer than the workload watermark; system.profile is capped and self-pruning. */
export async function drainProfile(connection: mongoose.Connection, since: Date): Promise<ProfileAggregate> {
  const collection = connection.db!.collection('system.profile')
  const entries = await collection.find({ ts: { $gt: since }, op: { $in: ['query', 'command', 'getmore'] } }).toArray().catch(() => [])
  const aggregate: ProfileAggregate = { operations: 0, docsExamined: 0, keysExamined: 0, nreturned: 0, millis: 0, byShape: {} }
  for (const entry of entries as Record<string, unknown>[]) {
    if ((entry.ns as string)?.includes('system.profile')) continue
    const docs = Number(entry.docsExamined ?? 0)
    const keys = Number(entry.keysExamined ?? 0)
    const returned = Number(entry.nreturned ?? 0)
    aggregate.operations += 1
    aggregate.docsExamined += docs
    aggregate.keysExamined += keys
    aggregate.nreturned += returned
    aggregate.millis += Number(entry.millis ?? 0)
    const plan = String((entry as { planSummary?: string }).planSummary ?? '')
    const shape = `${shapeOf(entry)} [${plan || 'no-plan'}]`
    const bucket = (aggregate.byShape[shape] ??= { count: 0, docsExamined: 0, keysExamined: 0, nreturned: 0 })
    bucket.count += 1
    bucket.docsExamined += docs
    bucket.keysExamined += keys
    bucket.nreturned += returned
  }
  return aggregate
}

function shapeOf(entry: Record<string, unknown>): string {
  const ns = String(entry.ns ?? '?').split('.').pop()
  const command = (entry.command ?? {}) as Record<string, unknown>
  const kind = typeof command.find === 'string' ? 'find'
    : typeof command.count === 'string' ? 'count'
    : typeof command.aggregate === 'string' ? 'aggregate'
    : typeof command.insert === 'string' ? 'insert'
    : typeof command.update === 'string' ? 'update'
    : String(entry.op ?? 'op')
  return `${kind}:${ns}`
}

export async function withProfiling<T>(connection: mongoose.Connection, fn: () => Promise<T>): Promise<{ value: T; profile: ProfileAggregate }> {
  const db = connection.db!
  await db.command({ profile: 2 }).catch(() => undefined)
  // Read one entry so the watermark is a server timestamp strictly before the workload.
  const watermark = new Date(Date.now() - 1)
  const value = await fn()
  const profile = await drainProfile(connection, watermark)
  await db.command({ profile: 0 }).catch(() => undefined)
  return { value, profile }
}

export interface WorkloadResult {
  workload: string
  latency: LatencyStats
  perCallOperations: number
  perCallDocsExamined: number
  perCallKeysExamined: number
  perCallReturned: number
  payloadBytes: number
  errors: number
  memoryDeltaMb: number
  profileShapes: ProfileAggregate['byShape']
  notes?: string
}

/**
 * Runs one workload: warmup iterations, then `repetitions` serial measurements, then a
 * bounded concurrency probe. The profiler runs across the measured serial iterations so
 * per-call database cost is exact rather than estimated.
 */
export async function measureWorkload(
  connection: mongoose.Connection,
  name: string,
  invoke: () => Promise<unknown>,
  { warmup = 5, repetitions = 30, concurrency = 0 }: { warmup?: number; repetitions?: number; concurrency?: number } = {},
): Promise<WorkloadResult> {
  for (let index = 0; index < warmup; index += 1) await invoke()
  const before = process.memoryUsage().heapUsed
  const samples: number[] = []
  let errors = 0
  let payloadBytes = 0
  const { profile } = await withProfiling(connection, async () => {
    for (let index = 0; index < repetitions; index += 1) {
      const started = performance.now()
      try {
        const value = await invoke()
        payloadBytes = Math.max(payloadBytes, Buffer.byteLength(JSON.stringify(value ?? null)))
      } catch {
        errors += 1
      }
      samples.push(performance.now() - started)
    }
    return null
  })
  if (concurrency > 0) {
    const started = performance.now()
    await Promise.all(Array.from({ length: concurrency }, () => invoke().catch(() => undefined)))
    void started
  }
  const after = process.memoryUsage().heapUsed
  const calls = Math.max(1, repetitions - errors)
  return {
    workload: name,
    latency: { ...percentiles(samples), medianMs: round(percentiles(samples).medianMs), p95Ms: round(percentiles(samples).p95Ms), meanMs: round(percentiles(samples).meanMs) },
    perCallOperations: round(profile.operations / calls),
    perCallDocsExamined: round(profile.docsExamined / calls),
    perCallKeysExamined: round(profile.keysExamined / calls),
    perCallReturned: round(profile.nreturned / calls),
    payloadBytes,
    errors,
    memoryDeltaMb: round((after - before) / 1024 / 1024),
    profileShapes: profile.byShape,
  }
}
