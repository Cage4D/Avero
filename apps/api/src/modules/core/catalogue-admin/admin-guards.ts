import { applyDecorators, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiCookieAuth } from '@nestjs/swagger';
import { AdminRole } from '../../../../generated/prisma/enums.js';
import { ACCESS_COOKIE } from '../../../common/enums/auth.js';
import { ErrorCode } from '../../../common/enums/error-codes.js';
import {
    JwtAuthGuard,
    Roles,
    RolesGuard,
} from '../../../common/security/index.js';

/** Class-level admin protection shared by the six catalogue controllers (Q-AZ-01). */
export const CatalogueAdmin = () =>
    applyDecorators(
        UseGuards(JwtAuthGuard, RolesGuard),
        Roles(AdminRole.admin),
        ApiCookieAuth(ACCESS_COOKIE),
        ApiBearerAuth(),
    );

export const READ_ERRORS = [
    ErrorCode.VALIDATION_FAILED,
    ErrorCode.UNAUTHORIZED,
    ErrorCode.FORBIDDEN,
] as const;

export const GET_ERRORS = [
    ...READ_ERRORS,
    ErrorCode.RESOURCE_NOT_FOUND,
] as const;

/** Phase 4 §9 common write errors. */
export const WRITE_ERRORS = [
    ...READ_ERRORS,
    ErrorCode.RESOURCE_NOT_FOUND,
    ErrorCode.CODE_TAKEN,
    ErrorCode.CODE_IN_USE,
    ErrorCode.CATALOGUE_INVARIANT,
] as const;
