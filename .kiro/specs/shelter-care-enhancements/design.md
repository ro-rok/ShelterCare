# Design Document: ShelterCare Enhancements

## Overview

This design document outlines the technical approach for implementing daily treatment tracking, ABC to IPD auto-transfer, WhatsApp sharing, and form enhancements in the ShelterCare dog management system. The system is built with Next.js 15, React 19, TypeScript, MongoDB with Mongoose, and Cloudinary for image storage.

## Architecture

### High-Level Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                        Client Layer                          │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐      │
│  │  ABC Form    │  │  IPD Form    │  │  Dashboard   │      │
│  └──────────────┘  └──────────────┘  └──────────────┘      │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐      │
│  │ Notification │  │ Share Dialog │  │ Transfer     │      │
│  │   Badge      │  │              │  │   Popup      │      │
│  └──────────────┘  └──────────────┘  └──────────────┘      │
└─────────────────────────────────────────────────────────────┘
                            │
                            ▼
┌─────────────────────────────────────────────────────────────┐
│                         API Layer                            │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐      │
│  │ /api/dogs    │  │ /api/dogs/   │  │ /api/dogs/   │      │
│  │              │  │  transfer    │  │  stats       │      │
│  └──────────────┘  └──────────────┘  └──────────────┘      │
│  ┌──────────────┐  ┌──────────────┐                        │
│  │ /api/dogs/   │  │ /api/dogs/   │                        │
│  │  treatments  │  │  pending     │                        │
│  └──────────────┘  └──────────────┘                        │
└─────────────────────────────────────────────────────────────┘
                            │
                            ▼
┌─────────────────────────────────────────────────────────────┐
│                      Database Layer                          │
│  ┌──────────────────────────────────────────────────────┐   │
│  │              MongoDB (Mongoose)                      │   │
│  │  ┌────────────┐  ┌────────────┐  ┌────────────┐    │   │
│  │  │ Dog Model  │  │ Treatment  │  │  Transfer  │    │   │
│  │  │            │  │   Schema   │  │   Link     │    │   │
│  │  └────────────┘  └────────────┘  └────────────┘    │   │
│  └──────────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────────┘
```

### Component Interaction Flow

1. **Treatment Recording Flow**:
   - User opens dog view form
   - System calculates days since admission
   - System renders treatment fields (admission date → current date)
   - User enters treatment text
   - System saves to database via API
   - System updates notification badge count

2. **ABC to IPD Transfer Flow**:
   - System checks ABC dogs daily
   - On day 6, system displays red treatment field
   - Doctor opens dog form, sees transfer popup
   - Doctor confirms severity and transfer
   - System creates IPD record with mapped fields
   - System creates bidirectional link
   - System updates statuses

3. **Notification Flow**:
   - System queries dogs with missing treatments
   - System displays badge with count
   - User clicks badge, sees list
   - User clicks dog, navigates to form

## Components and Interfaces

### 1. Enhanced Dog Model

```typescript
interface TreatmentEntry {
  date: Date
  text: string
  enteredBy: {
    userId: string
    name: string
  }
  enteredAt: Date
}

interface TransferLink {
  linkedRecordId: string
  transferDate: Date
  transferredBy: {
    userId: string
    name: string
  }
  direction: 'abc-to-ipd' | 'ipd-from-abc'
}

interface DogDocument extends mongoose.Document {
  // ... existing fields ...
  
  // New fields for treatment tracking
  treatments: TreatmentEntry[]
  
  // New fields for ABC form
  gpsPickupLocationPhoto?: string
  gpsDropLocationPhoto?: string
  pickupBy?: string
  dropBackBy?: string
  microchipNumber?: string
  
  // New fields for IPD form (ABC transfers)
  transferredFromKennel?: string
  
  // Transfer linking
  transferLink?: TransferLink
  transferStatus?: 'none' | 'moved-to-ipd' | 'moved-from-abc'
}
```

### 2. TreatmentField Component

```typescript
interface TreatmentFieldProps {
  date: Date
  value: string
  isLocked: boolean
  isCurrentDay: boolean
  isDaySix: boolean
  onChange: (value: string) => void
  userDesignation: string
}

// Component renders a single treatment field with:
// - Date label
// - Text input (locked if past date)
// - Red styling if day 6
// - Save indicator
```

### 3. TreatmentList Component

```typescript
interface TreatmentListProps {
  admissionDate: Date
  treatments: TreatmentEntry[]
  onTreatmentUpdate: (date: Date, text: string) => Promise<void>
  userDesignation: string
}

// Component manages:
// - Calculating date range (admission → today)
// - Rendering TreatmentField for each date
// - Handling save operations
// - Showing day 6 warning
```

### 4. NotificationBadge Component

```typescript
interface NotificationBadgeProps {
  count: number
  onClickBadge: () => void
}

// Component displays:
// - Badge with count in navbar
// - Dropdown with dog list on click
// - Links to dog view forms
```

### 5. TransferPopup Component

```typescript
interface TransferPopupProps {
  dog: DogDocument
  onConfirm: (severity: string) => Promise<void>
  onCancel: () => void
}

// Component displays:
// - Warning message about day 6
// - Severity selection dropdown
// - Confirm/Cancel buttons
// - Transfer progress indicator
```

### 6. ShareDialog Component

```typescript
interface ShareDialogProps {
  dog: DogDocument
  onClose: () => void
}

// Component provides:
// - Formatted dog details
// - Copy to clipboard button
// - Share on WhatsApp button
// - Success/error feedback
```

### 7. DashboardStats Component

```typescript
interface DashboardStatsProps {
  ipdOpdCount: number
  abcCount: number
  onFilterIPD: () => void
  onFilterABC: () => void
}

// Component displays:
// - Clickable stat cards
// - Real-time count updates
// - Filter activation
```

## Data Models

### Treatment Entry Schema

```typescript
const TreatmentEntrySchema = new Schema({
  date: { type: Date, required: true },
  text: { type: String, required: true },
  enteredBy: {
    userId: { type: String, required: true },
    name: { type: String, required: true }
  },
  enteredAt: { type: Date, default: Date.now }
}, { _id: false })
```

### Transfer Link Schema

```typescript
const TransferLinkSchema = new Schema({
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
```

### Updated Dog Schema

```typescript
const DogSchema = new Schema({
  // ... existing fields ...
  
  treatments: { type: [TreatmentEntrySchema], default: [] },
  gpsPickupLocationPhoto: String,
  gpsDropLocationPhoto: String,
  pickupBy: String,
  dropBackBy: String,
  microchipNumber: String,
  transferredFromKennel: String,
  transferLink: TransferLinkSchema,
  transferStatus: { 
    type: String, 
    enum: ['none', 'moved-to-ipd', 'moved-from-abc'], 
    default: 'none' 
  }
}, { timestamps: true })
```

## API Endpoints

### 1. POST /api/dogs/:id/treatments

Add or update treatment for a specific date.

**Request Body:**
```typescript
{
  date: string // ISO date
  text: string
}
```

**Response:**
```typescript
{
  success: boolean
  treatment: TreatmentEntry
}
```

### 2. GET /api/dogs/pending-treatments

Get count and list of dogs with missing treatments.

**Response:**
```typescript
{
  count: number
  dogs: Array<{
    _id: string
    name: string
    tokenNumber?: string
    caseType: string
    admissionDate: Date
    missingDates: Date[]
  }>
}
```

### 3. POST /api/dogs/:id/transfer-to-ipd

Transfer ABC dog to IPD.

**Request Body:**
```typescript
{
  severity: 'Low' | 'Moderate' | 'High'
}
```

**Response:**
```typescript
{
  success: boolean
  abcRecord: DogDocument
  ipdRecord: DogDocument
}
```

### 4. GET /api/dogs/stats

Get dashboard statistics.

**Response:**
```typescript
{
  ipdOpdActive: number
  abcActive: number
  totalActive: number
}
```

## Business Logic

### Treatment Date Calculation

```typescript
function calculateTreatmentDates(admissionDate: Date): Date[] {
  const dates: Date[] = []
  const start = new Date(admissionDate)
  start.setHours(0, 0, 0, 0)
  
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  
  const current = new Date(start)
  while (current <= today) {
    dates.push(new Date(current))
    current.setDate(current.getDate() + 1)
  }
  
  return dates
}
```

### Treatment Field Locking

```typescript
function isTreatmentLocked(treatmentDate: Date): boolean {
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  
  const date = new Date(treatmentDate)
  date.setHours(0, 0, 0, 0)
  
  return date < today
}
```

### Day 6 Detection

```typescript
function isDaySix(admissionDate: Date): boolean {
  const admission = new Date(admissionDate)
  admission.setHours(0, 0, 0, 0)
  
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  
  const daysDiff = Math.floor((today.getTime() - admission.getTime()) / (1000 * 60 * 60 * 24))
  
  return daysDiff === 6
}
```

### ABC to IPD Field Mapping

```typescript
function mapAbcToIpd(abcDog: DogDocument, severity: string): Partial<DogDocument> {
  return {
    name: abcDog.tokenNumber || 'Transferred Dog',
    age: abcDog.age,
    gender: abcDog.gender,
    identificationMark: abcDog.identificationMark,
    photos: abcDog.photos,
    pickupLocality: abcDog.pickupLocality,
    reporter: {
      name: abcDog.feederName,
      contact: abcDog.feederContact,
      address: abcDog.pickupLocality
    },
    admissionDate: new Date(),
    vaccination: abcDog.vaccination,
    generalCondition: abcDog.generalCondition,
    remarks: abcDog.remarks,
    bloodTest: abcDog.bloodTest,
    prescriptionImages: abcDog.prescriptionImages,
    severity: severity,
    status: 'active',
    caseType: 'ipd-opd',
    transferredFromKennel: abcDog.kennelCluster,
    pickupCabDriver: abcDog.pickupCabDriver,
    treatments: abcDog.treatments,
    transferStatus: 'moved-from-abc',
    transferLink: {
      linkedRecordId: abcDog._id,
      transferDate: new Date(),
      transferredBy: {
        userId: '', // Set from current user
        name: '' // Set from current user
      },
      direction: 'ipd-from-abc'
    }
  }
}
```

### WhatsApp Share Formatting

```typescript
function formatDogForWhatsApp(dog: DogDocument): string {
  const lines: string[] = []
  
  lines.push(`🐕 Dog Details`)
  lines.push(`━━━━━━━━━━━━━━━`)
  
  if (dog.caseType === 'abc') {
    lines.push(`Token: ${dog.tokenNumber || 'N/A'}`)
  } else {
    lines.push(`Name: ${dog.name || 'N/A'}`)
  }
  
  lines.push(`Age: ${dog.age || 'N/A'}`)
  lines.push(`Gender: ${dog.gender || 'N/A'}`)
  lines.push(`Admission: ${dog.admissionDate ? new Date(dog.admissionDate).toLocaleDateString() : 'N/A'}`)
  lines.push(`Status: ${dog.status}`)
  lines.push(`Severity: ${dog.severity}`)
  
  if (dog.caseType === 'abc') {
    lines.push(`\n📞 Caretaker Info`)
    lines.push(`Name: ${dog.feederName || 'N/A'}`)
    lines.push(`Contact: ${dog.feederContact || 'N/A'}`)
  } else if (dog.reporter?.name) {
    lines.push(`\n📞 Reporter Info`)
    lines.push(`Name: ${dog.reporter.name}`)
    lines.push(`Contact: ${dog.reporter.contact || 'N/A'}`)
  }
  
  if (dog.generalCondition && dog.generalCondition.length > 0) {
    lines.push(`\n🏥 Conditions`)
    lines.push(dog.generalCondition.join(', '))
  }
  
  if (dog.treatments && dog.treatments.length > 0) {
    lines.push(`\n💊 Recent Treatments`)
    dog.treatments.slice(-3).forEach(t => {
      lines.push(`${new Date(t.date).toLocaleDateString()}: ${t.text}`)
    })
  }
  
  if (dog.remarks) {
    lines.push(`\n📝 Notes`)
    lines.push(dog.remarks)
  }
  
  return lines.join('\n')
}
```

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system—essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Treatment Date Sequence

*For any* dog with an admission date, the generated treatment dates should form a continuous sequence from admission date through current date with no gaps.

**Validates: Requirements 1.1, 1.2, 1.4**

### Property 2: Treatment Field Locking

*For any* treatment date that is before the current date, the treatment field should be read-only and not accept new input.

**Validates: Requirements 1.3**

### Property 3: Future Date Exclusion

*For any* dog, the system should not display treatment fields for dates after the current date.

**Validates: Requirements 1.5**

### Property 4: Notification Count Accuracy

*For any* set of active dogs, the notification badge count should equal the number of dogs with at least one missing treatment entry for the current date.

**Validates: Requirements 2.1, 2.6**

### Property 5: Day 6 Detection

*For any* ABC dog, if the difference between current date and admission date equals 6 days, the system should identify it as day 6.

**Validates: Requirements 8.1**

### Property 6: ABC to IPD Field Preservation

*For any* ABC dog transferred to IPD, all compatible fields should be copied to the new IPD record without data loss.

**Validates: Requirements 9.1, 9.2, 9.3, 9.4, 9.5, 9.8**

### Property 7: Bidirectional Link Consistency

*For any* ABC record linked to an IPD record, the IPD record should have a corresponding link back to the ABC record.

**Validates: Requirements 8.5, 10.4**

### Property 8: Transfer Status Consistency

*For any* dog that has been transferred, the transferStatus field should match the direction field in the transferLink.

**Validates: Requirements 8.6, 8.7**

### Property 9: Microchip Field Visibility

*For any* ABC form where microchipped is set to true, the microchip number field should be visible; otherwise it should be hidden.

**Validates: Requirements 6.1, 6.2**

### Property 10: Dashboard Count Accuracy

*For any* point in time, the sum of active IPD/OPD count and active ABC count should equal the total number of dogs with status "active".

**Validates: Requirements 11.1, 11.2, 11.6**

### Property 11: WhatsApp Format Completeness

*For any* dog record, the formatted WhatsApp text should include all non-empty fields from the dog's data.

**Validates: Requirements 3.3**

### Property 12: Treatment Save Persistence

*For any* treatment entry saved to the database, retrieving the dog record should return the same treatment text for that date.

**Validates: Requirements 1.6**

## Error Handling

### Treatment Entry Errors

- **Missing Date**: Return 400 error with message "Treatment date is required"
- **Future Date**: Return 400 error with message "Cannot add treatment for future dates"
- **Locked Date**: Return 403 error with message "Cannot modify treatment for past dates"
- **Empty Text**: Return 400 error with message "Treatment text cannot be empty"

### Transfer Errors

- **Not Day 6**: Return 400 error with message "Transfer only allowed on day 6"
- **Already Transferred**: Return 409 error with message "Dog has already been transferred"
- **Invalid Severity**: Return 400 error with message "Invalid severity level"
- **Missing ABC Data**: Return 400 error with message "Cannot transfer: missing required ABC data"

### Notification Errors

- **Database Query Failure**: Log error, return empty array with count 0
- **Invalid Date Calculation**: Log error, skip dog from notification list

### Share Errors

- **Missing Dog Data**: Return 404 error with message "Dog not found"
- **Clipboard API Unavailable**: Show fallback message "Please copy manually"
- **WhatsApp URL Generation Failure**: Log error, show error toast

## Testing Strategy

### Unit Tests

- Test date calculation functions with various admission dates
- Test treatment locking logic with past, present, and future dates
- Test day 6 detection with edge cases (leap years, month boundaries)
- Test field mapping function with complete and partial ABC data
- Test WhatsApp formatting with various dog data combinations
- Test notification count calculation with mixed dog statuses

### Property-Based Tests

Each correctness property will be implemented as a property-based test using a suitable testing library (e.g., fast-check for TypeScript). Each test will run a minimum of 100 iterations with randomly generated inputs.

- **Property 1**: Generate random admission dates, verify continuous date sequence
- **Property 2**: Generate random dates, verify locking behavior
- **Property 3**: Generate random admission dates, verify no future dates
- **Property 4**: Generate random dog sets with treatments, verify count accuracy
- **Property 5**: Generate random admission dates, verify day 6 detection
- **Property 6**: Generate random ABC dogs, verify field preservation after transfer
- **Property 7**: Generate random transfers, verify bidirectional links
- **Property 8**: Generate random transfers, verify status consistency
- **Property 9**: Generate random microchip values, verify field visibility
- **Property 10**: Generate random dog sets, verify dashboard count accuracy
- **Property 11**: Generate random dog data, verify format completeness
- **Property 12**: Generate random treatments, verify save persistence

### Integration Tests

- Test complete treatment entry flow from UI to database
- Test ABC to IPD transfer flow with database updates
- Test notification badge updates after treatment entry
- Test WhatsApp share with clipboard and URL generation
- Test dashboard stats with real-time updates

### End-to-End Tests

- Test user journey: admit dog → enter treatments → receive notifications
- Test user journey: ABC dog day 6 → transfer popup → IPD creation
- Test user journey: view dog → share on WhatsApp → verify format
- Test user journey: dashboard → click count → filter dogs

## Performance Considerations

### Treatment Query Optimization

- Index on `admissionDate` and `status` fields for fast filtering
- Index on `treatments.date` for efficient treatment lookups
- Limit treatment history queries to last 30 days for performance

### Notification Caching

- Cache notification count for 5 minutes
- Invalidate cache on treatment entry
- Use Redis or in-memory cache for production

### Transfer Operation

- Use MongoDB transactions for atomic ABC-to-IPD transfer
- Rollback on any failure to maintain data consistency
- Log all transfer operations for audit trail

### Dashboard Stats

- Pre-calculate counts using MongoDB aggregation
- Cache results for 1 minute
- Update cache on status changes

## Security Considerations

- Validate user permissions before allowing treatment entry
- Restrict transfer operations to doctors only
- Sanitize all user input to prevent XSS attacks
- Validate dates to prevent manipulation of locked fields
- Use CSRF tokens for all state-changing operations
- Audit log all transfer operations with user information

## Deployment Notes

- Run database migration to add new fields to existing documents
- Set default values for new fields on existing records
- Create indexes for new query patterns
- Update API documentation with new endpoints
- Train users on new treatment tracking workflow
- Monitor notification performance after deployment
