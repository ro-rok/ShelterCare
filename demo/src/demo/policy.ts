import type { DemoRole } from './types'

export type DemoAction = 'admit' | 'correct-demographics' | 'treatment' | 'transfer' | 'close' | 'reopen' | 'attach-document' | 'detach-document' | 'view-audit' | 'manage-notifications'

const matrix: Record<DemoRole, DemoAction[]> = {
  paravet: ['admit', 'correct-demographics', 'treatment', 'attach-document'],
  doctor: ['admit', 'correct-demographics', 'treatment', 'transfer', 'close', 'attach-document', 'detach-document', 'view-audit'],
  admin: ['admit', 'correct-demographics', 'treatment', 'transfer', 'close', 'reopen', 'attach-document', 'detach-document', 'view-audit', 'manage-notifications'],
}

export const canDemo = (role: DemoRole, action: DemoAction) => matrix[role].includes(action)
export const roleLabel = (role: DemoRole) => role === 'admin' ? 'Administrator doctor (simulated)' : `${role[0].toUpperCase()}${role.slice(1)} (simulated)`
