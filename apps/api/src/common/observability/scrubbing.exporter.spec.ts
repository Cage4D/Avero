import { trace } from '@opentelemetry/api';
import { recordSpans } from '../../../test/fixtures/spans.js';
import { recordError } from './span-errors.js';

const JWT =
    'eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiJhZG1pbi0xIn0.c2lnbmF0dXJlLWJ5dGVz';

/** Every attribute BR-25 names, as the HTTP and pg instrumentations set them. */
const LEAKY = {
    'client.address': '203.0.113.9',
    'network.peer.address': '203.0.113.9',
    'net.peer.ip': '203.0.113.9',
    'http.client_ip': '203.0.113.9',
    'user_agent.original': 'Mozilla/5.0',
    'url.query': 'email=cage@example.com',
    'enduser.id': 'admin-1',
    'http.request.header.authorization': [`Bearer ${JWT}`],
    'http.request.header.cookie': ['avero_access=secret'],
    'http.response.header.set-cookie': ['avero_refresh=secret'],
    'url.full': 'https://api.avero.example/api/v1/enquiries?token=abc#x',
    'http.target': '/api/v1/enquiries?email=cage@example.com',
    'db.statement': 'SELECT 1 /* cage@example.com */',
    'app.note': `blob vercel_blob_rw_Store1_secret for ops@avero.example`,
    'app.tags': ['cage@example.com', 'plain'],
    'http.route': '/api/v1/enquiries',
    'http.response.status_code': 500,
};

describe('ScrubbingSpanExporter (BR-25, Q-PV-06)', () => {
    const recorder = recordSpans({ scrub: true });

    afterAll(() => recorder.stop());

    it('exports a failing span with no IP, header, query, email or token', () => {
        const span = trace.getTracer('test').startSpan('POST /api/v1/enquiries');
        span.setAttributes(LEAKY);
        recordError(
            span,
            new Error('insert failed for cage@example.com', {
                cause: new Error(`token ${JWT} rejected`),
            }),
        );
        span.end();

        const [exported] = recorder.spans();
        expect(exported.attributes).toEqual({
            'url.full': 'https://api.avero.example/api/v1/enquiries',
            'http.target': '/api/v1/enquiries',
            'db.statement': 'SELECT 1 /* [email] */',
            'app.note': 'blob [token] for [email]',
            'app.tags': ['[email]', 'plain'],
            'http.route': '/api/v1/enquiries',
            'http.response.status_code': 500,
        });
        expect(exported.status.message).toBe('insert failed for [email]');

        const exceptions = exported.events.map((e) => e.attributes);
        expect(exceptions).toEqual([
            expect.objectContaining({
                'exception.type': 'Error',
                'exception.message': 'insert failed for [email]',
            }),
            expect.objectContaining({
                'exception.message': 'token [token] rejected',
            }),
        ]);
        const text = JSON.stringify(exported.attributes) + JSON.stringify(exceptions);
        expect(text).not.toMatch(/@example\.com|eyJ|203\.0\.113|vercel_blob_rw_/);
        expect(exported.spanContext().traceId).toMatch(/^[0-9a-f]{32}$/);
    });
});
