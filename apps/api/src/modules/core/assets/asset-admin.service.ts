import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AssetStatus } from '../../../../generated/prisma/enums.js';
import { AppException } from '../../../common/errors/app.exception.js';
import { RepoError } from '../../../common/errors/repo.error.js';
import { invalidCursor } from '../../../common/errors/validation.js';
import {
    AssetRepo,
    type AssetVersionQueries,
} from '../../../common/repos/asset.repo.js';
import { ErrorCode } from '../../../common/enums/error-codes.js';
import { UNIQUE_VIOLATION } from '../../../common/enums/prisma.js';
import {
    ASSET_NOT_VERIFIED,
    ASSET_VERSION_NOT_FOUND,
} from '../../../common/enums/assets.js';
import {
    cursorKey,
    decodeCursor,
    encodeCursor,
    InvalidCursorError,
    type CursorPosition,
} from '../../../lib/cursor.js';
import { toAdminAssetVersion } from './asset-version.mapper.js';
import {
    adminAssetVersionSelect,
    type AdminAssetVersionDto,
    type AssetVersionPageDto,
    type ListAssetVersionsQueryDto,
    type UpdateAssetVersionDto,
} from './dto/index.js';

/** S-16 admin reads and the go-live switch (E-35, E-36). */
@Injectable()
export class AssetAdminService {
    private readonly cursorKey: Buffer;

    constructor(
        private readonly assetRepo: AssetRepo,
        config: ConfigService,
    ) {
        this.cursorKey = cursorKey(
            config.getOrThrow<string>('JWT_PRIVATE_KEY'),
        );
    }

    /** E-35: newest first, keyset-paged on (createdAt, id). */
    async list({
        modelCode,
        limit,
        cursor,
    }: ListAssetVersionsQueryDto): Promise<AssetVersionPageDto> {
        const after = cursor === undefined ? undefined : this.decode(cursor);
        const rows = await this.assetRepo.findMany({
            where: {
                model: { code: modelCode },
                ...(after && {
                    OR: [
                        { createdAt: { lt: after.at } },
                        { createdAt: after.at, id: { lt: after.id } },
                    ],
                }),
            },
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            take: limit + 1,
            select: adminAssetVersionSelect,
        });
        const page = rows.slice(0, limit);
        const last = page.at(-1);
        return {
            items: page.map(toAdminAssetVersion),
            nextCursor:
                rows.length > limit && last
                    ? encodeCursor(
                          { at: last.createdAt, id: last.id },
                          this.cursorKey,
                      )
                    : null,
        };
    }

    /**
     * E-36: makes a verified version the model's only live one. A concurrent
     * go-live for the same model can commit first; the partial unique index
     * (INV-08) then rejects ours, and one retry sees the new live version and
     * replaces it, so the last writer wins and two never stay live.
     */
    async goLive(
        id: string,
        change: UpdateAssetVersionDto,
    ): Promise<AdminAssetVersionDto> {
        try {
            return await this.switchLive(id, change);
        } catch (error) {
            if (
                error instanceof RepoError &&
                error.hasPrismaCode(UNIQUE_VIOLATION)
            ) {
                return this.switchLive(id, change);
            }
            throw error;
        }
    }

    private switchLive(
        id: string,
        { isLive }: UpdateAssetVersionDto,
    ): Promise<AdminAssetVersionDto> {
        return this.assetRepo.transaction(async (tx) => {
            const target = await tx.findUnique({
                where: { id },
                select: { modelId: true, status: true, isLive: true },
            });
            if (!target) {
                throw new AppException(
                    ErrorCode.RESOURCE_NOT_FOUND,
                    ASSET_VERSION_NOT_FOUND,
                );
            }
            if (target.status !== AssetStatus.verified) {
                throw new AppException(
                    ErrorCode.ASSET_NOT_VERIFIED,
                    ASSET_NOT_VERIFIED,
                );
            }
            if (!target.isLive) {
                await tx.updateMany({
                    where: { modelId: target.modelId, isLive: true },
                    data: { isLive: false },
                });
            }
            return toAdminAssetVersion(
                await this.markLive(tx, id, target.isLive ? {} : { isLive }),
            );
        });
    }

    /**
     * Sets the requested live flag with `liveAt`; an empty change (already
     * live) leaves `liveAt` alone, so repeating the call changes nothing.
     */
    private markLive(
        tx: AssetVersionQueries,
        id: string,
        change: Partial<UpdateAssetVersionDto>,
    ) {
        return tx.update({
            where: { id },
            data: change.isLive ? { ...change, liveAt: new Date() } : {},
            select: adminAssetVersionSelect,
        });
    }

    private decode(raw: string): CursorPosition {
        try {
            return decodeCursor(raw, this.cursorKey);
        } catch (error) {
            if (error instanceof InvalidCursorError) throw invalidCursor();
            throw error;
        }
    }
}
