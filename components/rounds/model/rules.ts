/* Facts the screens derive from a record. Permissions, field lists and the shelter calendar come from
   lib/domain, the same modules the server uses, so the two cannot drift apart. The server still decides. */
import { addDays, diffDays, shelterDay, today } from '@/lib/domain/calendar'
import { PARAVET_RESTRICTED_AT_ADMISSION, PARAVET_UPDATE_FIELDS, PERSONAL_DATA_FIELDS, UPDATE_FIELDS } from '@/lib/domain/fields'
import { can as allows, type Permission } from '@/lib/domain/policy'
import { computeSeverity } from '@/utils/severity'
import type { AdmitInput, Case, DocField, HealthArea, Role, Severity } from './types'

export { addDays, diffDays, shelterDay, today, type Permission }
export const PERSONAL = PERSONAL_DATA_FIELDS

/* ── Shelter time (Asia/Kolkata) ── */
const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', ...o })
const F = { day: fmt({ day: 'numeric', month: 'short' }), long: fmt({ weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }), week: fmt({ weekday: 'short' }), time: fmt({ hour: '2-digit', minute: '2-digit', hour12: false }) }
const noon = (day: string) => new Date(day + 'T06:30:00Z')
const real = (value?: string | null): value is string => !!value && !Number.isNaN(Date.parse(value))
export const dayOf = (iso: string) => shelterDay(iso)
export const fmtDay = (day?: string | null) => (day ? F.day.format(noon(day)) : 'Undated')
export const fmtDayLong = (day?: string | null) => (day ? F.long.format(noon(day)) : 'Not recorded')
export const fmtWeekday = (day: string) => F.week.format(noon(day))
export const fmtTime = (iso: string) => (real(iso) ? F.time.format(new Date(iso)) : '')
export const fmtInstant = (iso?: string | null) => (real(iso) ? `${F.day.format(new Date(iso))}, ${F.time.format(new Date(iso))}` : 'Not recorded')
/** An instant at hh:mm shelter time on a given shelter day. */
export const at = (day: string, hhmm: string) => new Date(`${day}T${hhmm}:00+05:30`).toISOString()

/* ── Roles. No role, no permission. ── */
const SUBJECT = { paravet: { designation: 'paravet', isAdmin: false }, doctor: { designation: 'doctor', isAdmin: false }, admin: { designation: 'doctor', isAdmin: true } } as const
export const can = (role: Role | null | undefined, p: Permission) => !!role && allows(SUBJECT[role], p)
export const ROLE_LABEL: Record<Role, string> = { paravet: 'Paravet', doctor: 'Doctor', admin: 'Administrator doctor' }

/** Plain names for the server's history operations. */
export const OPERATION_LABEL: Record<string, string> = {
  'case.admit': 'Admitted', 'case.update': 'Record updated', 'case.correct': 'Record corrected', 'case.release': 'Released', 'case.deceased': 'Death recorded', 'case.reopen': 'Reopened', 'case.archive': 'Archived', 'case.transfer-in': 'Moved in from ABC', 'case.transfer-out': 'Moved to IPD',
  'treatment.record': 'Entry written', 'treatment.correct': 'Entry corrected', 'document.attach': 'Document added', 'document.detach': 'Document detached', 'document.detach-legacy': 'Older document link removed',
  'notification.cancel': 'Notification cancelled', 'notification.requeue': 'Notification requeued', 'security.login': 'Signed in', 'security.logout': 'Signed out',
  'staff.create': 'Account created', 'staff.reset-password': 'Password reset', 'staff.revoke': 'Access revoked', 'staff.restore': 'Access restored', 'staff.notification-settings': 'Alert settings changed',
}
const MEDIA = ['photos', 'prescriptionImages', 'prescriptionPdfs', 'gpsPickupLocationPhoto', 'gpsDropLocationPhoto']
export const editableFields = (role: Role): string[] => (role === 'paravet' ? [...PARAVET_UPDATE_FIELDS] : [...UPDATE_FIELDS]).filter(f => !MEDIA.includes(f))
/** Fields a paravet may not set even at admission. */
export const ADMIT_RESTRICTED: string[] = [...PARAVET_RESTRICTED_AT_ADMISSION, 'bloodTest']
export const uploadFields = (role: Role): DocField[] => role === 'paravet'
  ? ['photos', 'prescriptionImages', 'gpsPickupLocationPhoto', 'gpsDropLocationPhoto']
  : ['photos', 'prescriptionImages', 'prescriptionPdfs', 'bloodTest.reports', 'gpsPickupLocationPhoto', 'gpsDropLocationPhoto']

/* ── Vocabulary ── */
export const CONDITIONS = ['CKD', 'Liver Failure', 'Maggot Infestation', 'Heart Problem', 'Pneumonia', 'Bite Wound', 'Hip Dysplasia', 'Parvo', 'Distemper', 'TVT', 'Mammary Tumor', 'Aural Fracture', 'Fracture', 'Anemia']
export const BLOOD_TESTS = ['CBC', 'KFT', 'LFT', 'Parvo Rapid', 'PCR', 'Distemper', 'Others']
export const HEALTH_AREAS: { key: HealthArea; label: string }[] = [
  { key: 'ears', label: 'Ears' }, { key: 'noseThroat', label: 'Nose and throat' }, { key: 'mouthTeeth', label: 'Mouth and teeth' }, { key: 'genitals', label: 'Genitals' }, { key: 'bodyCoat', label: 'Body and coat' },
]
/** ABC intake records an age group, stored as one number from each band. */
export const AGE_GROUPS: { value: number; label: string }[] = [{ value: 2, label: '0 to 3 years' }, { value: 6, label: '4 to 8 years' }, { value: 9, label: 'Over 8 years' }]
export const KENNEL = /^(KL|CL)-\d+$/i
export const DOC_LABEL: Record<DocField, string> = { photos: 'Photo', prescriptionImages: 'Prescription image', prescriptionPdfs: 'Prescription PDF', 'bloodTest.reports': 'Blood test report', gpsPickupLocationPhoto: 'GPS pickup photo', gpsDropLocationPhoto: 'GPS drop photo' }
export const DOC_LIMIT: Record<DocField, number> = { photos: 20, prescriptionImages: 20, prescriptionPdfs: 10, 'bloodTest.reports': 10, gpsPickupLocationPhoto: 1, gpsDropLocationPhoto: 1 }
export const MAX_FILE_BYTES = 3 * 1024 * 1024
export const FIELD_LABEL: Record<string, string> = {
  name: 'Name', tokenNumber: 'Token number', age: 'Age', gender: 'Gender', identificationMark: 'Identifying mark', microchipped: 'Microchipped', microchipNumber: 'Microchip number', earNotching: 'Ear notched',
  pickupLocality: 'Pickup locality', reporter: 'Reporter', feederName: 'Feeder or caretaker', feederContact: 'Feeder contact', pickupCabDriver: 'Pickup cab and driver', kennelCluster: 'Kennel or cluster', pickupBy: 'Picked up by', dropBackBy: 'Dropped back by',
  lastFeedingTime: 'Last feeding', lastDripTime: 'Last drip', vaccination: 'Vaccination', vaccinationDate: 'Vaccination date', health: 'Health examination', generalCondition: 'General condition', severity: 'Severity', remarks: 'Remarks', remarksPending: 'Remarks pending', bloodTest: 'Blood test', surgeryTime: 'Surgery date and time', prescription: 'Prescription',
  admissionDate: 'Admission date', treatment: 'Treatment entry', treatments: 'Treatment entry', status: 'Status', photos: 'Photos', photoNames: 'Photos', prescriptionImages: 'Prescription images', prescriptionPdfs: 'Prescription PDFs', releaseDate: 'Release date', deceased: 'Death', caseType: 'Case type', transferredFromKennel: 'Transferred from kennel', severityAtTransfer: 'Severity at transfer', field: 'Kind', recordId: 'Record', provider: 'Storage', designation: 'Role', notificationsEnabled: 'Alerts', destinationConfigured: 'Alert number', closure: 'Earlier closure',
}
export const typeLabel = (t: Case['caseType']) => (t === 'abc' ? 'ABC' : 'IPD/OPD')
export const statusLabel = (c: Case) => c.archivedAt ? 'Archived' : c.transferStatus === 'moved-to-ipd' ? 'Moved to IPD' : c.status === 'active' ? 'Active' : c.status === 'released' ? 'Released' : 'Deceased'

/* ── Derived facts ── */
export const severityFor = (conditions: string[]): Severity => computeSeverity(conditions)
/** Open = accepts ordinary updates and today's treatment entry. */
export const isOpen = (c: Case) => c.status === 'active' && c.transferStatus !== 'moved-to-ipd' && !c.archivedAt
/** Day number counted from admission; admission day is day 0. null when no admission date was recorded. */
export const dayNumber = (c: Case) => (c.admissionDate ? diffDays(c.admissionDate, today()) : null)
/** An in-app prompt to assess. It is not a schedule and does not require a transfer. */
export const isDaySix = (c: Case) => c.caseType === 'abc' && isOpen(c) && dayNumber(c) === 6
export const ownEntry = (c: Case, day: string) => c.treatments.find(t => t.date === day && !t.origin)
export const todayEntry = (c: Case) => ownEntry(c, today())
export const needsToday = (c: Case) => isOpen(c) && !todayEntry(c)
export const episodeEnd = (c: Case) => (c.status === 'released' ? c.releaseDate : c.status === 'deceased' ? c.deceased?.date : c.transferStatus === 'moved-to-ipd' ? c.transferLink?.day : undefined) || today()
/** Every shelter day of this episode, oldest first. Capped, so one mistyped old date cannot build an endless list. */
export const episodeDays = (c: Case) => {
  if (!c.admissionDate) return []
  const end = episodeEnd(c), length = Math.min(400, Math.max(0, diffDays(c.admissionDate, end)) + 1)
  return Array.from({ length }, (_, i) => addDays(end, i - length + 1))
}
export const missingDays = (c: Case) => episodeDays(c).filter(d => d !== today() && !ownEntry(c, d))
/** The latest report date on file: the recorded date, or else when the newest report was added. */
export const lastReport = (c: Case) => c.bloodTest.lastReportDate ?? c.media.filter(m => m.field === 'bloodTest.reports' && real(m.uploadedAt)).map(m => dayOf(m.uploadedAt!)).sort().at(-1)
export const bloodTestDue = (c: Case) => {
  if (!isOpen(c) || !c.bloodTest.required) return false
  const last = lastReport(c)
  return !last || diffDays(last, today()) >= 3
}
export const mediaOf = (c: Case, field: DocField) => c.media.filter(m => m.field === field)

export const reporterLine = (r?: Case['reporter']) => [r?.name, r?.contact, r?.address].filter(Boolean).join(', ')
export const ageText = (c: Pick<Case, 'age' | 'caseType'>) => c.age == null ? '' : (c.caseType === 'abc' && AGE_GROUPS.find(g => g.value === c.age)?.label) || (c.age === 1 ? '1 year' : `${c.age} years`)
export const genderText = (g?: Case['gender']) => (g ? g[0].toUpperCase() + g.slice(1) : '')

export const display = (c: Case, field: string): string => {
  const v = (c as unknown as Record<string, unknown>)[field]
  if (field === 'vaccination') return !c.vaccination.known ? 'Not known' : [c.vaccination.rabies && 'Rabies', c.vaccination.nineInOne && '9-in-1'].filter(Boolean).join(', ') || 'Known, none listed'
  if (field === 'health') return HEALTH_AREAS.filter(h => c.health[h.key] || c.healthNotes[h.key]).map(h => c.healthNotes[h.key] ? `${h.label}: ${c.healthNotes[h.key]}` : h.label).join(', ') || 'Nothing marked'
  if (field === 'bloodTest') { const last = lastReport(c); return !c.bloodTest.required ? 'Not required' : `Required${c.bloodTest.tests.length ? ': ' + c.bloodTest.tests.join(', ') : ''}. ${last ? 'Last report ' + fmtDay(last) : 'No report yet'}` }
  if (field === 'microchipped') return c.microchipped == null ? 'Not recorded' : c.microchipped ? 'Yes' : 'No'
  if (field === 'age') return ageText(c) || 'Not recorded'
  if (field === 'gender') return genderText(c.gender) || 'Not recorded'
  if (field === 'reporter') return reporterLine(c.reporter) || 'Not recorded'
  if (v == null || v === '' || (Array.isArray(v) && !v.length)) return 'Not recorded'
  if (['lastFeedingTime', 'lastDripTime', 'surgeryTime'].includes(field)) return fmtInstant(v as string)
  if (['admissionDate', 'releaseDate', 'vaccinationDate'].includes(field)) return fmtDayLong(v as string)
  return Array.isArray(v) ? v.join(', ') : String(v)
}

/* ── Checks that repeat what the server enforces, so a person hears about a problem before sending ── */
export function checkFile(f: { size: number; type: string }, field: DocField): string {
  const pdf = field === 'prescriptionPdfs' || field === 'bloodTest.reports'
  if (!(pdf ? ['application/pdf'] : ['image/jpeg', 'image/png', 'image/gif', 'image/webp']).includes(f.type)) return pdf ? 'Choose a PDF file.' : 'Choose a JPEG, PNG, GIF or WebP image.'
  return f.size > MAX_FILE_BYTES ? 'The file is larger than 3 MB. Choose a smaller file.' : ''
}
export function validatePatch(p: Partial<Case>): Record<string, string> {
  const bad: Record<string, string> = {}
  if (p.age != null && (!Number.isInteger(p.age) || p.age < 0 || p.age > 40)) bad.age = 'Age must be a whole number from 0 to 40'
  for (const k of ['lastFeedingTime', 'lastDripTime'] as const) if (p[k] && Date.parse(p[k]!) > Date.now() + 5 * 60_000) bad[k] = `${FIELD_LABEL[k]} cannot be in the future`
  if (p.vaccinationDate && p.vaccinationDate > today()) bad.vaccinationDate = 'Vaccination date cannot be in the future'
  return bad
}
export function validateAdmit(x: AdmitInput, photos: number, role: Role): Record<string, string> {
  const bad = validatePatch(x)
  if (x.caseType === 'abc') {
    if (!x.tokenNumber?.trim()) bad.tokenNumber = 'Enter the token number'
    if (!x.admissionDate) bad.admissionDate = 'Enter the admission date'
    if (!x.feederName?.trim()) bad.feederName = 'Enter the feeder or caretaker'
    if (!x.feederContact?.trim()) bad.feederContact = 'Enter a contact for the feeder'
    if (!x.pickupLocality?.trim()) bad.pickupLocality = 'Enter the pickup locality'
    if (!x.pickupCabDriver?.trim()) bad.pickupCabDriver = 'Enter the pickup cab and driver'
    if (!x.identificationMark?.trim()) bad.identificationMark = 'Describe an identifying mark'
    if (!x.pickupBy?.trim()) bad.pickupBy = 'Enter who picked the animal up'
    if (!x.kennelCluster?.trim()) bad.kennelCluster = 'Enter the kennel or cluster'
    else if (!KENNEL.test(x.kennelCluster.trim())) bad.kennelCluster = 'Write it as KL-123 for a kennel or CL-456 for a cluster'
  } else if (!x.name?.trim()) bad.name = 'Enter a name'
  if (!photos) bad.photos = 'Add at least one photo'
  if (x.admissionDate && x.admissionDate > today()) bad.admissionDate = 'Admission date cannot be in the future'
  if (role === 'paravet') for (const k of ADMIT_RESTRICTED) if (k !== 'bloodTest' && (x as unknown as Record<string, unknown>)[k]) bad[k] = 'Only a doctor can set this'
  return bad
}
