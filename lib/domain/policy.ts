// Role-permission matrix. Client-safe: no server imports.

export type Designation = 'doctor' | 'paravet'

export type Permission =
  | 'case:read'
  | 'case:admit'
  | 'case:update' // further restricted per field, see domain/fields.ts
  | 'treatment:record'
  | 'media:upload'
  | 'document:read'
  | 'document:detach'
  | 'case:correct'
  | 'case:transfer'
  | 'case:close' // release / deceased
  | 'case:archive'
  | 'case:reopen'
  | 'audit:case'
  | 'audit:admin'
  | 'staff:manage'
  | 'notification:send'
  | 'notification:manage'

const PARAVET: readonly Permission[] = ['case:read', 'case:admit', 'case:update', 'treatment:record', 'media:upload', 'document:read']
const DOCTOR: readonly Permission[] = [...PARAVET, 'case:correct', 'case:transfer', 'case:close', 'audit:case', 'document:detach']
const ADMIN_DOCTOR: readonly Permission[] = [...DOCTOR, 'case:archive', 'case:reopen', 'audit:admin', 'staff:manage', 'notification:send', 'notification:manage']

export interface RoleSubject {
  designation: Designation
  isAdmin: boolean
}

export function permissionsFor(subject: RoleSubject): readonly Permission[] {
  if (subject.designation === 'doctor') return subject.isAdmin ? ADMIN_DOCTOR : DOCTOR
  if (subject.designation === 'paravet') return PARAVET
  return []
}

export function can(subject: RoleSubject, permission: Permission): boolean {
  return permissionsFor(subject).includes(permission)
}
