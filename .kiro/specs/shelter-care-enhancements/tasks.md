# Implementation Plan: ShelterCare Enhancements

## Overview

This implementation plan breaks down the ShelterCare enhancements into discrete coding tasks. Each task builds on previous work to incrementally add daily treatment tracking, ABC to IPD auto-transfer, WhatsApp sharing, form enhancements, and dashboard statistics.

## Tasks

- [x] 1. Update Dog Model with new fields
  - Add `treatments` array field with TreatmentEntry schema
  - Add `gpsPickupLocationPhoto` and `gpsDropLocationPhoto` string fields
  - Add `pickupBy` and `dropBackBy` string fields
  - Add `microchipNumber` string field
  - Add `transferredFromKennel` string field
  - Add `transferLink` object field with TransferLink schema
  - Add `transferStatus` enum field ('none', 'moved-to-ipd', 'moved-from-abc')
  - Create TreatmentEntry schema with date, text, enteredBy, enteredAt
  - Create TransferLink schema with linkedRecordId, transferDate, transferredBy, direction
  - Add indexes for admissionDate, status, and treatments.date
  - _Requirements: 1.6, 4.1, 5.1, 6.4, 8.5, 9.4, 9.5_

- [x] 2. Create utility functions for treatment date logic
  - [x] 2.1 Implement `calculateTreatmentDates` function
    - Calculate date range from admission date to current date
    - Return array of Date objects
    - Handle timezone normalization (set to midnight)
    - _Requirements: 1.1, 1.2, 1.4_
  
  - [x] 2.2 Implement `isTreatmentLocked` function
    - Compare treatment date with current date
    - Return true if treatment date is before today
    - Handle timezone normalization
    - _Requirements: 1.3_
  
  - [x] 2.3 Implement `isDaySix` function
    - Calculate days difference between admission and current date
    - Return true if exactly 6 days have passed
    - Handle timezone and edge cases
    - _Requirements: 8.1_
  
  - [x] 2.4 Implement `mapAbcToIpd` function
    - Map tokenNumber to name field
    - Map feederName/feederContact to reporter object
    - Copy all compatible fields (photos, vaccination, conditions, etc.)
    - Set transferredFromKennel and pickupCabDriver
    - Create transfer link with bidirectional reference
    - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.5, 9.8_
  
  - [x] 2.5 Implement `formatDogForWhatsApp` function
    - Format dog details as readable text
    - Include photos, treatments, medical info, contacts
    - Handle ABC vs IPD differences
    - Return formatted string
    - _Requirements: 3.2, 3.3_

- [x] 3. Create API endpoint for treatment management
  - [x] 3.1 Create POST /api/dogs/[id]/treatments route
    - Accept date and text in request body
    - Validate date is not in future
    - Validate date is not locked (past date)
    - Find or create treatment entry for the date
    - Update treatment text and metadata
    - Return updated treatment entry
    - _Requirements: 1.6, 1.7_
  
  - [x] 3.2 Add error handling for treatment endpoint
    - Handle missing date (400 error)
    - Handle future date (400 error)
    - Handle locked date (403 error)
    - Handle empty text (400 error)
    - Handle dog not found (404 error)
    - _Requirements: 1.6_

- [x] 4. Create API endpoint for pending treatment notifications
  - [x] 4.1 Create GET /api/dogs/pending-treatments route
    - Query all active dogs (status = 'active')
    - Calculate missing treatment dates for each dog
    - Filter dogs with missing treatments for current date
    - Return count and dog list with missing dates
    - _Requirements: 2.1, 2.6_
  
  - [x] 4.2 Optimize query with proper indexes
    - Use compound index on status and admissionDate
    - Limit fields returned to reduce payload
    - _Requirements: 2.1_

- [ ] 5. Create API endpoint for ABC to IPD transfer
  - [x] 5.1 Create POST /api/dogs/[id]/transfer-to-ipd route
    - Validate dog is ABC type
    - Validate dog is on day 6
    - Validate dog not already transferred
    - Accept severity in request body
    - Use mapAbcToIpd to create IPD data
    - Create new IPD dog record
    - Update ABC record with transfer link and status
    - Update IPD record with transfer link and status
    - Use MongoDB transaction for atomicity
    - Return both ABC and IPD records
    - _Requirements: 8.3, 8.4, 8.5, 8.6, 8.7, 9.1-9.8_
  
  - [x] 5.2 Add error handling for transfer endpoint
    - Handle not day 6 (400 error)
    - Handle already transferred (409 error)
    - Handle invalid severity (400 error)
    - Handle missing ABC data (400 error)
    - Rollback transaction on failure
    - _Requirements: 8.3_

- [x] 6. Create API endpoint for dashboard statistics
  - [x] 6.1 Create GET /api/dogs/stats route
    - Count active IPD/OPD dogs (caseType = 'ipd-opd', status = 'active')
    - Count active ABC dogs (caseType = 'abc', status = 'active')
    - Return both counts
    - _Requirements: 11.1, 11.2, 11.6_
  
  - [x] 6.2 Add caching for stats endpoint
    - Cache results for 1 minute
    - Invalidate on dog status changes
    - _Requirements: 11.5_

- [x] 7. Create TreatmentField component
  - Create React component with date, value, isLocked, isDaySix props
  - Render date label in readable format
  - Render text input field
  - Disable input if isLocked is true
  - Apply red styling if isDaySix is true
  - Handle onChange event
  - Show save indicator on change
  - _Requirements: 1.3, 1.7, 8.1_

- [x] 8. Create TreatmentList component
  - [x] 8.1 Implement TreatmentList component
    - Accept admissionDate, treatments, onTreatmentUpdate props
    - Use calculateTreatmentDates to get date range
    - Render TreatmentField for each date
    - Pass locked state using isTreatmentLocked
    - Pass day 6 state using isDaySix
    - Handle treatment updates via API call
    - Show loading state during save
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.7, 8.1_
  
  - [x] 8.2 Add debouncing for treatment saves
    - Debounce API calls by 500ms
    - Show pending indicator during debounce
    - _Requirements: 1.6_

- [x] 9. Create NotificationBadge component
  - [x] 9.1 Implement NotificationBadge component
    - Fetch pending treatments count from API
    - Display badge with count in navbar
    - Show dropdown on badge click
    - Render list of dogs with missing treatments
    - Make each dog item clickable
    - Navigate to dog view form on click
    - _Requirements: 2.1, 2.2, 2.3, 2.4_
  
  - [x] 9.2 Add real-time updates to notification badge
    - Poll API every 30 seconds for count updates
    - Update badge count without full page reload
    - _Requirements: 2.5_

- [x] 10. Create TransferPopup component
  - Create modal dialog component
  - Display warning message about day 6 transfer
  - Show severity dropdown (Low, Moderate, High)
  - Add Confirm and Cancel buttons
  - Call transfer API on confirm
  - Show loading state during transfer
  - Close modal on success or cancel
  - Show error message on failure
  - _Requirements: 8.2, 8.3_

- [x] 11. Create ShareDialog component
  - [x] 11.1 Implement ShareDialog component
    - Accept dog data as prop
    - Use formatDogForWhatsApp to format text
    - Display formatted text in modal
    - Add "Copy to Clipboard" button
    - Add "Share on WhatsApp" button
    - _Requirements: 3.1, 3.2, 3.3_
  
  - [x] 11.2 Implement clipboard functionality
    - Use navigator.clipboard.writeText API
    - Show success toast on copy
    - Handle clipboard API unavailable (fallback message)
    - _Requirements: 3.4_
  
  - [x] 11.3 Implement WhatsApp share functionality
    - Generate WhatsApp URL with pre-filled text
    - Open URL in new window
    - Handle URL encoding properly
    - _Requirements: 3.5_

- [x] 12. Create DashboardStats component
  - Fetch stats from API
  - Display IPD/OPD count in clickable card
  - Display ABC count in clickable card
  - Handle click to filter dog list
  - Update counts in real-time
  - Show loading state while fetching
  - _Requirements: 11.1, 11.2, 11.3, 11.4, 11.5_

- [x] 13. Update ABC Form with new fields
  - [x] 13.1 Add GPS location photo fields
    - Add "GPS Pickup Location Photo" upload field
    - Add "GPS Drop Location Photo" upload field
    - Use existing UploadButton component
    - Display uploaded photos as thumbnails
    - Save URLs to gpsPickupLocationPhoto and gpsDropLocationPhoto
    - _Requirements: 4.1, 4.2, 4.3, 4.4_
  
  - [x] 13.2 Add pickup and drop fields
    - Add "Pickup By" text field (required)
    - Add "Drop Back By" text field (disabled initially)
    - Enable "Drop Back By" when status is 'released'
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5_
  
  - [x] 13.3 Add conditional microchip number field
    - Show "Microchip Number" field only when microchipped = true
    - Hide field when microchipped = false or undefined
    - Make field optional (not required)
    - _Requirements: 6.1, 6.2, 6.3, 6.4_
  
  - [x] 13.4 Remove unnecessary fields
    - Remove "Ear Notching" checkbox and related code
    - Remove "Last Feeding Before Surgery" field and related code
    - Keep database fields for backward compatibility
    - _Requirements: 7.1, 7.2, 7.3_
  
  - [x] 13.5 Rename Remarks to Treatment
    - Change label from "Remarks" to "Treatment"
    - Keep same database field name
    - Maintain permission restrictions (paravet cannot edit)
    - _Requirements: 12.1, 12.3, 12.4_

- [x] 14. Update IPD Form with new fields
  - [x] 14.1 Add pickup cab driver field
    - Add "Pickup Cab Driver" text field
    - Show for all IPD dogs
    - _Requirements: 9.6_
  
  - [x] 14.2 Add transferred from kennel field
    - Add "Transferred From Kennel" read-only field
    - Show only when transferStatus = 'moved-from-abc'
    - Display kennelCluster value from ABC record
    - _Requirements: 9.4, 9.7_
  
  - [x] 14.3 Rename Remarks to Treatment
    - Change label from "Remarks" to "Treatment"
    - Keep same database field name
    - Maintain permission restrictions (paravet cannot edit)
    - _Requirements: 12.2, 12.3, 12.4_

- [x] 15. Integrate TreatmentList into dog view forms
  - [x] 15.1 Add TreatmentList to ABC form view
    - Import TreatmentList component
    - Pass admissionDate and treatments props
    - Implement onTreatmentUpdate handler
    - Position below existing form fields
    - _Requirements: 1.1, 1.2, 1.7_
  
  - [x] 15.2 Add TreatmentList to IPD form view
    - Import TreatmentList component
    - Pass admissionDate and treatments props
    - Implement onTreatmentUpdate handler
    - Position below existing form fields
    - _Requirements: 1.1, 1.2, 1.7_

- [x] 16. Add transfer popup trigger to ABC form
  - Check if dog is on day 6 using isDaySix function
  - Show TransferPopup when day 6 is detected
  - Only show to doctors (check user designation)
  - Handle transfer confirmation
  - Refresh dog data after successful transfer
  - Show success message
  - _Requirements: 8.1, 8.2, 8.3_

- [x] 17. Add linked record navigation
  - [x] 17.1 Add "View IPD Record" button to ABC form
    - Show button when transferStatus = 'moved-to-ipd'
    - Display prominently near top of form
    - Navigate to IPD record on click using transferLink.linkedRecordId
    - _Requirements: 10.1, 10.3, 10.4_
  
  - [x] 17.2 Add "View ABC Record" button to IPD form
    - Show button when transferStatus = 'moved-from-abc'
    - Display prominently near top of form
    - Navigate to ABC record on click using transferLink.linkedRecordId
    - _Requirements: 10.2, 10.3, 10.4_

- [x] 18. Add share functionality to dog view forms
  - [x] 18.1 Add Share button to ABC form view
    - Add "Share" button near top of form
    - Open ShareDialog on click
    - Pass dog data to dialog
    - _Requirements: 3.1_
  
  - [x] 18.2 Add Share button to IPD form view
    - Add "Share" button near top of form
    - Open ShareDialog on click
    - Pass dog data to dialog
    - _Requirements: 3.1_

- [x] 19. Integrate NotificationBadge into navbar
  - Import NotificationBadge component into Header/Navbar
  - Position badge near user menu or notifications area
  - Ensure badge is visible on all pages
  - Handle navigation to dog view from badge dropdown
  - _Requirements: 2.1, 2.2, 2.3, 2.4_

- [x] 20. Add DashboardStats to dashboard page
  - Import DashboardStats component
  - Position at top of dashboard
  - Implement filter handlers to update dog list
  - Connect to existing dog list filtering logic
  - _Requirements: 11.1, 11.2, 11.3, 11.4_

- [x] 21. Update dog list filtering logic
  - Add filter by caseType ('abc' or 'ipd-opd')
  - Update query parameters when dashboard stats clicked
  - Apply filters to dog list display
  - Show active filter indicator
  - _Requirements: 11.3, 11.4_

- [x] 22. Add transfer status indicators
  - [x] 22.1 Show "Moved to IPD" badge in ABC dog list
    - Display badge when transferStatus = 'moved-to-ipd'
    - Style with distinct color
    - _Requirements: 8.6_
  
  - [x] 22.2 Show "Moved from ABC" badge in IPD dog list
    - Display badge when transferStatus = 'moved-from-abc'
    - Style with distinct color
    - _Requirements: 8.7_

- [x] 23. Database migration for existing records
  - Create migration script to add new fields to existing dogs
  - Set default values: treatments = [], transferStatus = 'none'
  - Run migration on production database
  - Verify all records updated successfully
  - _Requirements: 1.1, 8.5_

- [x] 24. Final integration and polish
  - Verify all components work together
  - Test complete user flows (admit → treat → transfer → share)
  - Ensure responsive design on mobile devices
  - Add loading states where missing
  - Add error boundaries for component failures
  - Verify permission checks work correctly
  - _Requirements: All_

## Notes

- All testing will be done manually by the user
- Each task builds incrementally on previous tasks
- Tasks reference specific requirements for traceability
- Focus on core functionality without automated tests
- Ensure backward compatibility with existing data
