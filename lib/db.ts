import mongoose from 'mongoose'

const MONGODB_URI = process.env.MONGODB_URI as string

let cached = (global as any)._mongoose

if (!cached) {
  cached = (global as any)._mongoose = { conn: null as mongoose.Connection | null, promise: null as Promise<mongoose.Connection> | null }
}

export async function connectDB(): Promise<mongoose.Connection | null> {
  // If no MongoDB URI, return null to indicate mock mode
  if (!MONGODB_URI) {
    console.warn('MONGODB_URI not set - running in mock mode')
    return null
  }

  if (cached.conn) return cached.conn
  if (!cached.promise) {
    cached.promise = mongoose
      .connect(MONGODB_URI, { dbName: process.env.MONGODB_DB || 'sheltercare' })
      .then(m => m.connection)
      .catch(err => {
        console.error('MongoDB connection failed:', err)
        return null
      })
  }
  cached.conn = await cached.promise
  return cached.conn
}

export function isMockMode(): boolean {
  return !MONGODB_URI
}


