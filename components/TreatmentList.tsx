'use client'

import { useState, useCallback, useRef, useEffect } from 'react'
import TreatmentField from './TreatmentField'
import { TreatmentEntry } from '@/models/Dog'
import { calculateTreatmentDates, isTreatmentLocked, isDaySix } from '@/utils/treatment'

interface TreatmentListProps {
  admissionDate: Date
  releaseDate?: Date
  treatments: TreatmentEntry[]
  onTreatmentChange: (date: Date, text: string) => void
  userDesignation?: string
  transferDate?: Date
  isTransferredFromAbc?: boolean
}

export default function TreatmentList({
  admissionDate,
  releaseDate,
  treatments,
  onTreatmentChange,
  userDesignation,
  transferDate,
  isTransferredFromAbc
}: TreatmentListProps) {
  // Calculate all treatment dates from admission to release date (if released) or today
  const endDate = releaseDate ? new Date(releaseDate) : new Date()
  const treatmentDates = calculateTreatmentDates(admissionDate).filter(date => {
    date.setHours(0, 0, 0, 0)
    const end = new Date(endDate)
    end.setHours(0, 0, 0, 0)
    return date <= end
  })

  // Get treatment text for a specific date
  const getTreatmentText = (date: Date): string => {
    const dateKey = new Date(date).toISOString().split('T')[0]
    const treatment = treatments.find(t => 
      new Date(t.date).toISOString().split('T')[0] === dateKey
    )
    return treatment?.text || ''
  }

  // Handle treatment value change - just update parent state
  const handleTreatmentChange = useCallback(
    (date: Date, newValue: string) => {
      onTreatmentChange(date, newValue)
    },
    [onTreatmentChange]
  )

  return (
    <div className="space-y-4">
      <div className="mb-6">
        <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100 mb-2">
          Treatment History
        </h3>
        <p className="text-sm text-gray-600 dark:text-gray-400">
          Record daily treatments from admission date ({new Date(admissionDate).toLocaleDateString()}) {releaseDate ? `to release date (${new Date(releaseDate).toLocaleDateString()})` : 'to today'}
        </p>
      </div>

      {treatmentDates.length === 0 ? (
        <div className="rounded-md border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900 p-4">
          <p className="text-sm text-gray-600 dark:text-gray-400">
            No treatment dates available. Please check the admission date.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {treatmentDates.map((date) => {
            const dateKey = new Date(date).toISOString().split('T')[0]
            const isLocked = isTreatmentLocked(date)
            const isDay6 = isDaySix(admissionDate)
            const treatmentText = getTreatmentText(date)
            
            // Check if this date is from ABC period (before transfer)
            // But allow editing today's treatment even if it's from ABC period
            const today = new Date()
            today.setHours(0, 0, 0, 0)
            const isToday = date.getTime() === today.getTime()
            const isAbcTreatment = isTransferredFromAbc && transferDate && date < transferDate && !isToday

            return (
              <div key={dateKey}>
                {/* Transfer date separator */}
                {isTransferredFromAbc && transferDate && isAbcTreatment && dateKey === new Date(treatmentDates[treatmentDates.findIndex(d => d >= transferDate) - 1] || transferDate).toISOString().split('T')[0] && (
                  <div className="mb-4 flex items-center gap-3">
                    <div className="flex-1 h-px bg-gray-300 dark:bg-gray-700"></div>
                    <span className="text-xs font-semibold text-gray-600 dark:text-gray-400 px-2 py-1 bg-gray-100 dark:bg-gray-800 rounded">
                      Transferred to IPD on {new Date(transferDate).toLocaleDateString()}
                    </span>
                    <div className="flex-1 h-px bg-gray-300 dark:bg-gray-700"></div>
                  </div>
                )}

                <div className="relative">
                  <TreatmentField
                    date={date}
                    value={treatmentText}
                    isLocked={isLocked || (isAbcTreatment ? true : false)}
                    isDaySix={isDay6 && !isLocked}
                    onChange={(value) => handleTreatmentChange(date, value)}
                    onSave={async () => {
                      // No-op: treatments are saved with the main form
                    }}
                    userDesignation={userDesignation}
                  />
                  
                  {/* ABC treatment indicator */}
                  {isAbcTreatment && (
                    <div className="absolute top-2 right-2 text-xs font-semibold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-900/30 px-2 py-1 rounded">
                      ABC
                    </div>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {treatmentDates.length > 0 && (
        <div className="mt-6 rounded-md border border-blue-200 dark:border-blue-900 bg-blue-50 dark:bg-blue-950 p-4">
          <p className="text-sm text-blue-800 dark:text-blue-200">
            <span className="font-semibold">💡 Tip:</span> Treatment entries are saved when you click the Save button. Past dates are locked and cannot be edited.
          </p>
        </div>
      )}
    </div>
  )
}
