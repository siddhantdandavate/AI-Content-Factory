/**
 * Application-specific Error classes
 */

class AppError extends Error {
    constructor(code, message, statusCode = 500, retryable = false, details = null) {
        super(message);
        this.name = 'AppError';
        this.code = code;
        this.statusCode = statusCode;
        this.retryable = retryable;
        this.details = details;
        Error.captureStackTrace(this, this.constructor);
    }

    toJSON() {
        return {
            code: this.code,
            message: this.message,
            retryable: this.retryable,
            statusCode: this.statusCode,
            details: this.details
        };
    }
}

const ERROR_CODES = {
    PROJECT_NOT_FOUND: 'PROJECT_NOT_FOUND',
    INVALID_PROJECT_ID: 'INVALID_PROJECT_ID',
    INVALID_INPUT: 'INVALID_INPUT',
    MISSING_ASSET: 'MISSING_ASSET',
    INVALID_ASSET: 'INVALID_ASSET',
    ENGINE_FAILED: 'ENGINE_FAILED',
    CACHE_INVALID: 'CACHE_INVALID',
    CACHE_SIGNATURE_MISMATCH: 'CACHE_SIGNATURE_MISMATCH',
    TRANSCRIPTION_PROVIDER_UNAVAILABLE: 'TRANSCRIPTION_PROVIDER_UNAVAILABLE',
    PUBLISHING_FAILED: 'PUBLISHING_FAILED',
    AUTHENTICATION_FAILED: 'AUTHENTICATION_FAILED',
    UPLOAD_FAILED: 'UPLOAD_FAILED',
    NETWORK_ERROR: 'NETWORK_ERROR',
    VALIDATION_FAILED: 'VALIDATION_FAILED',
    CANCELLED: 'CANCELLED',
    INTERNAL_ERROR: 'INTERNAL_ERROR'
};

class ProjectNotFoundError extends AppError {
    constructor(message = 'Project not found', details = null) {
        super(ERROR_CODES.PROJECT_NOT_FOUND, message, 404, false, details);
    }
}

class InvalidInputError extends AppError {
    constructor(message = 'Invalid input provided', details = null) {
        super(ERROR_CODES.INVALID_INPUT, message, 400, false, details);
    }
}

class EngineError extends AppError {
    constructor(message = 'Engine failed', retryable = false, details = null) {
        super(ERROR_CODES.ENGINE_FAILED, message, 500, retryable, details);
    }
}

class CacheInvalidError extends AppError {
    constructor(message = 'Cache is invalid', details = null) {
        super(ERROR_CODES.CACHE_INVALID, message, 500, false, details);
    }
}

class PublishingError extends AppError {
    constructor(message = 'Publishing failed', retryable = false, details = null) {
        super(ERROR_CODES.PUBLISHING_FAILED, message, 500, retryable, details);
    }
}

module.exports = {
    AppError,
    ERROR_CODES,
    ProjectNotFoundError,
    InvalidInputError,
    EngineError,
    CacheInvalidError,
    PublishingError
};
