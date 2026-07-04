// Shared stats cache - separate from route file to avoid Next.js export restrictions

let cache: {
  data: {
    ipdOpdActive: number
    abcActive: number
    totalActive: number
    total: number
    severe: number
    recovered: number
    abcSuccess: number
    debug?: any
  } | null
  timestamp: number
} = {
  data: null,
  timestamp: 0
}

export const CACHE_DURATION = 10 * 1000 // 10 seconds

export function getStatsCache() {
  return cache
}

export function setStatsCache(data: typeof cache.data) {
  cache.data = data
  cache.timestamp = Date.now()
}

export function invalidateStatsCache() {
  cache.data = null
  cache.timestamp = 0
}
