/** Errors that are safe to show to the signed-in user. */
export class AppError extends Error {
  readonly status: number
  readonly fieldErrors?: Record<string, string>

  constructor(status: number, message: string, fieldErrors?: Record<string, string>) {
    super(message)
    this.name = 'AppError'
    this.status = status
    this.fieldErrors = fieldErrors
  }
}

export const invalid = (message: string, fieldErrors?: Record<string, string>) => new AppError(422, message, fieldErrors)
export const conflict = (message: string) => new AppError(409, message)
export const notFound = (what: string) => new AppError(404, `${what} not found.`)
export const forbidden = () => new AppError(403, 'You do not have permission for this action.')
export const unauthorized = (message = 'Your session has expired. Please sign in again.') => new AppError(401, message)
