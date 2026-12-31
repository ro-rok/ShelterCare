import { randomBytes } from 'node:crypto'
import { POST as admit } from '@/app/api/dogs/route'
import RegisteredDocument from '@/models/DocumentRegistry'
import { documentReference } from '@/lib/documents/references'
import { addDays, today } from '@/lib/domain/calendar'
import { call, database, type TestUser } from './helpers'

/** A confirmed, unattached registry row standing in for a successful provider upload. */
export async function availablePhoto(as: TestUser, field?: string) {
  await database()
  const documentId = randomBytes(16).toString('hex')
  await RegisteredDocument.create({
    documentId,
    uploadKey: `fixture-${documentId}`,
    requestHash: randomBytes(32).toString('hex'),
    kind: 'image',
    provider: 'cloudinary',
    providerPublicId: `sheltercare/fixtures/${documentId}`,
    resourceType: 'image',
    deliveryType: 'authenticated',
    sha256: randomBytes(32).toString('hex'),
    bytes: 128,
    mimeType: 'image/png',
    extension: 'png',
    originalFilename: 'synthetic.png',
    uploadedBy: { userId: as.id, name: as.name, role: 'doctor' },
    uploadedAt: new Date(),
    state: 'available',
    providerState: 'confirmed',
    field,
    version: 0,
  })
  return documentReference(documentId)
}

export const admissionKey = () => ({ 'idempotency-key': `adm-${randomBytes(12).toString('hex')}` })

export async function admitAbc(as: TestUser, overrides: Record<string, unknown> = {}) {
  const token = `SYN${randomBytes(3).toString('hex')}`
  const result = await call(admit, {
    as,
    headers: admissionKey(),
    body: {
      caseType: 'abc',
      tokenNumber: token,
      admissionDate: addDays(today(), -6),
      photos: [await availablePhoto(as)],
      feederName: 'Synthetic Feeder',
      feederContact: '+910000000000',
      pickupLocality: 'Test Street',
      kennelCluster: 'KL-1',
      generalCondition: ['ABC'],
      ...overrides,
    },
  })
  if (result.status !== 201) throw new Error(`admission failed: ${result.status} ${JSON.stringify(result.json)}`)
  return result.json as { _id: string; version: number; tokenNumber: string; caseId: string }
}

export async function admitIpd(as: TestUser, overrides: Record<string, unknown> = {}) {
  const result = await call(admit, {
    as,
    headers: admissionKey(),
    body: {
      name: 'Synthetic Bruno',
      admissionDate: addDays(today(), -2),
      photos: [await availablePhoto(as)],
      reporter: { name: 'Synthetic Reporter', contact: '+910000000001' },
      ...overrides,
    },
  })
  if (result.status !== 201) throw new Error(`admission failed: ${result.status} ${JSON.stringify(result.json)}`)
  return result.json as { _id: string; version: number; severity: string; caseId: string }
}
