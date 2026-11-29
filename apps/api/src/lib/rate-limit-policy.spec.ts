import {
    RateLimitFailMode,
    RateLimitPolicy,
    RateLimitSubject,
} from '../common/enums/rate-limits.js';
import { countsSubject, failModeOf } from './rate-limit-policy.js';

describe('failModeOf', () => {
    it('reads the policy, and fails open without one', () => {
        expect(failModeOf(RateLimitPolicy.ADMIN_LOGIN)).toBe(
            RateLimitFailMode.CLOSED,
        );
        expect(failModeOf(RateLimitPolicy.CONFIGURATOR_VALIDATE)).toBe(
            RateLimitFailMode.OPEN,
        );
        expect(failModeOf(undefined)).toBe(RateLimitFailMode.OPEN);
    });
});

describe('countsSubject', () => {
    it('is true only for subjects the policy declares', () => {
        const { ADMIN_LOGIN, CONFIGURATOR_VALIDATE } = RateLimitPolicy;
        expect(countsSubject(ADMIN_LOGIN, RateLimitSubject.EMAIL)).toBe(true);
        expect(
            countsSubject(CONFIGURATOR_VALIDATE, RateLimitSubject.EMAIL),
        ).toBe(false);
        expect(countsSubject(undefined, RateLimitSubject.IP)).toBe(false);
    });
});
