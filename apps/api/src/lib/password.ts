import * as bcrypt from 'bcrypt';
import { BCRYPT_COST } from '../common/enums/auth.js';

export class PasswordUtil {
    static async hash(password: string): Promise<string> {
        return bcrypt.hash(password, BCRYPT_COST);
    }

    static async compare(password: string, hash: string): Promise<boolean> {
        return bcrypt.compare(password, hash);
    }
}
