/** Object storage refused or could not be reached; services map it to SERVICE_UNAVAILABLE. */
export class StorageError extends Error {
    constructor(message: string, options?: { cause?: unknown }) {
        super(message, options);
        this.name = 'StorageError';
    }
}
