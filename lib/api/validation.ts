// Request schemas. Objects are strict: an unknown key is an error, so a client cannot
// slip in actors, versions, status, transfer links or treatment arrays.
import { z } from 'zod'
import { dayToDate, isValidDay, parseDateTime, shelterDay, today } from '../domain/calendar'

const MIN_YEAR = 2000
const CLOCK_SKEW_MS = 5 * 60 * 1000

const short = z.string().trim().max(200)
const long = z.string().trim().max(4000)

const inRange = (date: Date) => date.getUTCFullYear() >= MIN_YEAR && date.getUTCFullYear() <= new Date().getUTCFullYear() + 2

/** Accepts YYYY-MM-DD or a zoned date-time; yields the shelter calendar day at 00:00Z. */
const calendarDate = z.string().max(40).transform((value, context) => {
  const day = isValidDay(value) ? value : (() => { const at = parseDateTime(value); return at ? shelterDay(at) : null })()
  if (!day || !inRange(dayToDate(day))) {
    context.addIssue({ code: 'custom', message: 'Invalid date' })
    return z.NEVER
  }
  return dayToDate(day)
})

const dateTime = z.string().max(40).transform((value, context) => {
  const parsed = parseDateTime(value)
  if (!parsed || !inRange(parsed)) {
    context.addIssue({ code: 'custom', message: 'Invalid date and time' })
    return z.NEVER
  }
  return parsed
})

const pastDate = calendarDate.refine(date => shelterDay(date) <= today(), 'Date cannot be in the future')
const pastDateTime = dateTime.refine(date => date.getTime() <= Date.now() + CLOCK_SKEW_MS, 'Time cannot be in the future')

/** '' and null mean "clear this field". */
const clearable = <S extends z.ZodType>(schema: S) =>
  z.preprocess(value => (value === '' ? null : value), schema.nullable())

const url = z.string().max(2000)
const urlList = z.array(url).max(100)

const condition = z.string().trim().min(1).max(60)

const caseFields = {
  name: short,
  tokenNumber: short,
  age: clearable(z.number().int().min(0).max(40)),
  gender: clearable(z.enum(['male', 'female'])),
  identificationMark: short,
  photos: urlList,
  pickupLocality: short,
  reporter: z.strictObject({ name: short.optional(), contact: short.optional(), address: short.optional() }),
  feederName: short,
  feederContact: short,
  pickupCabDriver: short,
  kennelCluster: short,
  pickupBy: short,
  dropBackBy: short,
  gpsPickupLocationPhoto: url,
  gpsDropLocationPhoto: url,
  microchipped: clearable(z.boolean()),
  microchipNumber: short,
  earNotching: clearable(z.boolean()),
  lastFeedingTime: clearable(pastDateTime),
  lastDripTime: clearable(pastDateTime),
  surgeryTime: clearable(dateTime), // may be scheduled ahead
  vaccination: z.strictObject({ known: z.boolean(), rabies: z.boolean().optional(), nineInOne: z.boolean().optional() }),
  vaccinationDate: clearable(pastDate),
  health: z.strictObject({
    ears: short.optional(),
    noseThroat: short.optional(),
    mouthTeeth: short.optional(),
    genitals: short.optional(),
    bodyCoat: short.optional(),
    checkboxStates: z.strictObject({
      ears: z.boolean().optional(),
      noseThroat: z.boolean().optional(),
      mouthTeeth: z.boolean().optional(),
      genitals: z.boolean().optional(),
      bodyCoat: z.boolean().optional(),
    }).optional(),
  }),
  generalCondition: z.array(condition).max(30),
  severity: z.enum(['Low', 'Moderate', 'High']),
  remarks: long,
  bloodTest: z.strictObject({
    required: z.boolean().default(false),
    tests: z.array(short).max(20).default([]),
    lastReportDate: clearable(pastDate).optional(),
    // uploadedAt is accepted for round-tripping but assigned by the server.
    reports: z.array(z.strictObject({ url, filename: short.min(1), uploadedAt: z.unknown().optional() })).max(50).default([]),
  }),
  prescription: long,
  prescriptionImages: urlList,
  prescriptionPdfs: urlList,
  remarksPending: z.boolean(),
} as const

const updatable = z.strictObject(caseFields).partial()

const expectedVersion = z.number().int().min(0)
const reason = z.string().trim().min(5, 'Give a reason of at least 5 characters').max(500)

export const createCaseSchema = updatable.extend({
  caseType: z.enum(['abc', 'ipd-opd']).default('ipd-opd'),
  admissionDate: clearable(pastDate).optional(),
  abcCase: z.boolean().optional(),
})

export const updateCaseSchema = updatable.extend({ expectedVersion })

export const correctCaseSchema = z.strictObject({
  expectedVersion,
  reason,
  changes: updatable.extend({
    admissionDate: pastDate.optional(),
    releaseDate: pastDate.optional(),
    deceased: z.strictObject({ date: pastDate, cause: long.min(1) }).optional(),
  }),
})

export const releaseSchema = z.strictObject({
  expectedVersion,
  releaseDate: pastDate.optional(),
  dropBackBy: short.optional(),
  vaccinationDate: clearable(pastDate).optional(),
})

export const deceasedSchema = z.strictObject({
  expectedVersion,
  cause: long.min(1, 'Cause of death is required'),
  date: pastDate.optional(),
})

export const archiveSchema = z.strictObject({ expectedVersion, reason })

// The word is intentional: buttons cannot meaningfully submit it by accident.
export const reopenSchema = z.strictObject({
  expectedVersion,
  reason,
  confirmation: z.literal('REOPEN'),
})

export const transferSchema = z.strictObject({ expectedVersion, severity: z.enum(['Low', 'Moderate', 'High']) })

export const idempotencyKeySchema = z.string().regex(/^[A-Za-z0-9_-]{16,100}$/, 'Idempotency-Key header must be 16-100 characters')

const treatmentDay = z.string().refine(isValidDay, 'Date must be YYYY-MM-DD')

export const treatmentSchema = z.strictObject({
  expectedVersion,
  text: long.min(1, 'Treatment text cannot be empty'),
  date: treatmentDay.optional(),
})

export const treatmentCorrectionSchema = z.strictObject({
  expectedVersion,
  reason,
  date: treatmentDay,
  entryId: z.string().max(60).optional(),
  text: long.min(1, 'Treatment text cannot be empty'),
})

const email = z.string().trim().toLowerCase().max(254).pipe(z.email())

export const loginSchema = z.strictObject({ email, password: z.string().min(1).max(200) })
export { email as emailSchema }

const flag = z.enum(['known', 'unknown'])
const SORT_FIELDS = ['createdAt', 'admissionDate', 'severity', 'name'] as const

const sort = z.string().max(100).transform((value, context) => {
  const spec: Record<string, 1 | -1> = {}
  for (const token of value.split(',')) {
    const [field, direction = 'asc'] = token.split(':')
    if (!(SORT_FIELDS as readonly string[]).includes(field) || !['asc', 'desc'].includes(direction)) {
      context.addIssue({ code: 'custom', message: 'Unsupported sort' })
      return z.NEVER
    }
    spec[field] = direction === 'desc' ? -1 : 1
  }
  return spec
})

export const listQuerySchema = z.strictObject({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
  condition: condition.optional(),
  severity: z.enum(['Low', 'Moderate', 'High']).optional(),
  status: z.enum(['active', 'released', 'deceased', 'moved-to-ipd']).optional(),
  vaccination: flag.optional(),
  caseType: z.enum(['abc', 'ipd-opd']).optional(),
  reporter: z.string().max(100).optional(),
  q: z.string().max(100).optional(),
  admissionFrom: calendarDate.optional(),
  admissionTo: calendarDate.optional(),
  sort: sort.default({ createdAt: -1 }),
})


export const detachDocumentSchema = z.object({
  expectedVersion: z.number().int().min(0),
  reason: z.string().trim().min(5).max(1000),
  confirmation: z.literal('DETACH'),
}).strict()

export const legacyDetachDocumentSchema = z.object({
  expectedVersion: z.number().int().min(0),
  field: z.enum(['photos', 'prescriptionImages', 'prescriptionPdfs', 'bloodTest.reports', 'gpsPickupLocationPhoto', 'gpsDropLocationPhoto']),
  url: z.string().min(1).max(2000),
  reason: z.string().trim().min(5).max(1000),
  confirmation: z.literal('DETACH'),
}).strict()

export const manualNotificationSchema = z.object({
  message: z.string().trim().min(1).max(1000),
  provider: z.literal('simulated').default('simulated'),
  simulatedOutcome: z.enum(['success', 'retryable-failure', 'retryable-then-success', 'permanent-failure', 'ambiguous', 'timeout', 'delay']).optional(),
}).strict()

export const notificationJobActionSchema = z.object({
  reason: z.string().trim().min(5).max(1000),
}).strict()
