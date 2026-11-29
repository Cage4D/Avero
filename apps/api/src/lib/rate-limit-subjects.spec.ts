import {
    adminSubjectKey,
    emailSubjectKey,
    trustedIp,
} from './rate-limit-subjects.js';

describe('trustedIp', () => {
    it('reads the configured header, trimmed', () => {
        expect(trustedIp({ 'x-real-ip': ' 203.0.113.7 ' }, 'x-real-ip')).toBe(
            '203.0.113.7',
        );
    });

    it('takes the first value of a repeated header', () => {
        expect(
            trustedIp(
                { 'x-real-ip': ['203.0.113.7', '10.0.0.1'] },
                'x-real-ip',
            ),
        ).toBe('203.0.113.7');
    });

    it('ignores every other header, X-Forwarded-For included', () => {
        expect(
            trustedIp({ 'x-forwarded-for': '198.51.100.9' }, 'x-real-ip'),
        ).toBeUndefined();
    });

    it('treats an empty header as absent', () => {
        expect(trustedIp({ 'x-real-ip': '  ' }, 'x-real-ip')).toBeUndefined();
        expect(trustedIp({ 'x-real-ip': [] }, 'x-real-ip')).toBeUndefined();
    });
});

describe('emailSubjectKey', () => {
    it('hashes the normalised email, so case and spaces do not matter', () => {
        const key = emailSubjectKey({ email: 'Admin@Avero.example' });
        expect(key).toMatch(/^email:[0-9a-f]{64}$/);
        expect(emailSubjectKey({ email: '  admin@avero.example ' })).toBe(key);
        expect(key).not.toContain('admin');
    });

    it('gives different keys for different emails', () => {
        expect(emailSubjectKey({ email: 'a@avero.example' })).not.toBe(
            emailSubjectKey({ email: 'b@avero.example' }),
        );
    });

    it.each([
        ['no body', undefined],
        ['a null body', null],
        ['a string body', 'admin@avero.example'],
        ['no email field', { password: 'x' }],
        ['a non-string email', { email: 42 }],
        ['an invalid email', { email: 'not-an-email' }],
    ])('returns undefined for %s', (_, body) => {
        expect(emailSubjectKey(body)).toBeUndefined();
    });
});

describe('adminSubjectKey', () => {
    it('keys on the admin id, apart from IP and email keys', () => {
        expect(adminSubjectKey('cm5admin')).toBe('admin:cm5admin');
    });
});
