/**
 * Benchmark entry point. Run with:
 *   BENCH_SCALES=small,medium BENCH_LABEL=stage3-baseline npx vitest run --project benchmark
 *
 * Results are written to benchmarks/results/<label>-<scale>.json plus a console summary.
 * The harness never asserts on latency; it is a measurement instrument, not a regression test.
 */
import os from 'node:os'
import mongoose from 'mongoose'
import { mkdirSync, writeFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, it } from 'vitest'
import { buildDataset, SCALES, DATASET_SEED } from './lib/dataset'
import { buildWorkloads, measureWorkerDrain } from './lib/workloads'
import { measureWorkload, percentiles } from './lib/measure'
import { connectDB } from '@/lib/db'
import { ensureIndexes } from '@/lib/services/transaction'

const label = process.env.BENCH_LABEL ?? 'unlabeled'
const scaleNames = (process.env.BENCH_SCALES ?? 'small').split(',').map(value => value.trim()).filter(Boolean)
const insertBatch = 1_000

async function insertBatches(collection: string, rows: Record<string, unknown>[]) {
  const target = mongoose.connection.db!.collection(collection)
  for (let offset = 0; offset < rows.length; offset += insertBatch) {
    await target.insertMany(rows.slice(offset, offset + insertBatch), { ordered: false })
  }
}

describe('benchmark harness', () => {
  for (const scaleName of scaleNames) {
    const spec = SCALES[scaleName]
    if (!spec) throw new Error(`unknown scale ${scaleName}`)

    describe(`scale ${scaleName} (${spec.episodes} episodes)`, () => {
      let refs: Awaited<ReturnType<typeof buildDataset>>['refs']
      let generationMs = 0
      let counts: Record<string, number> = {}
      let indexSizes: Record<string, number> = {}

      beforeAll(async () => {
        await connectDB()
        const started = performance.now()
        const dataset = buildDataset(spec)
        refs = dataset.refs
        await insertBatches('dogs', dataset.dogs)
        await insertBatches('auditevents', dataset.audits)
        await insertBatches('documents', dataset.documents)
        await insertBatches('notificationjobs', dataset.jobs)
        await insertBatches('users', dataset.users)
        await ensureIndexes()
        counts = {
          dogs: await mongoose.connection.db!.collection('dogs').countDocuments(),
          auditevents: await mongoose.connection.db!.collection('auditevents').countDocuments(),
          documents: await mongoose.connection.db!.collection('documents').countDocuments(),
          notificationjobs: await mongoose.connection.db!.collection('notificationjobs').countDocuments(),
        }
        const collStats = await mongoose.connection.db!.command({ collStats: 'dogs' })
        indexSizes = (collStats.indexSizes ?? {}) as Record<string, number>
        generationMs = performance.now() - started
      }, 600_000)

      it('measures all workloads', async () => {
        const results = []
        const defaultReps = scaleName === 'large' ? 12 : 30
        for (const workload of buildWorkloads(refs, mongoose.connection)) {
          const result = await measureWorkload(mongoose.connection, workload.name, workload.run, {
            warmup: workload.warmup ?? 5,
            repetitions: workload.repetitions ?? defaultReps,
          })
          if (workload.notes) result.notes = workload.notes
          results.push(result)
          console.log(
            `[${scaleName}] ${workload.name}: median ${result.latency.medianMs}ms p95 ${result.latency.p95Ms}ms ` +
            `docsExamined/call ${result.perCallDocsExamined} keys/call ${result.perCallKeysExamined} ops/call ${result.perCallOperations}`,
          )
        }

        const drain = await measureWorkerDrain(3, 50)
        const workerResult = {
          workload: 'notification-worker-drain-50',
          latency: percentiles(drain.samplesMs),
          processedPerTrial: drain.processed,
          notes: 'wall-clock time to drain a batch of 50 due jobs through the simulated provider',
        }
        console.log(`[${scaleName}] notification-worker-drain-50: median ${percentiles(drain.samplesMs).medianMs}ms processed/trial ${drain.processed.join(',')}`)

        // Measured index usage since server start: evidence for keeping or pruning
        // indexes rather than static-analysis guesses. Counts are cumulative for the
        // mongod process, so they are meaningful within this run only.
        const indexUsage: Record<string, number> = {}
        for (const row of await mongoose.connection.db!.collection('dogs').aggregate([{ $indexStats: {} }]).toArray()) {
          indexUsage[row.name] = row.accesses?.ops ?? 0
        }

        const report = {
          label,
          scale: scaleName,
          episodes: spec.episodes,
          seed: DATASET_SEED,
          generatedMs: Math.round(generationMs),
          counts,
          dogIndexSizes: indexSizes,
          dogIndexUsage: indexUsage,
          environment: environmentInfo(),
          measuredAt: new Date().toISOString(),
          workloads: results,
          workerDrain: workerResult,
        }
        mkdirSync('benchmarks/results', { recursive: true })
        writeFileSync(`benchmarks/results/${label}-${scaleName}.json`, JSON.stringify(report, null, 2))
      }, 600_000)

      afterAll(async () => {
        // Scales must not interfere, but ensureIndexes is process-cached: dropping the
        // database would silently discard the indexes it built. Delete rows instead so
        // every scale is measured with the complete index set, as in production.
        for (const collection of await mongoose.connection.db!.collections()) {
          if (!collection.collectionName.startsWith('system.')) await collection.deleteMany({})
        }
      })
    })
  }
})

function environmentInfo() {
  return {
    node: process.version,
    platform: process.platform,
    arch: process.arch,
    cpus: os.cpus().length,
    cpuModel: os.cpus()[0]?.model ?? 'unknown',
    memoryGb: Math.round(os.totalmem() / 1024 / 1024 / 1024),
    mongodb: 'memory-server wiredTiger single-node replica set (see package.json config.mongodbMemoryServer.version)',
    note: 'local synthetic measurements; NOT Vercel/Atlas production measurements',
  }
}
