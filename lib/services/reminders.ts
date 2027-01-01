import { Types } from 'mongoose'
import Dog from '@/models/Dog'
import ScanState from '@/models/ScanState'
import { buildBloodTestReminder, buildSeverityReminder } from '@/utils/notifications'
import type { CaseData } from './caseState'

/** Archived records and episodes already transferred (their successor covers the animal) are skipped. */
const CURRENT: CaseData = { archivedAt: null, transferStatus: { $ne: 'moved-to-ipd' } }
// Missing status means a pre-migration open record: every write path treats it as active
// (see OPEN_CASE), so the scan, the badge and worker eligibility must agree.
const ACTIVE: CaseData = { ...CURRENT, status: { $in: ['active', null] } }

/** Only the fields due-ness evaluation and message construction read; treatments stay unfetched. */
const SCAN_PROJECTION = { name: 1, severity: 1, caseId: 1, bloodTest: 1, updatedAt: 1, createdAt: 1 } as const

export interface DueAlertCandidate {
  category: 'high-severity' | 'blood-test'
  message: string
  caseId: string
  recordId: string
  severity?: string
}

export function bloodTestDue(dog: CaseData, now = new Date()): { due: boolean; days: number } {
  if (!dog.bloodTest?.required) return { due: false, days: 0 }
  const reportDates = (dog.bloodTest.reports ?? [])
    .map((report: CaseData) => report.uploadedAt ? new Date(report.uploadedAt).getTime() : NaN)
    .filter((time: number) => Number.isFinite(time))
  const lastTime = dog.bloodTest.lastReportDate
    ? new Date(dog.bloodTest.lastReportDate).getTime()
    : reportDates.length ? Math.max(...reportDates) : null
  const days = lastTime ? Math.floor((now.getTime() - lastTime) / 86_400_000) : 999
  return { due: days >= 3, days }
}

function evaluate(row: CaseData, now: Date): DueAlertCandidate[] {
  const base = { caseId: row.caseId ?? String(row._id), recordId: String(row._id), severity: row.severity }
  const alerts: DueAlertCandidate[] = []
  if (row.severity === 'High') alerts.push({ ...base, category: 'high-severity', message: buildSeverityReminder(row) })
  const blood = bloodTestDue(row, now)
  if (blood.due) alerts.push({ ...base, category: 'blood-test', message: buildBloodTestReminder(row, blood.days) })
  return alerts
}

export interface ScanOutcome {
  alerts: DueAlertCandidate[]
  scannedRows: number
  /** True when the invocation examined every active row; false means a resumable cursor carries over. */
  passCompleted: boolean
}

const SCAN_STATE_KEY = 'operational-alerts'
const DEFAULT_BATCH_ROWS = 500
const DEFAULT_BUDGET_ROWS = 5_000

function scanFilter(afterId: Types.ObjectId | null): CaseData {
  return afterId ? { ...ACTIVE, _id: { $gt: afterId } } : { ...ACTIVE }
}

/**
 * Resumable keyset scan of active cases. Each invocation examines at most `budgetRows`
 * documents in bounded pages and persists its forward-only cursor. When the active
 * population fits the budget the pass completes in one invocation; otherwise later
 * rows are reached by subsequent invocations instead of starving forever behind an
 * arbitrary truncation. Job identities are deterministic per day, so overlapping or
 * repeated scans never duplicate a reminder.
 */
export async function scanOperationalAlerts(
  now = new Date(),
  { batchRows = DEFAULT_BATCH_ROWS, budgetRows = DEFAULT_BUDGET_ROWS, resumable = true, visit }:
    { batchRows?: number; budgetRows?: number; resumable?: boolean; visit?: (alerts: DueAlertCandidate[]) => Promise<void> } = {},
): Promise<ScanOutcome> {
  const batch = Math.max(1, Math.min(batchRows, 1000))
  const budget = Math.max(batch, Math.min(budgetRows, 50_000))
  const alerts: DueAlertCandidate[] = []
  let scanned = 0

  let cursor: Types.ObjectId | null = null
  if (resumable) {
    const state = await ScanState.findById(SCAN_STATE_KEY).lean()
    cursor = state?.cursor && Types.ObjectId.isValid(state.cursor) ? new Types.ObjectId(state.cursor) : null
  }
  let passCompleted = false

  // Forward-only keyset progress. Every row behind the persisted cursor has already been
  // scanned by an earlier invocation of this pass cycle, so reaching the keyspace end —
  // even across many invocations — means the whole active population has been covered.
  // New admissions sort after any existing cursor (ObjectIds are time-ordered) and are
  // reached naturally; a cursor left beyond a shrinking population self-heals because the
  // empty page it produces completes and resets the pass.
  while (scanned < budget) {
    const pageSize = Math.min(batch, budget - scanned)
    const rows = await Dog.find(scanFilter(cursor), SCAN_PROJECTION).sort({ _id: 1 }).limit(pageSize).lean<CaseData[]>()
    const pageAlerts = rows.flatMap(row => evaluate(row, now))
    // The visitor runs before the cursor can advance past this page. If it throws, the
    // scan aborts with the cursor still behind these rows, so a failed consumer never
    // strands them: the next invocation re-scans and retries the same idempotent work.
    if (visit && pageAlerts.length) await visit(pageAlerts)
    alerts.push(...pageAlerts)
    scanned += rows.length
    if (rows.length) cursor = rows[rows.length - 1]._id as Types.ObjectId
    if (rows.length < pageSize) {
      passCompleted = true
      break
    }
  }

  if (resumable) {
    const nextCursor = passCompleted ? null : cursor ? String(cursor) : null
    await ScanState.updateOne(
      { _id: SCAN_STATE_KEY },
      { $set: { cursor: nextCursor, updatedAt: new Date() }, $setOnInsert: { passStartedAt: new Date() } },
      { upsert: true },
    )
  }
  return { alerts, scannedRows: scanned, passCompleted }
}
/**
 * Complete due-alert enumeration in a single non-resumable pass, bounded by a work
 * budget far above any realistic active population for this deployment. `limit` is
 * accepted for backwards compatibility and only widens the budget.
 */
export async function dueAlertCandidates(now = new Date(), limit = 500): Promise<DueAlertCandidate[]> {
  const outcome = await scanOperationalAlerts(now, { budgetRows: Math.max(DEFAULT_BUDGET_ROWS, limit), resumable: false })
  return outcome.alerts
}

export async function dueAlerts(now = new Date()): Promise<string[]> {
  return (await dueAlertCandidates(now)).map(alert => alert.message)
}

export async function reminderCounts() {
  const outcome = await scanOperationalAlerts(new Date(), { budgetRows: 50_000, batchRows: 1000, resumable: false })
  const severe = new Set(outcome.alerts.filter(alert => alert.category === 'high-severity').map(alert => alert.recordId)).size
  const pendingBlood = new Set(outcome.alerts.filter(alert => alert.category === 'blood-test').map(alert => alert.recordId)).size
  return { severe, pendingBlood, ...(outcome.passCompleted ? {} : { truncated: true }) }
}
