/** A `YYYY-MM-DD` calendar date as a UTC-midnight Date, or null if it is not a real day. */
export function parseIsoDate(value: string): Date | null {
    const date = new Date(`${value}T00:00:00.000Z`);
    if (Number.isNaN(date.getTime())) return null;
    // Rejects rollovers such as 2027-02-30 → 2027-03-02.
    return date.toISOString().slice(0, 10) === value ? date : null;
}

/** The calendar date (UTC) of an instant, as `YYYY-MM-DD`. */
export const toIsoDate = (instant: Date): string =>
    instant.toISOString().slice(0, 10);

/**
 * E-11 test-drive window: from the day after today to one year after today,
 * both inclusive. "Today" is the current UTC date (Phase 3 §13 time rule).
 */
export function preferredDateWindow(now: Date): { first: Date; last: Date } {
    const today = Date.UTC(
        now.getUTCFullYear(),
        now.getUTCMonth(),
        now.getUTCDate(),
    );
    const first = new Date(today);
    first.setUTCDate(first.getUTCDate() + 1);
    const last = new Date(today);
    last.setUTCFullYear(last.getUTCFullYear() + 1);
    return { first, last };
}

export function isInPreferredDateWindow(date: Date, now: Date): boolean {
    const { first, last } = preferredDateWindow(now);
    return date >= first && date <= last;
}

/** The instant one UTC day after a calendar date: the exclusive end of an inclusive `to`. */
export function dayAfter(date: Date): Date {
    const next = new Date(date);
    next.setUTCDate(next.getUTCDate() + 1);
    return next;
}
