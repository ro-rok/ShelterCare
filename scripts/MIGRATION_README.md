# Database Migration: Add New Fields to Dog Records

## Overview

This migration script adds new fields to all existing dog records in the MongoDB database to support the ShelterCare enhancements feature.

## Fields Added

The migration adds the following fields to each dog record:

- **treatments**: Empty array `[]` - Used to store daily treatment entries
- **transferStatus**: String value `'none'` - Tracks transfer status between ABC and IPD records

## Requirements

- Requirements 1.1: Daily Treatment Tracking
- Requirements 8.5: ABC to IPD Auto-Transfer on Day 6

## Prerequisites

Before running the migration, ensure:

1. MongoDB is running and accessible
2. Environment variables are set:
   - `MONGODB_URI`: Connection string to MongoDB (e.g., `mongodb://localhost:27017`)
   - `MONGODB_DB`: Database name (default: `sheltercare`)

## Running the Migration

### Option 1: Using npm script (Recommended)

```bash
npm run migrate:dog-fields
```

### Option 2: Direct Node execution

```bash
node scripts/migrate-dog-fields.js
```

### Option 3: With environment variables

```bash
MONGODB_URI="mongodb://localhost:27017" MONGODB_DB="sheltercare" node scripts/migrate-dog-fields.js
```

## What the Migration Does

1. **Connects to MongoDB** using the provided connection string
2. **Counts existing records** to show progress
3. **Updates all records** that are missing the new fields:
   - Sets `treatments` to an empty array `[]`
   - Sets `transferStatus` to `'none'`
4. **Verifies the migration** by checking:
   - No records are missing the `treatments` field
   - No records are missing the `transferStatus` field
   - All records have `transferStatus` set to `'none'`
5. **Reports results** with matched and modified record counts

## Output Example

```
🔗 Connecting to MongoDB...
✅ Connected to MongoDB
📊 Total dog records in database: 42
🔄 Starting migration...
✅ Migration completed successfully!
   - Matched records: 42
   - Modified records: 42

🔍 Verifying migration...
   - Records without treatments field: 0
   - Records without transferStatus field: 0
   - Records with transferStatus = 'none': 42

✅ Verification passed! All records have been migrated.

✅ Migration script completed successfully!
```

## Rollback

If you need to rollback the migration, you can use MongoDB directly:

```javascript
// In MongoDB shell or MongoDB Compass
db.dogs.updateMany(
  {},
  {
    $unset: {
      treatments: "",
      transferStatus: ""
    }
  }
)
```

## Safety Features

- **Idempotent**: The migration can be run multiple times safely. It only updates records that are missing the fields.
- **Verification**: The script verifies that all records were updated correctly before completing.
- **Error Handling**: If any errors occur, the script exits with a non-zero status code.
- **Logging**: Detailed logging shows progress and results.

## Troubleshooting

### Connection Failed

**Error**: `MONGODB_URI environment variable is not set`

**Solution**: Set the `MONGODB_URI` environment variable before running the script.

```bash
export MONGODB_URI="mongodb://localhost:27017"
npm run migrate:dog-fields
```

### No Records Updated

**Possible Causes**:
- All records already have the new fields
- Database connection failed silently
- Wrong database name

**Solution**: Check the output for connection status and verify the database name.

### Verification Failed

**Error**: `Warning: Some records may not have been migrated properly.`

**Solution**: 
1. Check MongoDB connection
2. Verify database permissions
3. Run the migration again

## Production Deployment

For production deployment:

1. **Backup the database** before running the migration
2. **Test on a staging environment** first
3. **Run during low-traffic hours** to minimize impact
4. **Monitor the migration** for any errors
5. **Verify results** after completion

## Files

- `scripts/migrate-dog-fields.js` - Main migration script (Node.js)
- `scripts/migrate-dog-fields.ts` - TypeScript version (for reference)
- `scripts/MIGRATION_README.md` - This file

## Support

If you encounter issues:

1. Check the error message in the console output
2. Verify MongoDB connection and credentials
3. Ensure the database has write permissions
4. Check the troubleshooting section above
5. Review the migration script code for details
