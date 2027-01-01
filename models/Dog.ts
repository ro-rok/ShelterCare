import mongoose, { Schema, models, model, type Model } from 'mongoose'

export interface Reporter {
  name?: string
  contact?: string
  address?: string
}

export interface ActorRef {
  userId: string
  name: string
}

export interface TreatmentEntry {
  /** Always set for new entries; optional because some legacy entries were stored without one. */
  date?: Date
  text: string
  enteredBy: ActorRef
  enteredAt: Date
  entryId?: string
  /** Increases on each change; earlier values are kept in audit events. */
  revision?: number
  /** Present on entries carried over from a source episode at transfer. */
  origin?: { recordId: string, caseType: 'abc' | 'ipd-opd' }
  correctedBy?: ActorRef
  correctedAt?: Date
  lateEntry?: boolean
}

export interface ClosureHistoryEntry {
  status: 'released' | 'deceased'
  releaseDate?: Date
  deceased?: { date?: Date, cause?: string }
  reopenedBy: ActorRef
  reopenedAt: Date
  reopenReason: string
}

export interface TransferLink {
  linkedRecordId: mongoose.Types.ObjectId
  transferDate: Date
  transferredBy: {
    userId: string
    name: string
  }
  direction: 'abc-to-ipd' | 'ipd-from-abc'
}

export interface Vaccination {
  known: boolean
  rabies?: boolean
  nineInOne?: boolean
}

export interface Health {
  ears?: string
  noseThroat?: string
  mouthTeeth?: string
  genitals?: string
  bodyCoat?: string
  // Checkbox states for conditional display
  checkboxStates?: {
    ears?: boolean
    noseThroat?: boolean
    mouthTeeth?: boolean
    genitals?: boolean
    bodyCoat?: boolean
  }
}

export interface BloodReport {
  url: string
  filename: string
  uploadedAt: Date
}

export interface BloodTest {
  required: boolean
  tests?: string[]
  lastReportDate?: Date
  reports?: BloodReport[]
}

export interface DogDocument extends mongoose.Document {
  name?: string
  age?: number
  gender?: 'male' | 'female'
  identificationMark?: string
  photos: string[]
  pickupLocality?: string
  reporter?: Reporter
  admissionDate?: Date
  vaccination?: Vaccination
  health?: Health
  generalCondition: string[]
  remarks?: string
  bloodTest?: BloodTest
  lastFeedingTime?: Date
  surgeryTime?: Date
  prescription?: string
  prescriptionImages?: string[]
  prescriptionPdfs?: string[]
  releaseDate?: Date
  severity?: 'Low' | 'Moderate' | 'High'
  lastDripTime?: Date
  // New workflow/status fields
  remarksPending?: boolean
  status?: 'active' | 'released' | 'deceased'
  admittedBy?: { userId: string, role: 'doctor' | 'paravet' }
  abcCase?: boolean
  deceased?: { date: Date, cause: string }
  // ABC Programme specific fields
  caseType?: 'ipd-opd' | 'abc'
  tokenNumber?: string
  feederName?: string
  feederContact?: string
  pickupCabDriver?: string
  kennelCluster?: string
  earNotching?: boolean
  microchipped?: boolean
  vaccinationDate?: Date
  // Treatment tracking fields
  treatments: TreatmentEntry[]
  // GPS location photo fields
  gpsPickupLocationPhoto?: string
  gpsDropLocationPhoto?: string
  // Pickup and drop fields
  pickupBy?: string
  dropBackBy?: string
  // Microchip number field
  microchipNumber?: string
  // Transfer fields
  transferredFromKennel?: string
  transferLink?: TransferLink
  transferStatus?: 'none' | 'moved-to-ipd' | 'moved-from-abc'
  /** Stable identity of the animal's case, shared by a source episode and its successor. */
  caseId?: string
  /** Optimistic concurrency counter. Records written before it existed count as 0. */
  version?: number
  /** Set on a successor only; unique, so a source can have at most one. */
  transferSourceId?: mongoose.Types.ObjectId
  transferKey?: string
  transferRequestHash?: string
  archivedAt?: Date
  archivedBy?: ActorRef
  archiveReason?: string
  /** Closed states corrected by an audited reopen. Current closure fields move here, never vanish silently. */
  closureHistory?: ClosureHistoryEntry[]
  createdAt: Date
  updatedAt: Date
}

const ActorRefSchema = new Schema<ActorRef>({
  userId: { type: String, required: true },
  name: { type: String, required: true },
}, { _id: false })

const ReporterSchema = new Schema<Reporter>({
  name: String,
  contact: String,
  address: String,
}, { _id: false })

// Stored history is rewritten as a whole array and copied at transfer, so this schema must
// accept what earlier versions saved (blank text, missing author). New input is checked by
// the request schemas and the author is always set by the server.
const TreatmentEntrySchema = new Schema<TreatmentEntry>({
  date: Date,
  text: String,
  enteredBy: {
    userId: String,
    name: String
  },
  enteredAt: Date, // always set by the server; no default, which would invent one for old entries
  entryId: String,
  revision: Number,
  origin: { type: { recordId: String, caseType: { type: String, enum: ['abc', 'ipd-opd'] } }, _id: false, default: undefined },
  correctedBy: { type: ActorRefSchema, default: undefined },
  correctedAt: Date,
  lateEntry: Boolean,
}, { _id: false })

const ClosureHistorySchema = new Schema<ClosureHistoryEntry>({
  status: { type: String, enum: ['released', 'deceased'], required: true },
  releaseDate: Date,
  deceased: { type: { date: Date, cause: String }, _id: false, default: undefined },
  reopenedBy: { type: ActorRefSchema, required: true },
  reopenedAt: { type: Date, required: true },
  reopenReason: { type: String, required: true },
}, { _id: false })

const TransferLinkSchema = new Schema<TransferLink>({
  linkedRecordId: { type: Schema.Types.ObjectId, ref: 'Dog', required: true },
  transferDate: { type: Date, required: true },
  transferredBy: {
    userId: { type: String, required: true },
    name: { type: String, required: true }
  },
  direction: { 
    type: String, 
    enum: ['abc-to-ipd', 'ipd-from-abc'], 
    required: true 
  }
}, { _id: false })

const VaccinationSchema = new Schema<Vaccination>({
  known: { type: Boolean, default: false },
  rabies: Boolean,
  nineInOne: Boolean,
}, { _id: false })

const HealthSchema = new Schema<Health>({
  ears: String,
  noseThroat: String,
  mouthTeeth: String,
  genitals: String,
  bodyCoat: String,
  checkboxStates: {
    ears: Boolean,
    noseThroat: Boolean,
    mouthTeeth: Boolean,
    genitals: Boolean,
    bodyCoat: Boolean,
  },
}, { _id: false })

const BloodReportSchema = new Schema<BloodReport>({
  // Not required here for the same reason as treatment entries; see lib/api/validation.ts.
  url: String,
  filename: String,
  uploadedAt: { type: Date, default: () => new Date() },
}, { _id: false })

const BloodTestSchema = new Schema<BloodTest>({
  required: { type: Boolean, default: false },
  tests: [{ type: String }],
  lastReportDate: Date,
  reports: { type: [BloodReportSchema], default: [] },
}, { _id: false })

const DogSchema = new Schema<DogDocument>({
  name: { type: String, required: false, trim: true, default: '' },
  age: Number,
  gender: { type: String, enum: ['male', 'female'], required: false },
  identificationMark: String,
  photos: { type: [String], default: [] },
  pickupLocality: String,
  reporter: { type: ReporterSchema, default: {} },
  admissionDate: Date,
  vaccination: { type: VaccinationSchema, default: { known: false } },
  health: { type: HealthSchema, default: {} },
  generalCondition: { type: [String], default: [] },
  remarks: String,
  bloodTest: { type: BloodTestSchema, default: { required: false } },
  lastFeedingTime: Date,
  surgeryTime: Date,
  prescription: String,
  prescriptionImages: { type: [String], default: [] },
  prescriptionPdfs: { type: [String], default: [] },
  releaseDate: Date,
  severity: { type: String, enum: ['Low', 'Moderate', 'High'], default: 'Low' },
  lastDripTime: Date,
  remarksPending: { type: Boolean, default: false },
  status: { type: String, enum: ['active','released','deceased'], default: 'active' },
  admittedBy: { type: { userId: String, role: { type: String, enum: ['doctor','paravet'] } }, _id: false, default: undefined },
  abcCase: { type: Boolean, default: false },
  deceased: { type: { date: Date, cause: String }, _id: false, default: undefined },
  caseType: { type: String, enum: ['ipd-opd', 'abc'], default: 'ipd-opd' },
  tokenNumber: String,
  feederName: String,
  feederContact: String,
  pickupCabDriver: String,
  kennelCluster: String,
  earNotching: Boolean,
  microchipped: Boolean,
  vaccinationDate: Date,
  // Treatment tracking fields
  treatments: { type: [TreatmentEntrySchema], default: [] },
  // GPS location photo fields
  gpsPickupLocationPhoto: String,
  gpsDropLocationPhoto: String,
  // Pickup and drop fields
  pickupBy: String,
  dropBackBy: String,
  // Microchip number field
  microchipNumber: String,
  // Transfer fields
  transferredFromKennel: String,
  transferLink: TransferLinkSchema,
  transferStatus: { 
    type: String, 
    enum: ['none', 'moved-to-ipd', 'moved-from-abc'], 
    default: 'none' 
  },
  caseId: String,
  version: { type: Number, default: 0 },
  transferSourceId: { type: Schema.Types.ObjectId, ref: 'Dog' },
  transferKey: String,
  transferRequestHash: String,
  archivedAt: Date,
  archivedBy: { type: ActorRefSchema, default: undefined },
  archiveReason: String,
  closureHistory: { type: [ClosureHistorySchema], default: [] },
}, { timestamps: true })

// Index design (Stage 4, evidence-driven — see docs/PERFORMANCE.md):
// - Every list query filters archivedAt:null and every active-case scan filters
//   archivedAt+status, so those fields lead the compound indexes.
// - The multikey treatments.date index was removed: no query ever filters or sorts on
//   it, and multikey maintenance costs one index entry per treatment entry written.
// - The standalone status index was redundant (prefix of status+admissionDate), and
//   status+archivedAt+updatedAt was superseded by the compounds below.
// - status+admissionDate was removed on measured evidence: $indexStats recorded zero
//   accesses across every benchmark workload at all scales, while every status query
//   is served by the archivedAt-leading compounds. The plain admissionDate index stays:
//   the API contract's admission-date range filter does not constrain status.
DogSchema.index({ admissionDate: 1 })
DogSchema.index({ caseId: 1 })
// Browse pagination: archivedAt equality plus the default createdAt-descending sort.
DogSchema.index({ archivedAt: 1, createdAt: -1, _id: 1 })
// Resumable operational scans and active-case keyset paging.
DogSchema.index({ archivedAt: 1, status: 1, _id: 1 })
// Dashboard count coverage: counts narrow on these equalities without fetching documents.
DogSchema.index({ archivedAt: 1, status: 1, caseType: 1, transferStatus: 1, severity: 1 })
// The database, not application checks, guarantees one successor per source episode
// and one transfer per idempotency key.
DogSchema.index({ transferSourceId: 1 }, { unique: true, partialFilterExpression: { transferSourceId: { $exists: true } } })
DogSchema.index({ transferKey: 1 }, { unique: true, partialFilterExpression: { transferKey: { $exists: true } } })

const Dog: Model<DogDocument> = (models.Dog as Model<DogDocument>) || model<DogDocument>('Dog', DogSchema)
export default Dog
