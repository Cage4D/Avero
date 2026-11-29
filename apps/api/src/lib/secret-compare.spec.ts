import { secretsEqual } from './secret-compare.js';

describe('secretsEqual', () => {
    it('is true only for identical strings', () => {
        expect(secretsEqual('s3cret-value-123456', 's3cret-value-123456')).toBe(
            true,
        );
        expect(secretsEqual('s3cret-value-123456', 's3cret-value-123457')).toBe(
            false,
        );
        expect(secretsEqual('short', 's3cret-value-123456')).toBe(false);
        expect(secretsEqual('', 's3cret-value-123456')).toBe(false);
    });
});
