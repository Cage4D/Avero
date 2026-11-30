// Q-PF-02 load test (Phase 7 §18, owner decisions 2026-11-29): E-03 and E-09
// at 50 rps each (100 rps in total) for 5 minutes, p95 within the Phase 1 §8
// SLOs. Run by .github/workflows/load-test.yml against staging; never against
// production (the bypass header does not work there by design).
//
//   k6 run -e BASE_URL=https://staging-api.example -e LOAD_TEST_BYPASS_SECRET=... \
//     apps/api/load/configurator.k6.js
//
// Plain JS on purpose: k6 runs it as is, and it stays out of the API's tsc and
// lint scope. k6 is not a project dependency.

import http from 'k6/http';
import { check, fail } from 'k6';

const env = (name, fallback) => __ENV[name] || fallback;
const num = (name, fallback) => Number(env(name, fallback));

const BASE_URL = env('BASE_URL', '').replace(/\/+$/, '');
const API = `${BASE_URL}/api/v1`;
const MODEL = env('MODEL', 'gt');
const BYPASS = env('LOAD_TEST_BYPASS_SECRET', '');
const DURATION = env('DURATION', '5m');
const WARMUP = env('WARMUP', '30s');

// E-03 keeps its 50 rps: 40 cached (ETag revalidation) + 10 uncached.
const RATES = {
    e03_cached: num('RATE_E03_CACHED', 40),
    e03_uncached: num('RATE_E03_UNCACHED', 10),
    e09: num('RATE_E09', 50),
};

// Phase 1 §8 and the owner's E-03 split, in ms.
const P95 = {
    e03_cached: num('P95_E03_CACHED_MS', 150),
    e03_uncached: num('P95_E03_UNCACHED_MS', 500),
    e09: num('P95_E09_MS', 300),
};

const scenario = (exec, rate, startTime, duration) => ({
    executor: 'constant-arrival-rate',
    exec,
    rate,
    timeUnit: '1s',
    duration,
    startTime,
    preAllocatedVUs: Math.max(10, rate),
    maxVUs: rate * 4,
});

/** Low-rate warm-up so the measured window sees warm instances. */
const warmups = {
    warm_e03: { ...scenario('e03Cached', 5, '0s', WARMUP), tags: { phase: 'warmup' } },
    warm_e09: { ...scenario('e09', 5, '0s', WARMUP), tags: { phase: 'warmup' } },
};

const measured = Object.fromEntries(
    Object.entries(RATES).map(([name, rate]) => [
        name,
        {
            ...scenario(
                { e03_cached: 'e03Cached', e03_uncached: 'e03Uncached', e09: 'e09' }[name],
                rate,
                WARMUP,
                DURATION,
            ),
            tags: { phase: 'measured' },
        },
    ]),
);

const totalIterations =
    Object.values(RATES).reduce((sum, rate) => sum + rate, 0) * 300;

export const options = {
    scenarios: { ...warmups, ...measured },
    thresholds: {
        'http_req_duration{scenario:e03_cached}': [`p(95)<=${P95.e03_cached}`],
        'http_req_duration{scenario:e03_uncached}': [`p(95)<=${P95.e03_uncached}`],
        'http_req_duration{scenario:e09}': [`p(95)<${P95.e09}`],
        'http_req_failed{phase:measured}': ['rate<0.01'],
        'checks{phase:measured}': ['rate>0.99'],
        // The runner must hold the rate; more than 1% dropped means it didn't.
        dropped_iterations: [`count<=${Math.ceil(totalIterations * 0.01)}`],
    },
    summaryTrendStats: ['avg', 'min', 'med', 'p(90)', 'p(95)', 'p(99)', 'max'],
};

const headers = (extra = {}) => ({
    'content-type': 'application/json',
    ...(BYPASS ? { 'x-load-test-bypass': BYPASS } : {}),
    ...extra,
});

/** Reads E-03 once: its ETag for the cached path, a valid selection for E-09. */
export function setup() {
    if (!BASE_URL) fail('Set BASE_URL, e.g. -e BASE_URL=https://staging-api.example');
    const res = http.get(`${API}/models/${MODEL}/configurator`, { headers: headers() });
    if (res.status !== 200) fail(`E-03 setup read failed: HTTP ${res.status}`);
    const body = res.json('data');
    const trim = body.trims[0];
    return {
        etag: res.headers.Etag || res.headers.ETag || '',
        selection: JSON.stringify({ trim: trim.code, selected: trim.defaults }),
    };
}

/** Cached E-03: ETag revalidation, as the browser and CDN do (304 or 200). */
export function e03Cached(data) {
    const res = http.get(`${API}/models/${MODEL}/configurator`, {
        headers: headers(data.etag ? { 'if-none-match': data.etag } : {}),
        tags: { name: 'E-03 cached' },
    });
    check(res, { 'E-03 cached is 200 or 304': (r) => r.status === 200 || r.status === 304 });
}

/** Uncached E-03: a unique query string misses the CDN cache; the API ignores it. */
export function e03Uncached() {
    const bust = `${__VU}-${__ITER}-${Date.now()}`;
    const res = http.get(`${API}/models/${MODEL}/configurator?lt=${bust}`, {
        headers: headers(),
        tags: { name: 'E-03 uncached' },
    });
    check(res, { 'E-03 uncached is 200': (r) => r.status === 200 });
}

/** E-09 with the trim's default selection, which is always valid. */
export function e09(data) {
    const res = http.post(`${API}/configurator/validate`, data.selection, {
        headers: headers(),
        tags: { name: 'E-09' },
    });
    check(res, { 'E-09 is 200': (r) => r.status === 200 });
}
