import { DogDocument } from '@/models/Dog'

/**
 * Calculate treatment dates from admission date to current date
 * Returns array of Date objects normalized to midnight
 * @param admissionDate - The date the dog was admitted
 * @returns Array of Date objects from admission to today (inclusive)
 */
export function calculateTreatmentDates(admissionDate: Date): Date[] {
  const dates: Date[] = []
  
  // Normalize admission date to midnight
  const start = new Date(admissionDate)
  start.setHours(0, 0, 0, 0)
  
  // Normalize current date to midnight
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  
  // Generate dates from admission to today
  const current = new Date(start)
  while (current <= today) {
    dates.push(new Date(current))
    current.setDate(current.getDate() + 1)
  }
  
  return dates
}

/**
 * Check if a treatment date is locked (in the past)
 * Treatment dates before today are read-only
 * @param treatmentDate - The date to check
 * @returns true if the date is before today (locked), false otherwise
 */
export function isTreatmentLocked(treatmentDate: Date): boolean {
  // Normalize today to midnight
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  
  // Normalize treatment date to midnight
  const date = new Date(treatmentDate)
  date.setHours(0, 0, 0, 0)
  
  return date < today
}

/**
 * Check if a dog is on day 6 since admission
 * Used to trigger ABC to IPD transfer
 * @param admissionDate - The date the dog was admitted
 * @returns true if exactly 6 days have passed since admission
 */
export function isDaySix(admissionDate: Date): boolean {
  // Normalize admission date to midnight
  const admission = new Date(admissionDate)
  admission.setHours(0, 0, 0, 0)
  
  // Normalize current date to midnight
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  
  // Calculate days difference
  const daysDiff = Math.floor((today.getTime() - admission.getTime()) / (1000 * 60 * 60 * 24))
  
  return daysDiff === 6
}

/**
 * Map ABC dog data to IPD format for transfer
 * Creates a new IPD record with data from ABC record
 * @param abcDog - The ABC dog document to transfer
 * @param severity - The severity level for the IPD case
 * @param currentUser - The user performing the transfer
 * @returns Partial dog document for IPD creation
 */
export function mapAbcToIpd(
  abcDog: DogDocument,
  severity: 'Low' | 'Moderate' | 'High',
  currentUser: { userId: string; name: string }
): Partial<DogDocument> {
  return {
    // Map tokenNumber to name field
    name: abcDog.tokenNumber || 'Transferred Dog',
    
    // Copy basic fields
    age: abcDog.age,
    gender: abcDog.gender,
    identificationMark: abcDog.identificationMark,
    photos: abcDog.photos || [],
    pickupLocality: abcDog.pickupLocality,
    
    // Map feeder info to reporter object
    reporter: {
      name: abcDog.feederName,
      contact: abcDog.feederContact,
      address: abcDog.pickupLocality
    },
    
    // Set new admission date for IPD
    admissionDate: new Date(),
    
    // Copy medical information
    vaccination: abcDog.vaccination,
    health: abcDog.health,
    generalCondition: abcDog.generalCondition || [],
    remarks: abcDog.remarks,
    bloodTest: abcDog.bloodTest,
    prescriptionImages: abcDog.prescriptionImages || [],
    prescriptionPdfs: abcDog.prescriptionPdfs || [],
    
    // Set severity from parameter
    severity: severity,
    
    // Set IPD-specific fields
    status: 'active',
    caseType: 'ipd-opd',
    
    // Set transferred from kennel
    transferredFromKennel: abcDog.kennelCluster,
    
    // Copy pickup cab driver
    pickupCabDriver: abcDog.pickupCabDriver,
    
    // Copy treatments
    treatments: abcDog.treatments || [],
    
    // Set transfer status
    transferStatus: 'moved-from-abc',
    
    // Create transfer link (will be updated with linkedRecordId after ABC update)
    transferLink: {
      linkedRecordId: abcDog._id as any,
      transferDate: new Date(),
      transferredBy: {
        userId: currentUser.userId,
        name: currentUser.name
      },
      direction: 'ipd-from-abc'
    }
  }
}

/**
 * Format dog details for WhatsApp sharing
 * Creates a readable text format with all relevant information
 * @param dog - The dog document to format
 * @returns Formatted string ready for WhatsApp sharing
 */
export function formatDogForWhatsApp(dog: DogDocument): string {
  const lines: string[] = []
  
  // Header
  lines.push('🐕 Dog Details')
  lines.push('━━━━━━━━━━━━━━━')
  lines.push('')
  
  // Basic information - handle ABC vs IPD differences
  if (dog.caseType === 'abc') {
    lines.push(`Token: ${dog.tokenNumber || 'N/A'}`)
  } else {
    lines.push(`Name: ${dog.name || 'N/A'}`)
  }
  
  lines.push(`Age: ${dog.age || 'N/A'}`)
  lines.push(`Gender: ${dog.gender || 'N/A'}`)
  
  if (dog.identificationMark) {
    lines.push(`ID Mark: ${dog.identificationMark}`)
  }
  
  if (dog.admissionDate) {
    lines.push(`Admission: ${new Date(dog.admissionDate).toLocaleDateString()}`)
  }
  
  lines.push(`Status: ${dog.status || 'N/A'}`)
  
  if (dog.severity) {
    lines.push(`Severity: ${dog.severity}`)
  }
  
  // Contact information
  if (dog.caseType === 'abc') {
    if (dog.feederName || dog.feederContact) {
      lines.push('')
      lines.push('📞 Caretaker Info')
      if (dog.feederName) lines.push(`Name: ${dog.feederName}`)
      if (dog.feederContact) lines.push(`Contact: ${dog.feederContact}`)
    }
  } else if (dog.reporter?.name || dog.reporter?.contact) {
    lines.push('')
    lines.push('📞 Reporter Info')
    if (dog.reporter.name) lines.push(`Name: ${dog.reporter.name}`)
    if (dog.reporter.contact) lines.push(`Contact: ${dog.reporter.contact}`)
    if (dog.reporter.address) lines.push(`Address: ${dog.reporter.address}`)
  }
  
  // Location
  if (dog.pickupLocality) {
    lines.push('')
    lines.push('📍 Location')
    lines.push(dog.pickupLocality)
  }
  
  // Medical conditions
  if (dog.generalCondition && dog.generalCondition.length > 0) {
    lines.push('')
    lines.push('🏥 Conditions')
    lines.push(dog.generalCondition.join(', '))
  }
  
  // Vaccination info
  if (dog.vaccination?.known) {
    lines.push('')
    lines.push('💉 Vaccination')
    const vaccines: string[] = []
    if (dog.vaccination.rabies) vaccines.push('Rabies')
    if (dog.vaccination.nineInOne) vaccines.push('9-in-1')
    if (vaccines.length > 0) {
      lines.push(vaccines.join(', '))
    } else {
      lines.push('Known but details not specified')
    }
  }
  
  // Recent treatments
  if (dog.treatments && dog.treatments.length > 0) {
    lines.push('')
    lines.push('💊 Recent Treatments')
    // Show last 3 treatments
    const recentTreatments = dog.treatments.slice(-3)
    recentTreatments.forEach(t => {
      const dateStr = new Date(t.date).toLocaleDateString()
      lines.push(`${dateStr}: ${t.text}`)
    })
  }
  
  // Remarks/Treatment notes
  if (dog.remarks) {
    lines.push('')
    lines.push('📝 Notes')
    lines.push(dog.remarks)
  }
  
  // Photos
  if (dog.photos && dog.photos.length > 0) {
    lines.push('')
    lines.push(`📷 Photos: ${dog.photos.length} available`)
  }
  
  // Transfer information
  if (dog.transferStatus === 'moved-to-ipd') {
    lines.push('')
    lines.push('🔄 Status: Transferred to IPD')
  } else if (dog.transferStatus === 'moved-from-abc') {
    lines.push('')
    lines.push('🔄 Status: Transferred from ABC')
    if (dog.transferredFromKennel) {
      lines.push(`From Kennel: ${dog.transferredFromKennel}`)
    }
  }
  
  // Detail page link
  if (dog._id) {
    lines.push('')
    lines.push('🔗 View Full Details')
    const baseUrl = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000'
    lines.push(`${baseUrl}/dogs/${String(dog._id)}`)
  }
  
  return lines.join('\n')
}
