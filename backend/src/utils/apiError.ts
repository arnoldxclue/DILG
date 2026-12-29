export class ApiError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(statusCode: number, message: string, code = "INTERNAL_ERROR", details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    Object.setPrototypeOf(this, ApiError.prototype);
  }
}

export function badRequest(message: string, details?: unknown): ApiError {
  return new ApiError(400, message, "BAD_REQUEST", details);
}

export function unauthorized(message = "Authentication required"): ApiError {
  return new ApiError(401, message, "UNAUTHORIZED");
}

export function forbidden(message = "You do not have permission to perform this action"): ApiError {
  return new ApiError(403, message, "FORBIDDEN");
}

export function notFoundError(message = "Resource not found"): ApiError {
  return new ApiError(404, message, "NOT_FOUND");
}

export function conflict(message: string, details?: unknown): ApiError {
  return new ApiError(409, message, "CONFLICT", details);
}
