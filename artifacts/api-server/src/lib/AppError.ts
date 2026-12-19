/**
 * Centralized Application Error Classes for IPO Mint
 */

export type AppErrorCode =
  | "VALIDATION_ERROR"
  | "EXTERNAL_SOURCE_ERROR"
  | "DATABASE_ERROR"
  | "NETWORK_ERROR"
  | "TIMEOUT_ERROR"
  | "RATE_LIMIT_ERROR"
  | "PARSE_ERROR"
  | "IDENTITY_CONFLICT_ERROR"
  | "NOT_FOUND_ERROR"
  | "AUTHENTICATION_ERROR"
  | "CONFIGURATION_ERROR"
  | "INTERNAL_SERVER_ERROR";

export class AppError extends Error {
  public readonly code: AppErrorCode;
  public readonly statusCode: number;
  public readonly details?: any;
  public readonly isOperational: boolean;

  constructor(
    message: string,
    code: AppErrorCode = "INTERNAL_SERVER_ERROR",
    statusCode: number = 500,
    details?: any,
    isOperational: boolean = true
  ) {
    super(message);
    this.name = this.constructor.name;
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
    this.isOperational = isOperational;
    Error.captureStackTrace(this, this.constructor);
  }
}

export class ValidationError extends AppError {
  constructor(message: string, details?: any) {
    super(message, "VALIDATION_ERROR", 400, details);
  }
}

export class NotFoundError extends AppError {
  constructor(message: string, details?: any) {
    super(message, "NOT_FOUND_ERROR", 404, details);
  }
}

export class AuthenticationError extends AppError {
  constructor(message: string = "Unauthorized", details?: any) {
    super(message, "AUTHENTICATION_ERROR", 401, details);
  }
}

export class RateLimitError extends AppError {
  constructor(message: string = "Rate limit exceeded", details?: any) {
    super(message, "RATE_LIMIT_ERROR", 429, details);
  }
}

export class ExternalSourceError extends AppError {
  constructor(message: string, details?: any) {
    super(message, "EXTERNAL_SOURCE_ERROR", 502, details);
  }
}

export class DatabaseError extends AppError {
  constructor(message: string, details?: any) {
    super(message, "DATABASE_ERROR", 500, details);
  }
}

export class NetworkError extends AppError {
  constructor(message: string, details?: any) {
    super(message, "NETWORK_ERROR", 503, details);
  }
}

export class TimeoutError extends AppError {
  constructor(message: string = "Operation timed out", details?: any) {
    super(message, "TIMEOUT_ERROR", 504, details);
  }
}

export class ParseError extends AppError {
  constructor(message: string, details?: any) {
    super(message, "PARSE_ERROR", 422, details);
  }
}

export class ConfigurationError extends AppError {
  constructor(message: string, details?: any) {
    super(message, "CONFIGURATION_ERROR", 500, details, false);
  }
}
