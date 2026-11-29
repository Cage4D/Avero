import { Injectable } from '@nestjs/common';
import { ModelStatus } from '../../../../generated/prisma/enums.js';
import {
    MODEL_CODE_LOCKED,
    STILL_REFERENCED,
} from '../../../common/enums/catalogue-admin.js';
import type { AuthUser } from '../../../common/security/index.js';
import { changedFields } from '../../../lib/catalogue-guards/index.js';
import { CODE_TAKEN, codeInUse, notFound } from './catalogue-errors.js';
import { rejectNulls } from './catalogue-nulls.js';
import {
    CatalogueWriteService,
    type WriteResult,
} from './catalogue-write.service.js';
import {
    adminModelSelect,
    type AdminModelDto,
    type CreateModelDto,
    type UpdateModelDto,
} from './dto/index.js';

/** E-27: models. Only a `status` change bumps the version. */
@Injectable()
export class ModelsAdminService {
    constructor(private readonly writes: CatalogueWriteService) {}

    create(
        dto: CreateModelDto,
        user: AuthUser,
    ): Promise<WriteResult<AdminModelDto>> {
        return this.writes.write({
            resource: 'models',
            op: 'created',
            user,
            codes: CODE_TAKEN,
            run: async (tx) => {
                const item = await tx.models.createModel({
                    data: dto,
                    select: adminModelSelect,
                });
                return { item, label: item.code };
            },
        });
    }

    update(
        id: string,
        dto: UpdateModelDto,
        user: AuthUser,
    ): Promise<WriteResult<AdminModelDto>> {
        rejectNulls(dto, ['tagline']);
        return this.writes.write({
            resource: 'models',
            op: 'updated',
            user,
            codes: CODE_TAKEN,
            run: async (tx) => {
                const before = await tx.models.findModel({
                    where: { id },
                    select: {
                        ...adminModelSelect,
                        _count: { select: { assets: true } },
                    },
                });
                if (!before) throw notFound();
                // Phase 3 §8: a model code never changes after launch.
                if (
                    dto.code !== undefined &&
                    dto.code !== before.code &&
                    (before.status === ModelStatus.live ||
                        before._count.assets > 0)
                )
                    throw codeInUse(MODEL_CODE_LOCKED);
                const item = await tx.models.updateModel({
                    where: { id },
                    data: dto,
                    select: adminModelSelect,
                });
                return {
                    item,
                    label: item.code,
                    changes: changedFields(before, { ...dto }),
                };
            },
        });
    }

    async remove(id: string, user: AuthUser): Promise<void> {
        await this.writes.write({
            resource: 'models',
            op: 'deleted',
            user,
            run: async (tx) => {
                const model = await tx.models.findModel({
                    where: { id },
                    select: {
                        code: true,
                        _count: { select: { trims: true, assets: true } },
                    },
                });
                if (!model) throw notFound();
                if (model._count.trims > 0 || model._count.assets > 0)
                    throw codeInUse(STILL_REFERENCED, { ...model._count });
                await tx.models.deleteModel({
                    where: { id },
                    select: { id: true },
                });
                return { item: undefined, label: model.code };
            },
        });
    }
}
