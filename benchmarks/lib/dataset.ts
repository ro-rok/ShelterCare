/**
 * Deterministic synthetic workload generator. These are benchmark scenarios, not claims
 * about the real shelter's size. A fixed seed makes every run byte-identical.
 *
 * Shape (per episode collection of size N):
 *   - ~88% closed episodes (released or deceased), ~12% active
 *   - ~45% ABC episodes; a portion of those are transferred source+successor pairs
 *   - embedded daily treatment entries scaled by episode age (capped)
 *   - audit events averaging ~4 per episode across operations
 *   - document registry rows for ~30% of episodes (1-4 each)
 *   - notification jobs scaled to a few months of simulated operation
 */
import { Types } from 'mongoose'
import { int, pick, stream } from './prng'

export const DATASET_SEED = 20261228

const CONDITIONS = ['CKD', 'Fracture', 'ABC', 'Skin infection', 'Parvo', 'Distemper', 'Wound', 'Dehydration', 'Fever', 'Injury'] as const
const LOCALITIES = ['Kothrud', 'Baner', 'Aundh', 'Wakad', 'Hinjewadi', 'Pashan', 'Bavdhan', 'Warje', 'Karvenagar', 'Deccan'] as const
const NAME_STEMS = ['Bruno', 'Mira', 'Sheru', 'Lucy', 'Rocky', 'Bella', 'Moti', 'Rani', 'Kalu', 'Golu', 'Tommy', 'Julie', 'Raja', 'Simba', 'Chotu', 'Laila'] as const
const SEVERITIES = ['Low', 'Moderate', 'High'] as const

const DAY = 86_400_000
/** Benchmark "today" is fixed so before/after runs generate identical data. */
export const BENCH_NOW = new Date('2026-12-15T04:30:00.000Z') // 10:00 Asia/Kolkata

export function dayAgo(days: number): Date {
  return new Date(Date.UTC(2026, 11, 15) - days * DAY)
}

export interface DatasetSpec {
  episodes: number
  label: string
}

export const SCALES: Record<string, DatasetSpec> = {
  small: { episodes: 500, label: 'small' },
  medium: { episodes: 5_000, label: 'medium' },
  large: { episodes: 25_000, label: 'large' },
}

function syntheticName(rand: () => number, index: number): string {
  return `${pick(rand, NAME_STEMS)}-${index % 997}`
}

export interface GeneratedRefs {
  activeCaseIds: string[]
  highSeverityActiveCaseIds: string[]
  bloodTestDueCaseIds: string[]
  sampleRecordIds: string[]
  closedRecordIds: string[]
  searchNeedle: string
}

/**
 * Builds bulk-write arrays. The caller inserts them with ordered:false batches.
 * Returns references the workloads need (ids are deterministic per index).
 */
export function buildDataset(spec: DatasetSpec) {
  const dogs: Record<string, unknown>[] = []
  const audits: Record<string, unknown>[] = []
  const documents: Record<string, unknown>[] = []
  const jobs: Record<string, unknown>[] = []
  const users: Record<string, unknown>[] = []
  // Three enabled administrator-doctors; notification recipients must be real users
  // because execution-time eligibility re-resolves them.
  const adminIds: string[] = []
  for (let u = 0; u < 3; u += 1) {
    const id = new Types.ObjectId()
    adminIds.push(String(id))
    users.push({
      _id: id,
      name: `Bench Admin ${u}`,
      email: `bench-admin-${u}@synthetic.invalid`,
      password: 'synthetic-benchmark-hash',
      designation: 'doctor',
      is_admin: true,
      notificationsEnabled: true,
    })
  }
  const refs: GeneratedRefs = {
    activeCaseIds: [],
    highSeverityActiveCaseIds: [],
    bloodTestDueCaseIds: [],
    sampleRecordIds: [],
    closedRecordIds: [],
    searchNeedle: '',
  }

  for (let index = 0; index < spec.episodes; index += 1) {
    const rand = stream(DATASET_SEED, index)
    const id = new Types.ObjectId()
    const caseId = `case-${index.toString(36)}`
    const isAbc = rand() < 0.45
    const transferred = isAbc && rand() < 0.3
    // Active caseload is 4% of episodes: history accumulates closed records while the
    // active shelter population grows far more slowly (large scale still stresses it).
    const closed = transferred || rand() < 0.96
    const deceased = closed && !transferred && rand() < 0.09
    const ageDays = int(rand, 5, 700)
    const admission = dayAgo(ageDays)
    const severity = pick(rand, SEVERITIES)
    const active = !closed
    const name = isAbc ? `ABC-${1000 + (index % 900)}` : syntheticName(rand, index)
    if (index === Math.floor(spec.episodes / 2)) refs.searchNeedle = name

    // Treatment entries: daily entries for young active cases, sparse historical ones.
    const treatmentCount = active ? Math.min(ageDays, int(rand, 2, 45)) : int(rand, 0, 12)
    const treatments = []
    for (let t = 0; t < treatmentCount; t += 1) {
      treatments.push({
        date: dayAgo(Math.max(0, ageDays - t - (active ? 1 : 2))),
        text: `synthetic observation ${t}`,
        enteredBy: { userId: 'bench-user', name: 'Bench Staff' },
        enteredAt: dayAgo(Math.max(0, ageDays - t - 1)),
        entryId: `${index}-${t}`,
        revision: 1,
      })
    }
    const bloodRequired = rand() < 0.2
    const dog: Record<string, unknown> = {
      _id: id,
      caseId,
      version: int(rand, 0, 8),
      name,
      tokenNumber: isAbc ? String(1000 + (index % 900)) : undefined,
      age: int(rand, 1, 14),
      gender: rand() < 0.5 ? 'male' : 'female',
      identificationMark: 'synthetic mark',
      photos: [],
      pickupLocality: pick(rand, LOCALITIES),
      admissionDate: admission,
      generalCondition: [pick(rand, CONDITIONS)],
      severity,
      status: active ? 'active' : deceased ? 'deceased' : 'released',
      caseType: isAbc ? 'abc' : 'ipd-opd',
      transferStatus: transferred ? 'moved-to-ipd' : 'none',
      treatments,
      bloodTest: {
        required: bloodRequired,
        reports: bloodRequired && rand() < 0.5
          ? [{ url: `doc:legacy${index}`, filename: 'report.pdf', uploadedAt: dayAgo(int(rand, 1, 30)) }]
          : [],
      },
      releaseDate: closed && !deceased ? dayAgo(Math.max(0, ageDays - int(rand, 1, 30))) : undefined,
      archivedAt: index % 97 === 0 ? new Date() : null,
      createdAt: admission,
      updatedAt: dayAgo(int(rand, 0, Math.min(ageDays, 20))),
    }
    dogs.push(dog)
    if (active) {
      refs.activeCaseIds.push(caseId)
      if (severity === 'High') refs.highSeverityActiveCaseIds.push(caseId)
      if (bloodRequired) refs.bloodTestDueCaseIds.push(caseId)
    } else {
      refs.closedRecordIds.push(String(id))
    }
    if (index % Math.max(1, Math.floor(spec.episodes / 25)) === 0) refs.sampleRecordIds.push(String(id))

    // Audit events: admission plus a realistic scattering of updates/treatments/transfers.
    const auditCount = 2 + (index % 5)
    for (let a = 0; a < auditCount; a += 1) {
      audits.push({
        recordType: 'case',
        recordId: String(id),
        caseId,
        operation: a === 0 ? 'case.admit' : pick(rand, ['case.update', 'treatment.record', 'case.correct-demographics', 'document.attach'] as const),
        actor: { userId: 'bench-user', name: 'Bench Staff', role: 'doctor' },
        at: new Date(admission.getTime() + a * DAY),
        requestId: `bench-${index}-${a}`,
        changes: { synthetic: true },
      })
    }

    // Documents: ~30% of episodes carry 1-4 registry rows.
    if (rand() < 0.3) {
      const count = int(rand, 1, 4)
      for (let d = 0; d < count; d += 1) {
        const documentId = `${index.toString(16).padStart(12, '0')}${d.toString(16)}`.padEnd(32, '0').slice(0, 32)
        documents.push({
          documentId,
          uploadKey: `bench:${index}:${d}`,
          requestHash: `hash-${index}-${d}`,
          caseId,
          recordId: String(id),
          field: pick(rand, ['photos', 'prescriptionImages', 'prescriptionPdfs', 'bloodTest.reports'] as const),
          kind: 'image',
          provider: 'cloudinary',
          providerPublicId: `sheltercare/documents/${documentId}`,
          resourceType: 'image',
          deliveryType: 'authenticated',
          sha256: `sha-${index}-${d}`,
          bytes: 100_000,
          mimeType: 'image/jpeg',
          extension: 'jpg',
          originalFilename: 'synthetic.jpg',
          uploadedBy: { userId: 'bench-user', name: 'Bench Staff', role: 'doctor' },
          uploadedAt: admission,
          attachedAt: admission,
          state: 'available',
          providerState: 'confirmed',
          episodeIds: [String(id)],
          version: 1,
        })
      }
    }
  }

  // Staff/security audit events so the administrative audit workload is non-empty.
  const staffAuditCount = Math.max(50, Math.floor(spec.episodes / 2))
  for (let a = 0; a < staffAuditCount; a += 1) {
    const rand = stream(DATASET_SEED + 55, a)
    audits.push({
      recordType: pick(rand, ['staff', 'security'] as const),
      recordId: `staff-${a % 7}`,
      operation: pick(rand, ['staff.create', 'staff.update', 'auth.login', 'auth.login-failed'] as const),
      actor: { userId: 'bench-user', name: 'Bench Staff', role: 'admin-doctor' },
      at: new Date(BENCH_NOW.getTime() - int(rand, 0, 90) * DAY),
      requestId: `bench-staff-${a}`,
      changes: { synthetic: true },
    })
  }

  // A handful of stale pending-upload rows so reconciliation has something to inspect.
  for (let p = 0; p < 8; p += 1) {
    const documentId = `ff${p.toString(16)}`.padEnd(32, '0').slice(0, 32)
    documents.push({
      documentId,
      uploadKey: `bench:pending:${p}`,
      requestHash: `hash-pending-${p}`,
      caseId: `case-${p}`,
      recordId: String(dogs[p]._id),
      field: 'photos',
      kind: 'image',
      provider: 'cloudinary',
      providerPublicId: `sheltercare/documents/${documentId}`,
      resourceType: 'image',
      deliveryType: 'authenticated',
      sha256: `sha-pending-${p}`,
      bytes: 100_000,
      mimeType: 'image/jpeg',
      extension: 'jpg',
      originalFilename: 'synthetic.jpg',
      uploadedBy: { userId: 'bench-user', name: 'Bench Staff', role: 'doctor' },
      uploadedAt: new Date(BENCH_NOW.getTime() - 2 * 60 * 60 * 1000),
      state: 'pending-upload',
      providerState: 'uncertain',
      episodeIds: [],
      version: 0,
    })
  }

  // Notification jobs: simulate a few months of operational accretion, scaled to the dataset.
  const jobCount = Math.min(spec.episodes * 2, 20_000)
  for (let j = 0; j < jobCount; j += 1) {
    const rand = stream(DATASET_SEED + 77, j)
    const dayOffset = int(rand, 0, 90)
    const when = new Date(BENCH_NOW.getTime() - dayOffset * DAY)
    jobs.push({
      jobKey: `operational:high-severity:case-${j % spec.episodes}:day${dayOffset}:bench-user-${j % 3}`,
      idempotencyKey: `operational:high-severity:case-${j % spec.episodes}:day${dayOffset}:bench-user-${j % 3}`,
      type: 'operational-alert',
      category: pick(rand, ['high-severity', 'blood-test'] as const),
      caseId: `case-${j % spec.episodes}`,
      recordId: String(dogs[j % spec.episodes]._id),
      scheduledFor: when,
      nextAttemptAt: when,
      recipients: [{ userId: adminIds[j % 3], name: `Bench Admin ${j % 3}`, destinationHash: 'bench-hash', sharedDestination: true }],
      payload: { message: 'synthetic benchmark operational reminder' },
      payloadHash: `ph-${j}`,
      status: pick(rand, ['simulated', 'simulated', 'simulated', 'failed', 'cancelled', 'pending'] as const),
      attempts: int(rand, 1, 3),
      maxAttempts: 5,
      provider: 'simulated',
      providerMessageId: `sim_bench${j}`,
      attemptHistory: [{ at: when, outcome: 'success', workerId: 'bench-worker' }],
      createdAt: when,
      updatedAt: when,
    })
  }

  return { dogs, audits, documents, jobs, users, refs }
}
