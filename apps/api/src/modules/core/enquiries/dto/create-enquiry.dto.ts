import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
    IsBoolean,
    IsEmail,
    IsEnum,
    IsISO8601,
    IsNotEmpty,
    IsOptional,
    IsString,
    Matches,
    MaxLength,
} from 'class-validator';
import {
    EnquiryType,
    Showroom,
} from '../../../../../generated/prisma/enums.js';
import {
    ENQUIRY_BUILD_CODE_MAX_LENGTH,
    ENQUIRY_EMAIL_MAX_LENGTH,
    ENQUIRY_HONEYPOT_MAX_LENGTH,
    ENQUIRY_MESSAGE_MAX_LENGTH,
    ENQUIRY_NAME_MAX_LENGTH,
    ENQUIRY_PHONE_MAX_LENGTH,
    ENQUIRY_PHONE_PATTERN,
    ISO_DATE_PATTERN,
    TURNSTILE_TOKEN_MAX_LENGTH,
} from '../../../../common/enums/enquiries.js';

const trimmed = Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
);

/** Q-IV-07: compared and stored lower-cased. */
const normalisedEmail = Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
);

const NOT_BLANK = /\S/;

/**
 * E-11 request (BR-20). Unknown fields are rejected by the global pipe.
 * Type-specific rules (test-drive fields, the date window) and consent are
 * checked in the service, in the S-08 order.
 */
export class CreateEnquiryDto {
    @ApiProperty({ enum: EnquiryType, enumName: 'EnquiryType' })
    @IsEnum(EnquiryType)
    type!: EnquiryType;

    @ApiProperty({ example: 'Ana Silva', maxLength: ENQUIRY_NAME_MAX_LENGTH })
    @trimmed
    @IsString()
    @IsNotEmpty()
    @MaxLength(ENQUIRY_NAME_MAX_LENGTH)
    name!: string;

    @ApiProperty({
        example: 'ana@example.com',
        maxLength: ENQUIRY_EMAIL_MAX_LENGTH,
        description: 'Stored lower-cased',
    })
    @normalisedEmail
    @IsString()
    @MaxLength(ENQUIRY_EMAIL_MAX_LENGTH)
    @IsEmail()
    email!: string;

    @ApiProperty({
        required: false,
        example: '+351 912 345 678',
        maxLength: ENQUIRY_PHONE_MAX_LENGTH,
        pattern: ENQUIRY_PHONE_PATTERN.source,
    })
    @IsOptional()
    @trimmed
    @IsString()
    @MaxLength(ENQUIRY_PHONE_MAX_LENGTH)
    @Matches(ENQUIRY_PHONE_PATTERN)
    phone?: string;

    @ApiProperty({
        example: "I'd like to drive this one.",
        maxLength: ENQUIRY_MESSAGE_MAX_LENGTH,
    })
    @IsString()
    @MaxLength(ENQUIRY_MESSAGE_MAX_LENGTH)
    @Matches(NOT_BLANK, { message: 'message must not be blank' })
    message!: string;

    @ApiProperty({
        required: false,
        example: 'AV-7KQ2M9XD',
        maxLength: ENQUIRY_BUILD_CODE_MAX_LENGTH,
        description: '`AV-XXXXXXXX` or `XXXXXXXX`, case-insensitive',
    })
    @IsOptional()
    @IsString()
    @MaxLength(ENQUIRY_BUILD_CODE_MAX_LENGTH)
    buildCode?: string;

    @ApiProperty({
        required: false,
        type: String,
        format: 'date',
        example: '2027-03-14',
        description:
            'Test drives only; from tomorrow to one year ahead (UTC dates)',
    })
    @IsOptional()
    @IsString()
    @Matches(ISO_DATE_PATTERN)
    @IsISO8601({ strict: true })
    preferredDate?: string;

    @ApiProperty({
        required: false,
        enum: Showroom,
        enumName: 'Showroom',
        description: 'Test drives only',
    })
    @IsOptional()
    @IsEnum(Showroom)
    showroom?: Showroom;

    @ApiProperty({ description: 'Must be true (CONSENT_REQUIRED otherwise)' })
    @IsBoolean()
    consent!: boolean;

    @ApiProperty({
        required: false,
        description: 'Honeypot: leave absent or empty',
        maxLength: ENQUIRY_HONEYPOT_MAX_LENGTH,
    })
    @IsOptional()
    @IsString()
    @MaxLength(ENQUIRY_HONEYPOT_MAX_LENGTH)
    website?: string;

    @ApiProperty({
        required: false,
        maxLength: TURNSTILE_TOKEN_MAX_LENGTH,
        description:
            'Cloudflare Turnstile token (I-10). Required when the server has Turnstile on (CAPTCHA_FAILED otherwise); ignored when it is off.',
    })
    @IsOptional()
    @IsString()
    @MaxLength(TURNSTILE_TOKEN_MAX_LENGTH)
    captchaToken?: string;
}

/** E-11 response (201), identical for a stored enquiry and a honeypot hit. */
export class EnquiryReceiptDto {
    @ApiProperty({ example: 'cm4x9k2l40000abcd1234efgh' })
    reference!: string;

    @ApiProperty({ example: true })
    received!: boolean;

    @ApiProperty({
        example: true,
        description: 'AVERO is fictional: nobody will contact you (BR-24)',
    })
    demo!: boolean;
}
