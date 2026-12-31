// Which case fields each operation may set. Client-safe: no server imports.
// Anything not listed here (status, transfer linkage, treatments, actors, versions,
// audit timestamps, archive metadata) is controlled by the server.

export const LOGISTICS_FIELDS = [
  'pickupLocality', 'reporter', 'feederName', 'feederContact', 'pickupCabDriver', 'kennelCluster',
  'pickupBy', 'dropBackBy', 'gpsPickupLocationPhoto', 'gpsDropLocationPhoto',
  'lastFeedingTime', 'lastDripTime', 'photos', 'prescriptionImages',
] as const

export const PROFILE_FIELDS = [
  'name', 'tokenNumber', 'age', 'gender', 'identificationMark', 'microchipped', 'microchipNumber',
] as const

export const CLINICAL_FIELDS = [
  'vaccination', 'vaccinationDate', 'health', 'generalCondition', 'severity', 'remarks', 'bloodTest',
  'surgeryTime', 'prescription', 'prescriptionPdfs', 'remarksPending', 'earNotching',
] as const

/** Ordinary updates by a doctor on an open case. */
export const UPDATE_FIELDS = [...PROFILE_FIELDS, ...LOGISTICS_FIELDS, ...CLINICAL_FIELDS] as const

/** Fields settable only when the case is admitted (changed later only by audited correction). */
export const ADMISSION_ONLY_FIELDS = ['caseType', 'admissionDate', 'abcCase'] as const
export const CREATE_FIELDS = [...UPDATE_FIELDS, ...ADMISSION_ONLY_FIELDS] as const

/** Ordinary updates by a paravet on an open case. */
/** Ordinary demographic corrections a paravet may make after admission. */
export const PARAVET_DEMOGRAPHIC_FIELDS: readonly string[] = ['name', 'age', 'gender', 'identificationMark']

export const PARAVET_UPDATE_FIELDS: readonly string[] = [...LOGISTICS_FIELDS, ...PARAVET_DEMOGRAPHIC_FIELDS]

/** Paravets may add to these lists but never remove from them. */
export const PARAVET_APPEND_ONLY_FIELDS: readonly string[] = ['photos', 'prescriptionImages']

/** Clinical decisions a paravet cannot make while admitting a case. */
export const PARAVET_RESTRICTED_AT_ADMISSION: readonly string[] = [
  'remarks', 'prescription', 'prescriptionPdfs', 'surgeryTime', 'vaccinationDate', 'dropBackBy',
]

/** Contact details: audit events record that they changed, not the values. */
export const PERSONAL_DATA_FIELDS: readonly string[] = ['reporter', 'feederName', 'feederContact']
