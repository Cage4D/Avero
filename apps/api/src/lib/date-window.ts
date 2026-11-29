import { Period } from '../common/enums/period.js';
import { periodSeries } from './period.js';

export interface DateWindow {
    from: Date;
    to: Date;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** `YYYY-MM-DD` at UTC midnight. */
export const utcDate = (date: string): Date =>
    new Date(`${date}T00:00:00.000Z`);

/** UTC midnight as `YYYY-MM-DD`. */
export const dateOnly = (date: Date): string => date.toISOString().slice(0, 10);

/** Whole days between two UTC midnights. */
export const daysBetween = ({ from, to }: DateWindow): number =>
    Math.round((to.getTime() - from.getTime()) / DAY_MS);

/**
 * `[from, to)` with defaults: with neither end, the last `days` UTC days
 * including today (`periodSeries`); with one end, `days` before or after it,
 * `to` defaulting to tomorrow.
 */
export const resolveWindow = (
    input: { from?: Date; to?: Date },
    now: Date,
    days: number,
): DateWindow => {
    const series = periodSeries(Period.DAY, days, now);
    if (!input.from && !input.to) return { from: series.start, to: series.end };
    const to = input.to ?? series.end;
    const from = input.from ?? new Date(to.getTime() - days * DAY_MS);
    return { from, to };
};
