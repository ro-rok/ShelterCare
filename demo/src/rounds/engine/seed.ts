import { addDays, at, today } from '../../../../components/rounds/model/rules'
import type { Audit, Case, DocField, Entry, MediaRef } from '../../../../components/rounds/model/types'
import type { DemoDoc, DemoJob, State } from './types'

type Look = NonNullable<Case['look']>
/** Every animal, person, place and note here is invented for the prototype. */
export function seed(): State {
  const T = today()
  const d = (n: number) => addDays(T, -n)
  let n = 0
  const id = (p: string) => `${p}${(++n).toString(36).padStart(3, '0')}`
  const V = 'Paravet Asha', D = 'Dr Ira', K = 'Dr Kabir'
  const who = (name: string) => (name === V ? 'u-asha' : name === D ? 'u-ira' : name === K ? 'u-kabir' : undefined)
  const e = (daysAgo: number, text: string, by = V, hhmm = '09:40', x: Partial<Entry> = {}): Entry => { const entryId = id('e'); return { key: entryId, entryId, date: d(daysAgo), text, enteredBy: by, enteredById: who(by), enteredAt: at(d(daysAgo), hhmm), revision: 1, ...x, ...(x.correctedBy && { correctedById: who(x.correctedBy) }) } }
  const look = (coat: string, patch: string, ears: Look['ears'], mark: Look['mark']): Look => ({ coat, patch, ears, mark })
  const mk = (x: Partial<Case> & Pick<Case, 'id' | 'name' | 'caseType' | 'admissionDate' | 'look'>): Case => ({
    caseId: 'k-' + x.id, version: 1 + (x.treatments?.length ?? 0), microchipped: false, status: 'active', transferStatus: 'none', severity: 'Low', generalCondition: [], health: {}, healthNotes: {}, vaccination: { known: false },
    bloodTest: { required: false, tests: [] }, treatments: [], media: [], closureHistory: [], admittedBy: { userId: 'u-asha', name: V, role: 'paravet' }, createdAt: at(x.admissionDate, '08:20'), updatedAt: at(x.admissionDate, '08:20'), ...x,
  })
  const TAN = '#c98a4b', BLACK = '#2b2a2e', WHITE = '#f1ece2', BROWN = '#7a4a2b', GREY = '#8d8f94', GINGER = '#d4703a', SAND = '#dcb67f'
  const abc = (token: string, days: number, x: Partial<Case> & { look: Look }): Case => mk({
    id: 'abc-' + token, name: 'ABC-' + token, tokenNumber: token, caseType: 'abc', admissionDate: d(days), generalCondition: ['ABC'],
    feederName: 'Synthetic feeder', feederContact: '+91 00000 00000', pickupCabDriver: 'Cab 2, synthetic driver', pickupBy: 'Synthetic volunteer', ...x,
  })
  const cases: Case[] = [
    abc('2041', 6, { look: look(TAN, WHITE, 'half', 'blaze'), gender: 'female', age: 3, identificationMark: 'White blaze, notch on left ear', kennelCluster: 'KL-2', pickupLocality: 'Lake Road', lastFeedingTime: at(T, '07:15'), vaccination: { known: true, rabies: true },
      treatments: [e(6, 'Admitted for ABC. Alert, eating. Observed overnight.'), e(5, 'Surgery completed. Resting, responsive.', D, '16:20'), e(4, 'Incision clean and dry. Ate half portion.'), e(3, 'Incision clean. Full appetite.'), e(2, 'Slight swelling at incision edge. Cone kept on.', V, '09:10'), e(1, 'Swelling unchanged. Licking at site when cone removed.')] }),
    mk({ id: 'bruno', name: 'Bruno', caseType: 'ipd-opd', admissionDate: d(9), look: look(BLACK, TAN, 'flop', 'eye'), gender: 'male', age: 9, identificationMark: 'Tan eyebrows, grey muzzle', pickupLocality: 'Sample Road', reporter: { name: 'Synthetic reporter A' }, severity: 'High', generalCondition: ['CKD'], health: { mouthTeeth: true, bodyCoat: true },
      vaccination: { known: true, rabies: true, nineInOne: true }, vaccinationDate: d(120), bloodTest: { required: true, tests: ['Renal panel', 'CBC'], lastReportDate: d(4) }, lastDripTime: at(d(1), '18:30'), lastFeedingTime: at(T, '07:40'), prescription: 'As written on the attached prescription image.', remarks: 'Drinks often. Keep water within reach.',
      treatments: [e(9, 'Admitted. Lethargic, reduced appetite.', D), e(8, 'Drip given. Ate a little wet food.'), e(7, 'Drip given. Brighter in the evening.'), e(6, 'Ate two small meals.'), e(5, 'Drip given. Vomited once after breakfast.', V, '10:05', { revision: 2, correctedBy: D, correctedAt: at(d(4), '11:15') }), e(4, 'Blood sample taken for report.', D, '12:10'), e(3, 'Appetite steady. Drip given.'), e(1, 'Drip given at 18:30. Quiet, responsive.', V, '18:45')] }),
    mk({ id: 'tuffy', name: 'Tuffy', caseType: 'ipd-opd', admissionDate: d(5), look: look(SAND, WHITE, 'up', 'none'), gender: 'male', age: 1, identificationMark: 'Curled tail, sand coat', pickupLocality: 'Mill Lane', severity: 'High', generalCondition: ['Distemper'], health: { noseThroat: true, ears: true }, bloodTest: { required: true, tests: ['CBC'] }, lastFeedingTime: at(d(1), '19:00'),
      treatments: [e(5, 'Admitted. Nasal discharge, mild cough.', D), e(4, 'Kept apart from other kennels. Ate little.'), e(2, 'Coughing less overnight. Drank well.')] }),
    mk({ id: 'laali', name: 'Laali', caseType: 'ipd-opd', admissionDate: d(3), look: look(GINGER, WHITE, 'flop', 'blaze'), gender: 'female', age: 5, identificationMark: 'Ginger coat, white chest', pickupLocality: 'Temple Street', severity: 'Moderate', generalCondition: ['Pneumonia'], health: { noseThroat: true }, lastDripTime: at(T, '08:10'), lastFeedingTime: at(T, '08:30'),
      treatments: [e(3, 'Admitted. Fast breathing at rest.', K), e(2, 'Breathing easier in the afternoon. Drip given.'), e(1, 'Ate a full portion. Breathing settled at rest.'), e(0, 'Drip given at 08:10. Resting, bright eyes.', V, '08:20')] }),
    mk({ id: 'ipd-2037', caseId: 'k-abc-2037', name: '2037', caseType: 'ipd-opd', admissionDate: d(2), look: look(GREY, WHITE, 'up', 'mask'), transferStatus: 'moved-from-abc', transferLink: { id: 'abc-2037', day: d(2) }, transferredFromKennel: 'KL-1', gender: 'male', age: 4, identificationMark: 'Grey mask, short tail', pickupLocality: 'Canal Side', reporter: { name: 'Synthetic feeder' }, severity: 'Moderate', generalCondition: ['Fracture'], health: { bodyCoat: true }, admittedBy: { userId: 'u-ira', name: D, role: 'doctor' },
      treatments: [e(9, 'Admitted for ABC. Calm.', V, '09:40', { origin: { recordId: 'abc-2037' } }), e(8, 'Surgery completed.', D, '15:30', { origin: { recordId: 'abc-2037' } }), e(5, 'Limping on right hind leg.', V, '09:20', { origin: { recordId: 'abc-2037' } }), e(2, 'Moved to IPD after assessment. Leg splinted.', D, '13:00'), e(1, 'Splint in place. Toes warm. Ate well.'), e(0, 'Splint checked, dry. Resting.', V, '09:05')] }),
    mk({ id: 'kaali', name: 'Kaali', caseType: 'ipd-opd', admissionDate: d(4), look: look(BLACK, WHITE, 'half', 'blaze'), gender: 'female', age: 6, identificationMark: 'Black coat, white toes on left paw', pickupLocality: 'Station Square', severity: 'Low', generalCondition: ['Maggot Infestation', 'Bite Wound'], health: { bodyCoat: true, ears: true },
      treatments: [e(4, 'Admitted. Wound behind right ear cleaned.', K), e(3, 'Dressing changed. Wound smaller.'), e(2, 'Dressing changed. No odour.', V, '09:50', { lateEntry: true, correctedBy: D, correctedAt: at(d(1), '10:00') }), e(1, 'Wound closing. Appetite good.')] }),
    abc('2044', 2, { look: look(WHITE, BLACK, 'flop', 'eye'), gender: 'male', age: 2, identificationMark: 'Black patch over right eye', kennelCluster: 'KL-2', pickupLocality: 'Garden Colony', treatments: [e(2, 'Admitted for ABC. Eating well.'), e(1, 'Surgery completed. Awake and calm.', K, '17:00'), e(0, 'Incision clean. Ate breakfast.', V, '08:50')] }),
    abc('2045', 0, { look: look(BROWN, SAND, 'up', 'none'), gender: 'female', identificationMark: 'Dark brown, pale socks', kennelCluster: 'KL-3', pickupLocality: 'Lake Road' }),
    abc('2042', 4, { look: look(SAND, BROWN, 'half', 'mask'), gender: 'male', age: 5, identificationMark: 'Brown mask, torn right ear', kennelCluster: 'KL-3', pickupLocality: 'Old Market', treatments: [e(4, 'Admitted for ABC.'), e(3, 'Surgery completed.', D, '14:10'), e(2, 'Incision clean. Quiet.'), e(1, 'Eating well. Incision dry.')] }),
    mk({ id: 'chikki', name: 'Chikki', caseType: 'ipd-opd', admissionDate: d(1), look: look(WHITE, GINGER, 'flop', 'eye'), gender: 'female', age: 4, identificationMark: 'Ginger patch, left eye', pickupLocality: 'Garden Colony', severity: 'Low', generalCondition: ['Anemia'], bloodTest: { required: true, tests: ['CBC'] }, treatments: [e(1, 'Admitted. Pale gums. Ate a small meal.', K)] }),
    mk({ id: 'sheru', name: 'Sheru', caseType: 'ipd-opd', admissionDate: d(12), look: look(TAN, BLACK, 'up', 'mask'), gender: 'male', age: 7, identificationMark: 'Black mask, scar on nose', pickupLocality: 'Mill Lane', severity: 'Low', generalCondition: ['TVT'], health: { genitals: true }, vaccination: { known: true, rabies: true }, treatments: [12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0].map((x, i) => e(x, ['Admitted. Eating well.', 'No change. Good appetite.', 'Seen by doctor. No change to plan.'][i === 0 ? 0 : i % 3 === 0 ? 2 : 1], i % 3 === 0 ? D : V, '09:15')) }),
    mk({ id: 'raja', name: 'Raja', caseType: 'ipd-opd', admissionDate: d(20), look: look(GREY, BLACK, 'flop', 'none'), gender: 'male', age: 11, identificationMark: 'Grey coat, stiff hind legs', pickupLocality: 'Sample Road', severity: 'Low', generalCondition: ['Hip Dysplasia'],       treatments: [{ key: 'undated-raja', date: null, text: 'Slow to stand in the morning. Better after a walk.', enteredBy: 'Unknown (older record)', enteredAt: null, revision: 1 }, ...[20, 19, 18, 17, 16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map(x => e(x, x % 4 ? 'Short walk. Ate well.' : 'Stood without help. Short walk.'))] }),
    abc('2046', 1, { look: look(GINGER, SAND, 'half', 'none'), gender: 'female', age: 2, identificationMark: 'Ginger, white tail tip', kennelCluster: 'KL-1', pickupLocality: 'Canal Side', treatments: [e(1, 'Admitted for ABC. Nervous, ate later in the day.')] }),
    abc('2037', 9, { look: look(GREY, WHITE, 'up', 'mask'), gender: 'male', age: 4, identificationMark: 'Grey mask, short tail', kennelCluster: 'KL-1', pickupLocality: 'Canal Side', transferStatus: 'moved-to-ipd', transferLink: { id: 'ipd-2037', day: d(2) }, treatments: [e(9, 'Admitted for ABC. Calm.'), e(8, 'Surgery completed.', D, '15:30'), e(5, 'Limping on right hind leg.', V, '09:20')] }),
    mk({ id: 'meera', name: 'Meera', caseType: 'ipd-opd', admissionDate: d(24), look: look(WHITE, TAN, 'half', 'blaze'), gender: 'female', age: 3, identificationMark: 'Tan saddle', pickupLocality: 'Old Market', severity: 'Moderate', generalCondition: ['Fracture'], status: 'released', releaseDate: d(3), dropBackBy: 'Synthetic volunteer', treatments: [24, 21, 18, 15, 12, 9, 6, 3].map(x => e(x, x === 3 ? 'Walking evenly. Released.' : 'Splint checked. Ate well.', x % 2 ? D : V)) }),
    abc('2039', 8, { look: look(BLACK, SAND, 'up', 'none'), gender: 'female', age: 2, identificationMark: 'Black coat, sand paws', kennelCluster: 'KL-1', pickupLocality: 'Temple Street', status: 'released', releaseDate: d(1), dropBackBy: 'Synthetic volunteer', treatments: [8, 7, 6, 5, 4, 3, 2, 1].map(x => e(x, x === 7 ? 'Surgery completed.' : 'Incision clean. Ate well.')) }),
    mk({ id: 'golu', name: 'Golu', caseType: 'ipd-opd', admissionDate: d(15), look: look(SAND, WHITE, 'flop', 'none'), gender: 'male', age: 1, identificationMark: 'Sand coat, white chin', pickupLocality: 'Mill Lane', severity: 'High', generalCondition: ['Parvo'], status: 'deceased', deceased: { cause: 'Recorded as parvo by the attending doctor.', date: d(11) }, treatments: [15, 14, 13, 12, 11].map(x => e(x, 'Drip given. Monitored.', D)) }),
    mk({ id: 'moti', name: 'Moti', caseType: 'ipd-opd', admissionDate: d(30), look: look(BROWN, WHITE, 'flop', 'none'), archivedAt: at(d(10), '12:00'), status: 'released', releaseDate: d(25) }),
  ]
  const docs: DemoDoc[] = []
  const doc = (recordId: string, field: DocField, name: string, sample: DemoDoc['sample'], x: Partial<DemoDoc> = {}) => {
    const ref = 'doc:' + (docs.length + 1).toString(16).padStart(32, '0')
    const item: DemoDoc = { ref, field, name, sample, mime: name.endsWith('pdf') ? 'application/pdf' : 'image/jpeg', size: 180_000 + ((docs.length + 3) * 7919 * 13) % 900_000, state: 'available', version: 1, uploadedBy: V, uploadedAt: at(d(1), '10:00'), ...x }
    docs.push(item)
    if (item.state !== 'detached') cases.find(c => c.id === recordId)!.media.push({ value: ref, field, filename: name, uploadedAt: item.uploadedAt! } satisfies MediaRef)
  }
  doc('abc-2041', 'photos', 'intake-front.jpg', 'portrait'); doc('abc-2041', 'gpsPickupLocationPhoto', 'pickup-lake-road.jpg', 'gps')
  doc('bruno', 'photos', 'bruno-intake.jpg', 'portrait'); doc('bruno', 'prescriptionImages', 'prescription-page-1.jpg', 'prescription', { uploadedBy: D }); doc('bruno', 'bloodTest.reports', 'renal-panel.pdf', 'report', { uploadedBy: D, uploadedAt: at(d(4), '17:20') })
  doc('bruno', 'photos', 'kennel-evening.jpg', 'portrait', { state: 'pending-upload' }); doc('bruno', 'prescriptionPdfs', 'duplicate-scan.pdf', 'report', { state: 'detached', version: 2, uploadedBy: D })
  doc('tuffy', 'photos', 'tuffy-intake.jpg', 'portrait'); doc('laali', 'photos', 'laali-intake.jpg', 'portrait'); doc('kaali', 'photos', 'kaali-wound.jpg', 'portrait')
  doc('abc-2037', 'photos', '2037-intake.jpg', 'portrait'); doc('abc-2037', 'bloodTest.reports', 'pre-surgery-cbc.pdf', 'report', { uploadedBy: D }); doc('ipd-2037', 'photos', '2037-intake.jpg', 'portrait'); doc('meera', 'photos', 'meera-release.jpg', 'portrait')
  // A link saved before documents were protected: it has no registry entry.
  cases.find(c => c.id === 'raja')!.media.push({ value: 'legacy:raja-photo', field: 'photos', filename: 'older-photo.jpg' })
  const job = (recordId: string | undefined, status: DemoJob['status'], x: Partial<DemoJob>): DemoJob => ({ id: id('job-'), category: 'high-severity', recordId, recipients: [D], status, attempts: status === 'pending' ? 0 : 1, maxAttempts: 3, createdAt: at(T, '07:30'), ...x })
  const jobs: DemoJob[] = [
    job('bruno', 'simulated', {}),
    job('tuffy', 'retryable', { nextAt: at(T, '07:31'), failure: 'Simulated temporary failure' }),
    job('bruno', 'uncertain', { category: 'blood-test', failure: 'The request was sent but no response was received. It may or may not have been accepted' }),
    job('chikki', 'pending', { category: 'blood-test', recipients: [K], nextAt: at(T, '07:30') }),
    job('tuffy', 'claimed', { recipients: [K] }),
    job('tuffy', 'failed', { category: 'blood-test', attempts: 3, failure: 'Simulated permanent failure', recipients: [K] }),
    job(undefined, 'cancelled', { category: 'manual', attempts: 0, reason: 'Time changed, new message to follow', recipients: [D, K] }),
  ]
  const au = (daysAgo: number, hhmm: string, actor: string, operation: string, recordType: string, recordId: string, subject: string | undefined, changes: Audit['changes'] = [], reason?: string): Audit => ({ id: id('a'), at: at(d(daysAgo), hhmm), actor, role: actor === D ? 'doctor' : actor === K ? 'admin' : actor === V ? 'paravet' : null, operation, recordType, recordId, subject, reason, changes })
  const audit: Audit[] = [
    au(9, '09:00', V, 'Admitted', 'case', 'bruno', 'Bruno'), au(4, '11:15', D, 'Corrected treatment entry', 'case', 'bruno', 'Bruno', [{ field: 'treatment', from: 'Drip given. Vomited after breakfast and lunch.', to: 'Drip given. Vomited once after breakfast.' }], 'Second episode belonged to another animal'),
    au(3, '10:30', D, 'Updated record', 'case', 'bruno', 'Bruno', [{ field: 'remarks', from: 'Not recorded', to: 'Drinks often. Keep water within reach.' }]), au(2, '08:50', V, 'Updated record', 'case', 'bruno', 'Bruno', [{ field: 'reporter', redacted: true }]), au(2, '15:00', D, 'Detached document', 'document', 'bruno', 'Bruno', [{ field: 'photos', from: 'duplicate-scan.pdf', to: 'Detached' }], 'Scan belonged to a different case'),
    au(1, '10:00', D, 'Added late treatment entry', 'case', 'kaali', 'Kaali', [{ field: 'treatment', from: 'No entry', to: 'Dressing changed. No odour.' }], 'Entry missed during evening shift'),
    au(2, '12:55', D, 'Moved to IPD', 'case', 'abc-2037', 'ABC-2037', [{ field: 'status', from: 'Active', to: 'Moved to IPD' }]), au(2, '12:55', D, 'Opened linked IPD episode', 'case', 'ipd-2037', '2037', [{ field: 'severity', from: 'Low', to: 'Moderate' }]),
    au(6, '08:20', V, 'Admitted', 'case', 'abc-2041', 'ABC-2041'), au(3, '16:00', D, 'Released', 'case', 'meera', 'Meera', [{ field: 'status', from: 'Active', to: 'Released' }]),
    au(14, '10:00', K, 'Created staff account', 'staff', 'u-asha', V, [{ field: 'designation', from: 'None', to: 'Paravet' }]), au(6, '18:10', K, 'Revoked access', 'staff', 'u-dev', 'Paravet Dev', [{ field: 'designation', from: 'Allowed', to: 'Revoked' }], 'Left the shelter team'), au(5, '09:00', K, 'Changed notification eligibility', 'staff', 'u-ira', D, [{ field: 'notificationsEnabled', redacted: true }], 'Doctor on weekday mornings'), au(1, '21:12', 'Unknown', 'Sign-in refused', 'security', 'session', 'Revoked account'),
  ]
  return {
    schema: 2, seededOn: T, seq: 1000, cases, docs, jobs, audit, idem: {},
    staff: [
      { id: 'u-asha', name: V, email: 'paravet@example.test', role: 'paravet', disabled: false, notify: false, hasDestination: false },
      { id: 'u-ira', name: D, email: 'doctor@example.test', role: 'doctor', disabled: false, notify: true, hasDestination: true },
      { id: 'u-kabir', name: K, email: 'admin@example.test', role: 'admin', disabled: false, notify: true, hasDestination: true },
      { id: 'u-dev', name: 'Paravet Dev', email: 'dev@example.test', role: 'paravet', disabled: true, notify: false, hasDestination: false },
      { id: 'u-noor', name: 'Paravet Noor', email: 'noor@example.test', role: 'paravet', disabled: false, notify: true, hasDestination: true },
    ],
  }
}
export const DEMO_PASSPHRASE = 'synthetic-demo'
