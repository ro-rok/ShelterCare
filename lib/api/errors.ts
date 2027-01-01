export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

export const unauthorized = () => new ApiError(401, 'UNAUTHENTICATED', 'Sign in to continue')
export const forbidden = (message = 'You do not have permission to do this') => new ApiError(403, 'FORBIDDEN', message)
export const notFound = (what = 'Record') => new ApiError(404, 'NOT_FOUND', `${what} not found`)
export const invalid = (message: string, details?: Record<string, unknown>) => new ApiError(400, 'VALIDATION', message, details)
export const conflict = (code: string, message: string, details?: Record<string, unknown>) => new ApiError(409, code, message, details)
export const unavailable = (code: string, message: string) => new ApiError(503, code, message)
