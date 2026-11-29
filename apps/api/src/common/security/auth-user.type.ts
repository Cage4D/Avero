import { AdminRole } from '../../../generated/prisma/enums.js';

/** Access-token claims (I-02); `iss`, `aud`, `iat` and `exp` are checked by the JWT layer. */
export interface JwtPayload {
    sub: string;
    role: AdminRole;
    sid: string;
}

/** The authenticated admin, built from the access-token claims alone (S-18). */
export interface AuthUser {
    id: string;
    role: AdminRole;
    sessionId: string;
}
