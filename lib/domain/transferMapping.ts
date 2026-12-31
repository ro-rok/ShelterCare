import { dayToDate, shelterDay } from './calendar'
import type { CaseData } from '../services/caseState'

export type Severity = 'Low' | 'Moderate' | 'High'

/**
 * Builds the IPD/OPD successor of an ABC episode. The source stays as it is; clinical
 * history, documents and treatment authorship are carried over unchanged.
 */
export function mapAbcToIpd(
  source: CaseData,
  severity: Severity,
  doctor: { userId: string; name: string },
  now: Date,
): CaseData {
  const carried = [
    'age', 'gender', 'identificationMark', 'photos', 'pickupLocality', 'vaccination', 'vaccinationDate',
    'health', 'generalCondition', 'remarks', 'bloodTest', 'prescription', 'prescriptionImages',
    'prescriptionPdfs', 'surgeryTime', 'lastFeedingTime', 'lastDripTime', 'earNotching', 'microchipped',
    'microchipNumber', 'gpsPickupLocationPhoto', 'gpsDropLocationPhoto', 'pickupBy', 'pickupCabDriver',
  ]
  const copied = Object.fromEntries(
    carried.filter(field => source[field] !== undefined && source[field] !== null).map(field => [field, source[field]]),
  )

  return {
    ...copied,
    name: source.tokenNumber || 'Transferred Dog',
    reporter: { name: source.feederName, contact: source.feederContact, address: source.pickupLocality },
    admissionDate: dayToDate(shelterDay(now)),
    severity,
    status: 'active',
    caseType: 'ipd-opd',
    transferredFromKennel: source.kennelCluster,
    treatments: (source.treatments ?? []).map((entry: CaseData) => ({
      ...entry,
      origin: entry.origin ?? { recordId: String(source._id), caseType: 'abc' },
    })),
    transferStatus: 'moved-from-abc',
    transferLink: { linkedRecordId: source._id, transferDate: now, transferredBy: doctor, direction: 'ipd-from-abc' },
    admittedBy: { userId: doctor.userId, role: 'doctor' },
    version: 0,
  }
}
