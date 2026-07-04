# Requirements Document

## Introduction

This document outlines the requirements for enhancing the ShelterCare dog management system with daily treatment tracking, ABC to IPD auto-transfer functionality, WhatsApp sharing capabilities, improved form fields, and dog status action buttons.

## Glossary

- **System**: The ShelterCare dog management web application
- **ABC_Form**: Animal Birth Control programme admission form
- **IPD_Form**: In-Patient Department admission form
- **OPD_Form**: Out-Patient Department admission form (shares same form as IPD)
- **Treatment_Record**: Daily text entry documenting treatment given to a dog
- **Doctor**: User with doctor designation who can approve transfers and view all data
- **Paravet**: User with paravet designation with limited permissions
- **Admin**: User with administrative privileges
- **Notification_Badge**: Visual indicator in navbar showing count of dogs with missing treatments
- **Transfer_Popup**: Modal dialog shown on day 6 for ABC dogs requiring IPD transfer
- **Linked_Record**: Bidirectional reference between ABC and IPD records for the same dog
- **Action_Button**: Button to change dog status (Release, Mark Deceased, Move to IPD)
- **Locked_Record**: A dog record that cannot be edited because it has been released, marked deceased, or transferred to IPD

## Requirements

### Requirement 1: Daily Treatment Tracking

**User Story:** As a doctor or paravet, I want to record daily treatments for each dog, so that I can maintain accurate medical records and ensure no dog misses their treatment.

#### Acceptance Criteria

1. WHEN a dog is admitted, THE System SHALL create a treatment field for the admission date
2. WHEN a new day arrives, THE System SHALL automatically create a new treatment field for that day
3. WHEN the current day passes, THE System SHALL lock the previous day's treatment field to read-only
4. WHEN a user views a dog's form, THE System SHALL display only treatment fields from admission date through current date
5. THE System SHALL NOT display treatment fields for future dates
6. WHEN a user enters treatment text, THE System SHALL save it to the database immediately
7. THE System SHALL display treatment fields in chronological order with date labels

### Requirement 2: Treatment Notifications

**User Story:** As a doctor, I want to see which dogs are missing treatment entries, so that I can ensure all dogs receive proper care.

#### Acceptance Criteria

1. WHEN any active dog has a missing treatment entry for the current day, THE System SHALL display a notification badge in the navbar
2. THE Notification_Badge SHALL show the count of dogs with missing treatments
3. WHEN a user clicks the Notification_Badge, THE System SHALL display a list of dogs with missing treatments
4. WHEN a user clicks on a dog in the notification list, THE System SHALL navigate to that dog's view form
5. THE System SHALL update the notification count in real-time when treatments are added
6. THE System SHALL only count active dogs (not released or deceased) in notifications

### Requirement 3: WhatsApp Sharing

**User Story:** As a doctor or admin, I want to share dog details via WhatsApp, so that I can communicate with caretakers and team members.

#### Acceptance Criteria

1. WHEN a user views a dog's details, THE System SHALL display a "Share" button
2. WHEN a user clicks the Share button, THE System SHALL format all dog details as text
3. THE System SHALL include dog photos, treatment history, medical details, and contact information in the formatted text
4. WHEN a user clicks "Copy to Clipboard", THE System SHALL copy the formatted text to clipboard
5. WHEN a user clicks "Share on WhatsApp", THE System SHALL open WhatsApp with pre-filled message text
6. THE System SHALL format the shared text in a readable, structured format

### Requirement 4: ABC Form GPS Location Photos

**User Story:** As a paravet, I want to upload photos of GPS pickup and drop locations, so that I can document where dogs were collected and returned.

#### Acceptance Criteria

1. THE ABC_Form SHALL include a "GPS Pickup Location Photo" upload field
2. THE ABC_Form SHALL include a "GPS Drop Location Photo" upload field
3. WHEN a user uploads a GPS location photo, THE System SHALL store it using Cloudinary
4. THE System SHALL display uploaded GPS location photos as thumbnails in the form
5. THE GPS_Drop_Location_Photo field SHALL be optional until dog is marked as released

### Requirement 5: ABC Form Pickup and Drop Fields

**User Story:** As a paravet, I want to record who picked up and dropped back each dog, so that I can track transportation logistics.

#### Acceptance Criteria

1. THE ABC_Form SHALL include a "Pickup By" text field
2. THE "Pickup By" field SHALL be mandatory for form submission
3. THE ABC_Form SHALL include a "Drop Back By" text field
4. THE "Drop Back By" field SHALL be disabled until dog status is changed to released
5. WHEN dog status changes to released, THE System SHALL enable the "Drop Back By" field

### Requirement 6: ABC Form Microchip Number

**User Story:** As a doctor, I want to record microchip numbers for microchipped dogs, so that I can maintain identification records.

#### Acceptance Criteria

1. WHEN "Microchipped" is set to "Yes" in ABC_Form, THE System SHALL display a "Microchip Number" text field
2. WHEN "Microchipped" is set to "No" or unselected, THE System SHALL hide the "Microchip Number" field
3. THE "Microchip Number" field SHALL be optional (not mandatory)
4. THE System SHALL save the microchip number to the database when provided

### Requirement 7: ABC Form Field Removals

**User Story:** As a system administrator, I want to remove unnecessary fields from the ABC form, so that the form is streamlined and relevant.

#### Acceptance Criteria

1. THE ABC_Form SHALL NOT display the "Ear Notching" checkbox
2. THE ABC_Form SHALL NOT display the "Last Feeding Before Surgery" field
3. THE System SHALL maintain backward compatibility for existing records with these fields

### Requirement 8: ABC to IPD Auto-Transfer on Day 6

**User Story:** As a doctor, I want ABC dogs that stay longer than 6 days to be automatically transferred to IPD, so that I can properly manage dogs requiring extended care.

#### Acceptance Criteria

1. WHEN an ABC dog reaches day 6 since admission, THE System SHALL display the day 6 treatment field in red color
2. WHEN an ABC dog reaches day 6 since admission, THE System SHALL display a Transfer_Popup to doctors
3. THE Transfer_Popup SHALL ask the doctor to confirm severity level before transfer
4. WHEN doctor confirms transfer, THE System SHALL create a new IPD record with data from the ABC record
5. THE System SHALL link the ABC record and IPD record bidirectionally
6. THE System SHALL set ABC record status to "Moved to IPD"
7. THE System SHALL set IPD record status to "Moved from ABC"
8. THE System SHALL copy all compatible fields from ABC to IPD during transfer
9. THE System SHALL NOT delete the original ABC record

### Requirement 9: ABC to IPD Field Mapping

**User Story:** As a system administrator, I want ABC data to be correctly mapped to IPD fields during transfer, so that no information is lost.

#### Acceptance Criteria

1. WHEN transferring ABC to IPD, THE System SHALL map tokenNumber to IPD name field
2. WHEN transferring ABC to IPD, THE System SHALL map feederName to reporter.name
3. WHEN transferring ABC to IPD, THE System SHALL map feederContact to reporter.contact
4. WHEN transferring ABC to IPD, THE System SHALL store kennelCluster in a new IPD field "transferredFromKennel"
5. WHEN transferring ABC to IPD, THE System SHALL store pickupCabDriver in IPD form
6. THE IPD_Form SHALL include a "Pickup Cab Driver" field for transferred dogs
7. THE IPD_Form SHALL include a "Transferred From Kennel" field visible only for transferred dogs
8. THE System SHALL copy photos, treatment history, medical records, and all other compatible fields

### Requirement 10: Linked Record Navigation

**User Story:** As a doctor, I want to navigate between linked ABC and IPD records, so that I can view the complete history of a dog.

#### Acceptance Criteria

1. WHEN viewing an ABC record that was transferred to IPD, THE System SHALL display a "View IPD Record" button
2. WHEN viewing an IPD record that was transferred from ABC, THE System SHALL display a "View ABC Record" button
3. WHEN a user clicks the linked record button, THE System SHALL navigate to the linked record's view form
4. THE System SHALL display the link status prominently in both forms

### Requirement 11: Dashboard Dog Counts

**User Story:** As a doctor or admin, I want to see counts of active dogs by type, so that I can quickly assess current capacity and workload.

#### Acceptance Criteria

1. THE System SHALL display a count of total active IPD/OPD dogs on the dashboard
2. THE System SHALL display a count of total active ABC dogs on the dashboard
3. WHEN a user clicks on the IPD/OPD count, THE System SHALL filter the dog list to show only active IPD/OPD dogs
4. WHEN a user clicks on the ABC count, THE System SHALL filter the dog list to show only active ABC dogs
5. THE System SHALL update counts in real-time when dog statuses change
6. THE System SHALL only count dogs with status "active" (not released or deceased)

### Requirement 12: Remarks to Treatment Field Rename

**User Story:** As a user, I want the "Remarks" field to be labeled as "Treatment" in both forms, so that the field name accurately reflects its purpose.

#### Acceptance Criteria

1. THE ABC_Form SHALL display "Treatment" instead of "Remarks" as the field label
2. THE IPD_Form SHALL display "Treatment" instead of "Remarks" as the field label
3. THE System SHALL maintain the same database field name for backward compatibility
4. THE System SHALL maintain the same permission restrictions (paravet cannot edit)


### Requirement 13: Dog Status Action Buttons

**User Story:** As a doctor, I want to change a dog's status using action buttons on the detail page, so that I can quickly mark dogs as released, deceased, or transferred to IPD.

#### Acceptance Criteria

1. WHEN viewing a dog detail page, THE System SHALL display action buttons in a prominent location
2. THE System SHALL display a "Release" button for active dogs
3. THE System SHALL display a "Mark Deceased" button for active dogs
4. FOR ABC dogs, THE System SHALL display a "Move to IPD" button for active dogs
5. FOR IPD dogs, THE System SHALL NOT display the "Move to IPD" button
6. WHEN a user clicks "Release", THE System SHALL set the dog status to "released" and set releaseDate to today
7. WHEN a user clicks "Mark Deceased", THE System SHALL display a modal to enter the cause of death
8. WHEN a user confirms "Mark Deceased", THE System SHALL set the dog status to "deceased" and save the cause
9. WHEN a user clicks "Move to IPD" (ABC dogs only), THE System SHALL display a modal to select severity level
10. WHEN a user confirms "Move to IPD", THE System SHALL create a new IPD record and link it to the ABC record
11. AFTER any status change, THE System SHALL disable all form fields and display a locked banner
12. THE System SHALL display the action buttons above the form content for easy visibility

### Requirement 14: Record Locking After Status Change

**User Story:** As a system administrator, I want to prevent modifications to dogs that have been released, marked deceased, or transferred, so that historical records remain accurate and unmodified.

#### Acceptance Criteria

1. WHEN a dog status is changed to "released", THE System SHALL lock all form fields
2. WHEN a dog status is changed to "deceased", THE System SHALL lock all form fields
3. WHEN a dog status is changed to "moved-to-ipd" (transferred), THE System SHALL lock all form fields
4. WHEN a record is locked, THE System SHALL display a prominent "Record Locked" banner
5. WHEN a record is locked, THE System SHALL disable the Save button
6. WHEN a record is locked, THE System SHALL disable all input fields and buttons
7. WHEN a record is locked, THE System SHALL prevent treatment entries from being added
8. THE System SHALL allow viewing of all data even when locked
9. THE System SHALL display the reason for locking in the banner message

### Requirement 15: ABC to IPD Transfer with Move Button

**User Story:** As a doctor, I want to manually transfer ABC dogs to IPD using an action button, so that I can control when dogs are transferred based on clinical judgment.

#### Acceptance Criteria

1. WHEN a doctor clicks "Move to IPD" on an ABC dog, THE System SHALL display a modal dialog
2. THE Modal SHALL ask the doctor to select a severity level (Low, Moderate, High)
3. WHEN the doctor confirms, THE System SHALL create a new IPD record with the ABC dog's data
4. THE System SHALL set the new IPD record's admissionDate to today
5. THE System SHALL copy all treatment records from ABC to IPD
6. THE System SHALL set the ABC record's transferStatus to "moved-to-ipd"
7. THE System SHALL set the IPD record's transferStatus to "moved-from-abc"
8. THE System SHALL create a bidirectional link between ABC and IPD records
9. THE System SHALL display "View IPD Record" button in the ABC form after transfer
10. THE System SHALL display "View ABC Record" button in the IPD form after transfer
11. THE System SHALL lock the ABC record after successful transfer
12. THE System SHALL allow new treatments to be added only in the IPD record

### Requirement 16: Treatment History Visibility After Transfer

**User Story:** As a doctor, I want to see all treatment history from ABC in the IPD record, so that I have complete medical history for the dog.

#### Acceptance Criteria

1. WHEN viewing an IPD record transferred from ABC, THE System SHALL display all treatments from the ABC period
2. THE System SHALL display ABC treatments as read-only (locked)
3. THE System SHALL display a visual separator between ABC treatments and IPD treatments
4. THE System SHALL allow new treatments to be added only for IPD dates
5. THE System SHALL display the transfer date prominently in the treatment history
6. THE System SHALL show which treatments were from ABC and which are from IPD

