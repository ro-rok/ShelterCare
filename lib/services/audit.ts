import type { ClientSession } from 'mongoose'
import AuditEvent, { type AuditEventRecord } from '@/models/AuditEvent'
import type { Actor } from '../security/session'

export type AuditInput = Omit<AuditEventRecord, 'actor' | 'at' | 'requestId'>

export function actorRef(actor: Actor) {
  return { userId: actor.id, name: actor.name }
}

/** Written in the same transaction as the change it describes. */
export async function recordAudit(session: ClientSession, actor: Actor, requestId: string, events: AuditInput[]) {
  const role = actor.isAdmin ? 'admin-doctor' : actor.designation
  await AuditEvent.insertMany(
    events.map(event => ({ ...event, requestId, actor: { ...actorRef(actor), role } })),
    { session },
  )
}
