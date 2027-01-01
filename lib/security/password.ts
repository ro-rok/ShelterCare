import bcrypt from 'bcryptjs'
import { z } from 'zod'

export const BCRYPT_ROUNDS = 10

/** For new passwords. bcrypt ignores everything past 72 bytes, so longer input is refused. */
export const newPasswordSchema = z
  .string()
  .min(12, 'Password must be at least 12 characters')
  .refine(value => Buffer.byteLength(value, 'utf8') <= 72, 'Password must be at most 72 bytes')

export const hashPassword = (password: string) => bcrypt.hash(password, BCRYPT_ROUNDS)

// Compared against when no account matches, so response time does not reveal which emails exist.
let dummyHash: Promise<string> | null = null

export async function verifyPassword(candidate: string, hash: string | undefined): Promise<boolean> {
  dummyHash ??= hashPassword('no-such-account-placeholder')
  const matched = await bcrypt.compare(candidate, hash ?? (await dummyHash))
  return Boolean(hash) && matched
}
