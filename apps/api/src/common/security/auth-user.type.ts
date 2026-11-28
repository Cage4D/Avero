import { AdminRole } from '../../../generated/prisma/enums.js';

export interface JwtPayload {
    email: string;
    sub: string;
    role: AdminRole;
}

export interface AuthUser {
    id: string;
    name: string;
    email: string;
    role: AdminRole;
}
