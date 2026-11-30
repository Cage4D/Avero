import { Injectable, Logger } from '@nestjs/common';
import { EnquiryRepo } from '../../../common/repos/enquiry.repo.js';
import { AppException } from '../../../common/errors/app.exception.js';
import { RepoError } from '../../../common/errors/repo.error.js';
import { ErrorCode } from '../../../common/enums/error-codes.js';
import { RECORD_NOT_FOUND } from '../../../common/enums/prisma.js';
import { BUILD_NOT_FOUND } from '../../../common/enums/builds.js';
import {
    CAPTCHA_FAILED,
    CONSENT_REQUIRED,
    SPAM_LINK_THRESHOLD,
} from '../../../common/enums/enquiries.js';
import { newEnquiryReference } from '../../../lib/enquiry-reference.js';
import { LogHasher } from '../../../common/observability/log-hasher.js';
import { runAfterResponse } from '../../../common/observability/background.js';
import { maskEmail } from '../../../lib/log-redact.js';
import type { CreateEnquiryDto, EnquiryReceiptDto } from './dto/index.js';
import { checkTestDrive, parseBuildCode } from './enquiry-intake.rules.js';
import { TurnstileClient } from './turnstile.client.js';
import { AlertEmailClient } from './alert-email.client.js';

const LINK = /https?:\/\/|www\./gi;

/**
 * S-08 intake, after the S-19 rate limit and DTO validation: honeypot →
 * Turnstile (I-10, OD-04) → consent → test-drive checks → build code → insert
 * → staff alert (I-11, OD-03, fire-and-forget). No IP or user agent is stored
 * (BR-25); logs carry a masked email and a hashed IP only.
 */
@Injectable()
export class EnquiryIntakeService {
    private readonly logger = new Logger(EnquiryIntakeService.name);

    constructor(
        private readonly enquiryRepo: EnquiryRepo,
        private readonly logHasher: LogHasher,
        private readonly turnstile: TurnstileClient,
        private readonly alerts: AlertEmailClient,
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
        await this.checkCaptcha(dto.captchaToken, meta.ip);
        if (!dto.consent) {
            throw new AppException(
                ErrorCode.CONSENT_REQUIRED,
                CONSENT_REQUIRED,
            );
        }
        const preferredDate = checkTestDrive(dto, new Date());
        const buildCode = parseBuildCode(dto.buildCode);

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

        // Never awaited into the response; the client never throws (I-11).
        // On Vercel, waitUntil keeps the function alive until it is sent (I-13).
        runAfterResponse(this.alerts.send({ reference, type: dto.type }));

        const links = dto.message.match(LINK)?.length ?? 0;
        if (links > SPAM_LINK_THRESHOLD) {
            this.logger.warn(`Enquiry ${reference} has ${links} links`);
        }
        this.logger.log(
            `Enquiry ${reference} received type=${dto.type} email=${maskEmail(dto.email)}`,
        );
        return this.receipt(reference);
    }

    /** I-10: only a definite bad token refuses; an unreachable provider accepts. */
    private async checkCaptcha(
        token: string | undefined,
        ip: string | undefined,
    ): Promise<void> {
        if (!this.turnstile.enabled) return;
        const outcome = token ? await this.turnstile.verify(token, ip) : 'fail';
        if (outcome === 'fail') {
            throw new AppException(ErrorCode.CAPTCHA_FAILED, CAPTCHA_FAILED);
        }
    }

    private receipt(reference: string): EnquiryReceiptDto {
        return { reference, received: true, demo: true };
    }
}
