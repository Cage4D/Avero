/**
 * The rate-limit store could not answer (error or timeout). The rate-limit
 * guard turns it into fail open or fail closed per the route's policy (S-19).
 */
export class RateLimitStoreUnavailableError extends Error {
    /** The underlying failure, for the log line. */
    readonly reason: string;

    constructor(cause: unknown) {
        super('Rate-limit store unavailable', { cause });
        this.name = RateLimitStoreUnavailableError.name;
        this.reason = cause instanceof Error ? cause.message : String(cause);
    }
}
