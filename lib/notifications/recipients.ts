import { createHmac, timingSafeEqual } from 'node:crypto'
import User from '@/models/User'
import { getNotificationSecrets } from '../env'

export interface ResolvedRecipient {
  userId: string
  name: string
  destinationHash: string
  sharedDestination: boolean
}

/** New fingerprints use the preferred (dedicated, when configured) key. */
function destinationHash(userId: string, destination: string) {
  const [secret] = getNotificationSecrets()
  return createHmac('sha256', secret).update(`${userId}:${destination}`).digest('hex')
}

/**
 * Verification accepts a fingerprint made with any configured key. Jobs already queued
 * before NOTIFY_FINGERPRINT_SECRET was adopted therefore remain deliverable, while new
 * jobs are fingerprinted with the dedicated key only.
 */
export function destinationHashMatches(userId: string, destination: string, expected: string): boolean {
  return getNotificationSecrets().some(secret => {
    const candidate = createHmac('sha256', secret).update(`${userId}:${destination}`).digest()
    const reference = Buffer.from(expected, 'hex')
    return candidate.length === reference.length && timingSafeEqual(candidate, reference)
  })
}

/**
 * Operational recipients are enabled administrator-doctors. An individual staff destination
 * is preferred; the owner-configured shelter on-call NOTIFY_TO is a deliberate shared fallback.
 * Client requests never supply either value.
 */
export async function resolveNotificationRecipients(limit = 20): Promise<ResolvedRecipient[]> {
  const shared = process.env.NOTIFY_TO
  const users = await User.find({
    designation: 'doctor',
    is_admin: true,
    disabledAt: null,
    notificationsEnabled: { $ne: false },
    ...(shared ? {} : { notificationDestination: { $exists: true, $nin: [null, ''] } }),
  }).select('name notificationDestination notificationsEnabled disabledAt').sort({ _id: 1 }).limit(Math.max(1, Math.min(limit, 100))).lean()
  return users.flatMap(user => {
    const destination = user.notificationDestination || shared
    if (!destination) return []
    return [{
      userId: String(user._id),
      name: user.name,
      destinationHash: destinationHash(String(user._id), destination),
      sharedDestination: !user.notificationDestination,
    }]
  })
}

/** Re-resolved at execution time so revocation and preference changes stop delivery. */
export async function recipientDestinationHash(userId: string): Promise<string | null> {
  const user = await User.findOne({
    _id: userId,
    designation: 'doctor',
    is_admin: true,
    disabledAt: null,
    notificationsEnabled: { $ne: false },
  }).select('_id notificationDestination').lean()
  const destination = user && (user.notificationDestination || process.env.NOTIFY_TO)
  return user && destination ? destinationHash(userId, destination) : null
}

/**
 * Execution-time fingerprint check: the recipient must still be eligible AND the stored
 * fingerprint must match the currently resolved destination under any configured key.
 * A rotated session secret therefore cannot strand jobs once a dedicated key exists,
 * and adopting the dedicated key does not invalidate jobs already queued.
 */
export async function recipientDestinationMatches(userId: string, storedHash: string): Promise<boolean> {
  const user = await User.findOne({
    _id: userId,
    designation: 'doctor',
    is_admin: true,
    disabledAt: null,
    notificationsEnabled: { $ne: false },
  }).select('_id notificationDestination').lean()
  const destination = user && (user.notificationDestination || process.env.NOTIFY_TO)
  return Boolean(user && destination && destinationHashMatches(userId, destination, storedHash))
}

export async function recipientStillEligible(userId: string): Promise<boolean> {
  return Boolean(await recipientDestinationHash(userId))
}
