import { Test } from '@nestjs/testing';
import { HttpStatus } from '@nestjs/common';
import { AdminRole, AdminStatus } from '../../../../generated/prisma/enums.js';
import { AdminUserRepo } from '../../../common/repos/admin-user.repo.js';
import { AppException } from '../../../common/errors/app.exception.js';
import { ErrorCode } from '../../../common/enums/error-codes.js';
import { UsersService } from './users.service.js';
import { adminUserSelect } from './dto/index.js';

const ADMIN = {
    id: '6f1c2c8e-8a43-4d6a-9d1e-2b6f9b9d0a11',
    email: 'admin@avero.local',
    name: 'Admin',
    role: AdminRole.admin,
    status: AdminStatus.active,
    lastLoginAt: null,
    createdAt: new Date('2026-11-28T00:00:00.000Z'),
    updatedAt: new Date('2026-11-28T00:00:00.000Z'),
};

const serviceWith = async (findUnique: jest.Mock) => {
    const moduleRef = await Test.createTestingModule({
        providers: [
            UsersService,
            { provide: AdminUserRepo, useValue: { findUnique } },
        ],
    }).compile();
    return moduleRef.get(UsersService);
};

describe('UsersService', () => {
    it('findOne returns the admin through the response select', async () => {
        const findUnique = jest.fn().mockResolvedValue(ADMIN);
        const service = await serviceWith(findUnique);

        await expect(service.findOne(ADMIN.id)).resolves.toEqual(ADMIN);
        expect(findUnique).toHaveBeenCalledWith({
            where: { id: ADMIN.id },
            select: adminUserSelect,
        });
    });

    it('findOne throws RESOURCE_NOT_FOUND for an unknown id', async () => {
        const service = await serviceWith(jest.fn().mockResolvedValue(null));

        const error = await service.findOne(ADMIN.id).catch((e: unknown) => e);
        expect(error).toBeInstanceOf(AppException);
        expect(error).toMatchObject({ code: ErrorCode.RESOURCE_NOT_FOUND });
        expect((error as AppException).getStatus()).toBe(HttpStatus.NOT_FOUND);
    });

    it('findByEmail looks up the lower-cased email', async () => {
        const findUnique = jest.fn().mockResolvedValue(ADMIN);
        const service = await serviceWith(findUnique);

        await service.findByEmail('Admin@AVERO.local');
        expect(findUnique).toHaveBeenCalledWith({
            where: { email: 'admin@avero.local' },
        });
    });
});
