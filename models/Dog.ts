import mongoose, { Schema, models, model } from 'mongoose'

export interface Reporter {
  name?: string
  contact?: string
  address?: string
}

export interface TreatmentEntry {
  date: Date
  text: string
  enteredBy: {
    userId: string
    name: string
  }
  enteredAt: Date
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
  createdAt: Date
  updatedAt: Date
}

const ReporterSchema = new Schema<Reporter>({
  name: String,
  contact: String,
  address: String,
}, { _id: false })

const TreatmentEntrySchema = new Schema<TreatmentEntry>({
  date: { type: Date, required: true },
  text: { type: String, required: true },
  enteredBy: {
    userId: { type: String, required: true },
    name: { type: String, required: true }
  },
  enteredAt: { type: Date, default: () => new Date() }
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
  url: { type: String, required: true },
  filename: { type: String, required: true },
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
}, { timestamps: true })

// Add indexes for performance
DogSchema.index({ admissionDate: 1 })
DogSchema.index({ status: 1 })
DogSchema.index({ 'treatments.date': 1 })
// Compound index for pending treatments query optimization
DogSchema.index({ status: 1, admissionDate: 1 })

export default models.Dog || model<DogDocument>('Dog', DogSchema)


