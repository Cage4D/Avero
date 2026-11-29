import * as bcrypt from 'bcrypt';
import { BCRYPT_COST } from '../common/enums/auth.js';
import { PasswordUtil } from './password.js';

describe('PasswordUtil', () => {
    it('hashes with bcrypt at cost 12 or more (Q-SE-03)', async () => {
        const hash = await PasswordUtil.hash('correct-horse-battery');
        expect(bcrypt.getRounds(hash)).toBe(BCRYPT_COST);
        expect(BCRYPT_COST).toBeGreaterThanOrEqual(12);
    });

    it('verifies the right password and rejects a wrong one', async () => {
        const hash = await PasswordUtil.hash('correct-horse-battery');
        await expect(
            PasswordUtil.compare('correct-horse-battery', hash),
        ).resolves.toBe(true);
        await expect(PasswordUtil.compare('wrong', hash)).resolves.toBe(false);
    });
});
