import type { Audit, Case, Doc, Job, Staff } from '../../../../components/rounds/model/types'

/** `sample` says which invented picture stands in for the file; `data` keeps a very small upload inline. */
export type DemoDoc = Doc & { sample: 'portrait' | 'gps' | 'prescription' | 'report'; data?: string }
export type DemoJob = Job
export interface State {
  schema: 2
  /** The shelter day the records were written for. Older data is replaced, so "today" stays meaningful. */
  seededOn: string
  seq: number
  cases: Case[]
  docs: DemoDoc[]
  staff: Staff[]
  jobs: DemoJob[]
  audit: Audit[]
  idem: Record<string, { body: string; id: string }>
}
/** What the next write should do. Only the guided demo sets this. */
export type WriteFault = 'none' | 'stale' | 'no-response'
