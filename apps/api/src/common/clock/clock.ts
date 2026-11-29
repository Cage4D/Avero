/** The current time, injected so time-dependent rules (BR-28) can be tested at fixed instants. */
export interface Clock {
    now(): Date;
}

export const CLOCK = Symbol('CLOCK');

export const systemClock: Clock = { now: () => new Date() };
