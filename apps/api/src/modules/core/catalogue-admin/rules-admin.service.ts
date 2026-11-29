import { Injectable } from '@nestjs/common';
import { ErrorCode } from '../../../common/enums/error-codes.js';
import { RULE_CONFLICT_MESSAGE } from '../../../common/enums/catalogue-admin.js';
import type { AuthUser } from '../../../common/security/index.js';
import { changedFields } from '../../../lib/catalogue-guards/index.js';
import { ruleLabel, toAdminRule } from './catalogue-admin.mapper.js';
import { notFound } from './catalogue-errors.js';
import { rejectNulls } from './catalogue-nulls.js';
import {
    CatalogueWriteService,
    type WriteResult,
} from './catalogue-write.service.js';
import {
    adminRuleSelect,
    type AdminRuleDto,
    type CreateRuleDto,
    type UpdateRuleDto,
} from './dto/index.js';
import { checkRule } from './rule-guards.js';

/** The DB unique index catches a duplicate that has a target and a trim. */
const DUPLICATE_RULE = {
    unique: { code: ErrorCode.RULE_CONFLICT, message: RULE_CONFLICT_MESSAGE },
};

/** E-32: option rules. Every write bumps the version. */
@Injectable()
export class RulesAdminService {
    constructor(private readonly writes: CatalogueWriteService) {}

    create(
        dto: CreateRuleDto,
        user: AuthUser,
    ): Promise<WriteResult<AdminRuleDto>> {
        return this.writes.write({
            resource: 'rules',
            op: 'created',
            user,
            codes: DUPLICATE_RULE,
            run: async (tx) => {
                const ids = await checkRule(tx, {
                    type: dto.type,
                    optionCode: dto.optionCode,
                    targetOptionCode: dto.targetOptionCode ?? null,
                    trimCode: dto.trimCode ?? null,
                });
                const row = await tx.rules.createRule({
                    data: { type: dto.type, message: dto.message, ...ids },
                    select: adminRuleSelect,
                });
                const item = toAdminRule(row);
                return { item, label: ruleLabel(item) };
            },
        });
    }

    update(
        id: string,
        dto: UpdateRuleDto,
        user: AuthUser,
    ): Promise<WriteResult<AdminRuleDto>> {
        rejectNulls(dto, ['targetOptionCode', 'trimCode']);
        return this.writes.write({
            resource: 'rules',
            op: 'updated',
            user,
            codes: DUPLICATE_RULE,
            run: async (tx) => {
                const stored = await tx.rules.findRule({
                    where: { id },
                    select: adminRuleSelect,
                });
                if (!stored) throw notFound();
                const before = toAdminRule(stored);
                const after = {
                    type: dto.type ?? before.type,
                    optionCode: dto.optionCode ?? before.optionCode,
                    targetOptionCode:
                        dto.targetOptionCode === undefined
                            ? before.targetOptionCode
                            : dto.targetOptionCode,
                    trimCode:
                        dto.trimCode === undefined
                            ? before.trimCode
                            : dto.trimCode,
                };
                const ids = await checkRule(tx, after, id);
                const row = await tx.rules.updateRule({
                    where: { id },
                    data: { type: after.type, message: dto.message, ...ids },
                    select: adminRuleSelect,
                });
                const item = toAdminRule(row);
                return {
                    item,
                    label: ruleLabel(item),
                    changes: changedFields({ ...before }, { ...dto }),
                };
            },
        });
    }

    async remove(id: string, user: AuthUser): Promise<void> {
        await this.writes.write({
            resource: 'rules',
            op: 'deleted',
            user,
            run: async (tx) => {
                const stored = await tx.rules.findRule({
                    where: { id },
                    select: adminRuleSelect,
                });
                if (!stored) throw notFound();
                await tx.rules.deleteRule({
                    where: { id },
                    select: { id: true },
                });
                return {
                    item: undefined,
                    label: ruleLabel(toAdminRule(stored)),
                };
            },
        });
    }
}
