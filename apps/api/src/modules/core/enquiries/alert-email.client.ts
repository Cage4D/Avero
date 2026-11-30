import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
    ALERT_TIMEOUT_MS,
    ENQUIRY_TYPE_LABELS,
    RESEND_EMAILS_URL,
    type EnquiryKind,
} from '../../../common/enums/enquiries.js';

/** What the staff alert may know: never the visitor's message or contact details (I-11). */
export interface EnquiryAlert {
    reference: string;
    type: EnquiryKind;
}

interface AlertConfig {
    apiKey: string;
    from: string;
    to: string[];
    adminUrl: string;
}

/**
 * I-11 / OD-03: a staff notice through Resend's HTTP API over plain fetch.
 * One attempt, 3 s, never throws; a failure is logged with the reference and
 * type only. Off unless every alert variable is set.
 */
@Injectable()
export class AlertEmailClient {
    private readonly logger = new Logger(AlertEmailClient.name);
    private readonly config?: AlertConfig;

    constructor(config: ConfigService) {
        const apiKey = config.get<string>('RESEND_API_KEY');
        const from = config.get<string>('ALERT_EMAIL_FROM');
        const to = config.get<string[]>('ALERT_EMAIL_TO');
        const adminUrl = config.get<string>('ADMIN_ENQUIRY_URL');
        if (apiKey && from && to && adminUrl) {
            this.config = { apiKey, from, to, adminUrl };
        } else {
            this.logger.log('Staff alert email is off (alert variables unset)');
        }
    }

    get enabled(): boolean {
        return this.config !== undefined;
    }

    /** Resolves when the attempt is over; true when Resend accepted it. */
    async send(alert: EnquiryAlert): Promise<boolean> {
        if (!this.config) return false;
        const { apiKey, from, to, adminUrl } = this.config;
        const label = ENQUIRY_TYPE_LABELS[alert.type];
        const link = `${adminUrl.replace(/\/+$/, '')}/${alert.reference}`;
        try {
            const response = await fetch(RESEND_EMAILS_URL, {
                method: 'POST',
                headers: {
                    authorization: `Bearer ${apiKey}`,
                    'content-type': 'application/json',
                    'idempotency-key': `enquiry-${alert.reference}`,
                },
                body: JSON.stringify({
                    from,
                    to,
                    subject: `New AVERO enquiry: ${label}`,
                    text: `A new ${label} enquiry arrived.\nReference: ${alert.reference}\nOpen it: ${link}`,
                    tags: [{ name: 'type', value: alert.type }],
                }),
                signal: AbortSignal.timeout(ALERT_TIMEOUT_MS),
            });
            if (response.ok) return true;
            this.fail(alert, `HTTP ${response.status}`);
        } catch (error) {
            this.fail(
                alert,
                error instanceof Error ? error.name : 'unknown error',
            );
        }
        return false;
    }

    private fail(alert: EnquiryAlert, reason: string): void {
        this.logger.warn(
            `Staff alert for enquiry ${alert.reference} (${alert.type}) failed: ${reason}`,
        );
    }
}
