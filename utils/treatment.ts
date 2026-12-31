import type { DogDocument } from '@/models/Dog'
import { addDays, dayToDate, diffDays, shelterDay, today } from '@/lib/domain/calendar'

// All day arithmetic uses the shelter's calendar (Asia/Kolkata), in the browser and on the server.

/** One date (00:00Z of the shelter day) for each day from admission to today. */
export function calculateTreatmentDates(admissionDate: Date): Date[] {
  const dates: Date[] = []
  const last = today()
  for (let day = shelterDay(admissionDate); day <= last; day = addDays(day, 1)) dates.push(dayToDate(day))
  return dates
}

/** Entries before today are read-only; changing one needs an audited correction. */
export function isTreatmentLocked(treatmentDate: Date): boolean {
  return shelterDay(treatmentDate) < today()
}

/** Six days after admission: the prompt to move an ABC dog to IPD. */
export function isDaySix(admissionDate: Date): boolean {
  return diffDays(shelterDay(admissionDate), today()) === 6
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
      const dateStr = t.date ? new Date(t.date).toLocaleDateString() : 'Undated legacy entry'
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
