import type { Request } from 'express';
import type { AuthUser } from '../security/index.js';

export interface RequestWithUser extends Request {
    user: AuthUser;
}
