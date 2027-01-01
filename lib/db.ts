import mongoose from 'mongoose'
import { unavailable } from './api/errors'

type Cache = { promise: Promise<typeof mongoose> | null }
const store = globalThis as unknown as { _shelterMongoose?: Cache }
const cache: Cache = (store._shelterMongoose ??= { promise: null })

/**
 * Connects or throws. There is no fallback data: a database failure is reported as a
 * failure. MongoDB must be a replica set (Atlas is) because writes use transactions.
 */
export async function connectDB(): Promise<typeof mongoose> {
  const uri = process.env.MONGODB_URI
  if (!uri) throw unavailable('DATABASE_UNAVAILABLE', 'The database is not configured')

  cache.promise ??= mongoose
    .connect(uri, { dbName: process.env.MONGODB_DB || 'sheltercare', serverSelectionTimeoutMS: 5000, maxPoolSize: 10 })
    .catch((error: Error) => {
      cache.promise = null // retry on the next request
      console.error('MongoDB connection failed:', error.name) // the message can contain the URI
      throw unavailable('DATABASE_UNAVAILABLE', 'The database is unavailable')
    })
  return cache.promise
}
