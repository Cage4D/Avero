import { randomInt } from 'node:crypto';
import {
    ENQUIRY_REFERENCE_BODY_LENGTH,
    ENQUIRY_REFERENCE_PREFIX,
} from '../common/enums/enquiries.js';

const BASE36 = '0123456789abcdefghijklmnopqrstuvwxyz';

/**
 * E-11 reference, also the enquiry id. Real and honeypot submissions both
 * get one from here, so the two responses cannot be told apart (S-20).
 * 24 base36 symbols ≈ 124 bits: collisions are not a practical concern.
 */
export function newEnquiryReference(): string {
    let body = '';
    for (let i = 0; i < ENQUIRY_REFERENCE_BODY_LENGTH; i++) {
        body += BASE36[randomInt(BASE36.length)];
    }
    return ENQUIRY_REFERENCE_PREFIX + body;
}
