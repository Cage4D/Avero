import { Injectable, Logger } from '@nestjs/common';
import { EnquiryRepo } from '../../../common/repos/enquiry.repo.js';
import { AppException } from '../../../common/errors/app.exception.js';
import { RepoError } from '../../../common/errors/repo.error.js';
import {
    validationFailed,
    type ValidationField,
} from '../../../common/errors/validation.js';
import { ErrorCode } from '../../../common/enums/error-codes.js';
import { RECORD_NOT_FOUND } from '../../../common/enums/prisma.js';
import { BUILD_NOT_FOUND } from '../../../common/enums/builds.js';
import {
    CONSENT_REQUIRED,
    SPAM_LINK_THRESHOLD,
    TEST_DRIVE,
} from '../../../common/enums/enquiries.js';
import { parseAveroCode } from '../../../lib/avero-code.js';
import {
    isInPreferredDateWindow,
    parseIsoDate,
} from '../../../lib/enquiry-dates.js';
import { newEnquiryReference } from '../../../lib/enquiry-reference.js';
import { LogHasher } from '../../../common/observability/log-hasher.js';
import { maskEmail } from '../../../lib/log-redact.js';
import type { CreateEnquiryDto, EnquiryReceiptDto } from './dto/index.js';

const LINK = /https?:\/\/|www\./gi;

/**
 * S-08 intake, after the S-19 rate limit and DTO validation: honeypot →
 * consent → test-drive checks → build code → insert. Turnstile (OD-04) and the
 * admin alert (OD-03) are undecided and deliberately absent. No IP or user
 * agent is stored (BR-25); logs carry a masked email and a hashed IP only.
 */
@Injectable()
export class EnquiryIntakeService {
    private readonly logger = new Logger(EnquiryIntakeService.name);

    constructor(
        private readonly enquiryRepo: EnquiryRepo,
        private readonly logHasher: LogHasher,
    ) {}

    async submit(
        dto: CreateEnquiryDto,
        meta: { ip?: string },
    ): Promise<EnquiryReceiptDto> {
        // Same reference shape on both paths, so a bot cannot tell (S-20).
        const reference = newEnquiryReference();
        if (dto.website) {
            this.logger.warn(
                `Honeypot filled; nothing stored ip=${this.logHasher.ip(meta.ip)}`,
            );
            return this.receipt(reference);
        }
        if (!dto.consent) {
            throw new AppException(
                ErrorCode.CONSENT_REQUIRED,
                CONSENT_REQUIRED,
            );
        }
        const preferredDate = this.checkTestDrive(dto);
        const buildCode = this.parseBuildCode(dto.buildCode);

        try {
            await this.enquiryRepo.create({
                data: {
                    id: reference,
                    type: dto.type,
                    name: dto.name,
                    email: dto.email,
                    phone: dto.phone ?? null,
                    message: dto.message,
                    preferredDate,
                    showroom: dto.showroom ?? null,
                    consent: true,
                    consentAt: new Date(),
                    ...(buildCode && {
                        build: { connect: { code: buildCode } },
                    }),
                },
                select: { id: true },
            });
        } catch (error) {
            // The build connect found no row with that code.
            if (
                buildCode &&
                error instanceof RepoError &&
                error.hasPrismaCode(RECORD_NOT_FOUND)
            ) {
                throw new AppException(
                    ErrorCode.BUILD_NOT_FOUND,
                    BUILD_NOT_FOUND,
                );
            }
            throw error;
        }

        const links = dto.message.match(LINK)?.length ?? 0;
        if (links > SPAM_LINK_THRESHOLD) {
            this.logger.warn(`Enquiry ${reference} has ${links} links`);
        }
        this.logger.log(
            `Enquiry ${reference} received type=${dto.type} email=${maskEmail(dto.email)}`,
        );
        return this.receipt(reference);
    }

    /** E-11: date and showroom belong to test drives; the date sits in the window. */
    private checkTestDrive(dto: CreateEnquiryDto): Date | null {
        const fields: ValidationField[] = [];
        const isTestDrive = dto.type === TEST_DRIVE;
        for (const path of ['preferredDate', 'showroom'] as const) {
            if (dto[path] !== undefined && !isTestDrive) {
                fields.push({
                    path,
                    rule: 'testDriveOnly',
                    message: `${path} is only allowed for test drives`,
                });
            }
        }
        const date =
            dto.preferredDate === undefined
                ? null
                : parseIsoDate(dto.preferredDate);
        if (
            isTestDrive &&
            dto.preferredDate !== undefined &&
            !(date && isInPreferredDateWindow(date, new Date()))
        ) {
            fields.push({
                path: 'preferredDate',
                rule: 'dateWindow',
                message:
                    'preferredDate must be from tomorrow to one year ahead (UTC)',
            });
        }
        if (fields.length > 0) throw validationFailed(fields);
        return isTestDrive ? date : null;
    }

    /** E-11 field rule: AVERO Code format, normalised by S-06. */
    private parseBuildCode(input: string | undefined): string | null {
        if (input === undefined) return null;
        const code = parseAveroCode(input);
        if (!code) {
            throw validationFailed([
                {
                    path: 'buildCode',
                    rule: 'isAveroCode',
                    message: 'buildCode must be an AVERO Code',
                },
            ]);
        }
        return code;
    }

    private receipt(reference: string): EnquiryReceiptDto {
        return { reference, received: true, demo: true };
    }
}
