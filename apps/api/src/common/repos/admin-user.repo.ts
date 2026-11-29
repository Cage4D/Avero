import { HttpStatus, Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.js';
import { RepoError } from '../errors/repo.error.js';
import { PrismaService } from '../database/prisma.service.js';

@Injectable()
export class AdminUserRepo {
    constructor(private readonly prisma: PrismaService) {}

    async findUnique<T extends Prisma.AdminUserFindUniqueArgs>(
        params: Prisma.SelectSubset<T, Prisma.AdminUserFindUniqueArgs>,
    ) {
        try {
            return await this.prisma.adminUser.findUnique(params);
        } catch (error) {
            throw new RepoError(
                'Failed to find admin user',
                HttpStatus.INTERNAL_SERVER_ERROR,
                error,
            );
        }
    }

    async update<T extends Prisma.AdminUserUpdateArgs>(
        params: Prisma.SelectSubset<T, Prisma.AdminUserUpdateArgs>,
    ) {
        try {
            return await this.prisma.adminUser.update(params);
        } catch (error) {
            throw new RepoError(
                'Failed to update admin user',
                HttpStatus.INTERNAL_SERVER_ERROR,
                error,
            );
        }
    }
}
