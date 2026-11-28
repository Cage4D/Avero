import { Injectable } from '@nestjs/common';
import { AdminUserRepo } from '../../../common/repos/admin-user.repo.js';
import { AppException } from '../../../common/errors/app.exception.js';
import { ErrorCode } from '../../../common/enums/error-codes.js';
import { USER_NOT_FOUND } from '../../../common/enums/auth.js';
import { AdminUser } from '../../../../generated/prisma/client.js';
import { AdminUserResponse, adminUserSelect } from './dto/index.js';

@Injectable()
export class UsersService {
    constructor(private readonly adminUserRepo: AdminUserRepo) {}

    async findById(id: string): Promise<AdminUserResponse | null> {
        return this.adminUserRepo.findUnique({
            where: { id },
            select: adminUserSelect,
        });
    }

    async findOne(id: string): Promise<AdminUserResponse> {
        const admin = await this.findById(id);
        if (!admin) {
            throw new AppException(
                ErrorCode.RESOURCE_NOT_FOUND,
                USER_NOT_FOUND,
            );
        }
        return admin;
    }

    /** Full row, for the password check only. Emails are stored lower-cased. */
    async findByEmail(email: string): Promise<AdminUser | null> {
        return this.adminUserRepo.findUnique({
            where: { email: email.toLowerCase() },
        });
    }
}
