/**
 * Migration Script: Add new fields to existing Dog records
 * 
 * This script adds the following fields to all existing dog records:
 * - treatments: [] (empty array)
 * - transferStatus: 'none' (default value)
 * 
 * Requirements: 1.1, 8.5
 * 
 * Usage: node scripts/migrate-dog-fields.js
 */

const mongoose = require('mongoose')

const MONGODB_URI = process.env.MONGODB_URI
const MONGODB_DB = process.env.MONGODB_DB || 'sheltercare'

async function runMigration() {
  try {
    // Validate environment
    if (!MONGODB_URI) {
      console.error('❌ MONGODB_URI environment variable is not set')
      process.exit(1)
    }

    console.log('🔗 Connecting to MongoDB...')
    await mongoose.connect(MONGODB_URI, { dbName: MONGODB_DB })
    console.log('✅ Connected to MongoDB')

    const db = mongoose.connection.db
    const dogsCollection = db.collection('dogs')

    // Get total count of existing records
    const totalCount = await dogsCollection.countDocuments({})
    console.log(`📊 Total dog records in database: ${totalCount}`)

    if (totalCount === 0) {
      console.log('ℹ️  No records to migrate')
      await mongoose.disconnect()
      process.exit(0)
    }

    // Update all records that don't have the new fields
    console.log('🔄 Starting migration...')
    
    const result = await dogsCollection.updateMany(
      {
        // Only update records that don't have these fields set
        $or: [
          { treatments: { $exists: false } },
          { transferStatus: { $exists: false } }
        ]
      },
      {
        $set: {
          treatments: [],
          transferStatus: 'none'
        }
      }
    )

    console.log(`✅ Migration completed successfully!`)
    console.log(`   - Matched records: ${result.matchedCount}`)
    console.log(`   - Modified records: ${result.modifiedCount}`)

    // Verify migration
    console.log('\n🔍 Verifying migration...')
    
    const recordsWithoutTreatments = await dogsCollection.countDocuments({ treatments: { $exists: false } })
    const recordsWithoutTransferStatus = await dogsCollection.countDocuments({ transferStatus: { $exists: false } })
    const recordsWithDefaultTransferStatus = await dogsCollection.countDocuments({ transferStatus: 'none' })

    console.log(`   - Records without treatments field: ${recordsWithoutTreatments}`)
    console.log(`   - Records without transferStatus field: ${recordsWithoutTransferStatus}`)
    console.log(`   - Records with transferStatus = 'none': ${recordsWithDefaultTransferStatus}`)

    if (recordsWithoutTreatments === 0 && recordsWithoutTransferStatus === 0) {
      console.log('\n✅ Verification passed! All records have been migrated.')
    } else {
      console.log('\n⚠️  Warning: Some records may not have been migrated properly.')
      process.exit(1)
    }

    await mongoose.disconnect()
    console.log('\n✅ Migration script completed successfully!')
    process.exit(0)
  } catch (error) {
    console.error('❌ Migration failed:', error)
    try {
      await mongoose.disconnect()
    } catch (e) {
      // Ignore disconnect errors
    }
    process.exit(1)
  }
}

// Run the migration
runMigration()
