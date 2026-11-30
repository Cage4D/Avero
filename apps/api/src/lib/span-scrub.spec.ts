import {
    isDroppedAttribute,
    maskSecrets,
    scrubText,
} from './span-scrub.js';

const JWT =
    'eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiJhZG1pbi0xIn0.c2lnbmF0dXJlLWJ5dGVz';

describe('BR-25 span scrubbing rules (Q-PV-06)', () => {
    it.each([
        'client.address',
        'network.peer.address',
        'net.peer.ip',
        'http.client_ip',
        'user_agent.original',
        'url.query',
        'enduser.id',
        'http.request.header.cookie',
        'http.response.header.set_cookie',
    ])('drops %s', (key) => {
        expect(isDroppedAttribute(key)).toBe(true);
    });

    it.each(['http.route', 'url.path', 'http.response.status_code'])(
        'keeps %s',
        (key) => {
            expect(isDroppedAttribute(key)).toBe(false);
        },
    );

    it('cuts the query and fragment from URL attributes only', () => {
        expect(
            scrubText('url.full', 'https://api.avero.example/a?email=x#f'),
        ).toBe('https://api.avero.example/a');
        expect(scrubText('http.target', '/api/v1/builds?code=AV-1')).toBe(
            '/api/v1/builds',
        );
        expect(scrubText('http.route', '/a?b')).toBe('/a?b');
    });

    it('masks emails, Bearer credentials, JWTs and Blob tokens in any text', () => {
        expect(
            maskSecrets(
                `user ops.lead+1@avero.co.uk sent Bearer abc.def-123 and ${JWT} with vercel_blob_rw_Store1_secret`,
            ),
        ).toBe('user [email] sent [token] and [token] with [token]');
    });

    it('leaves text without secrets unchanged', () => {
        expect(maskSecrets('GET /api/v1/models/gt 500')).toBe(
            'GET /api/v1/models/gt 500',
        );
    });
});
