import { ApiProperty } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
    IsBoolean,
    IsEnum,
    IsInt,
    IsISO8601,
    IsNotEmpty,
    IsOptional,
    IsString,
    Matches,
    Max,
    MaxLength,
    Min,
    ValidateIf,
} from 'class-validator';
import {
    EnquiryStatus,
    EnquiryType,
} from '../../../../../generated/prisma/enums.js';
import {
    DEFAULT_PAGE_SIZE,
    MAX_PAGE_SIZE,
    CURSOR_ID_MAX_LENGTH,
} from '../../../../common/enums/page.js';
import {
    ENQUIRY_ID_PATTERN,
    ENQUIRY_NOTE_MAX_LENGTH,
    ISO_DATE_PATTERN,
} from '../../../../common/enums/enquiries.js';

/** Query strings arrive as text: only the exact words become booleans. */
const queryBoolean = Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value,
);

const isoDateField = {
    required: false,
    type: String,
    format: 'date',
    description: 'Inclusive, by UTC calendar day of createdAt',
} as const;

/** E-16 filters plus keyset paging. */
export class ListEnquiriesQueryDto {
    @ApiProperty({
        required: false,
        enum: EnquiryType,
        enumName: 'EnquiryType',
    })
    @IsOptional()
    @IsEnum(EnquiryType)
    type?: EnquiryType;

    @ApiProperty({
        required: false,
        enum: EnquiryStatus,
        enumName: 'EnquiryStatus',
    })
    @IsOptional()
    @IsEnum(EnquiryStatus)
    status?: EnquiryStatus;

    @ApiProperty({ ...isoDateField, example: '2026-11-01' })
    @IsOptional()
    @IsString()
    @Matches(ISO_DATE_PATTERN)
    @IsISO8601({ strict: true })
    from?: string;

    @ApiProperty({ ...isoDateField, example: '2026-11-30' })
    @IsOptional()
    @IsString()
    @Matches(ISO_DATE_PATTERN)
    @IsISO8601({ strict: true })
    to?: string;

    @ApiProperty({ required: false, type: Boolean })
    @IsOptional()
    @queryBoolean
    @IsBoolean()
    hasBuild?: boolean;

    @ApiProperty({
        required: false,
        type: 'integer',
        minimum: 1,
        maximum: MAX_PAGE_SIZE,
        default: DEFAULT_PAGE_SIZE,
    })
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    @Max(MAX_PAGE_SIZE)
    limit: number = DEFAULT_PAGE_SIZE;

    @ApiProperty({ required: false, description: 'Opaque; from nextCursor' })
    @IsOptional()
    @IsString()
    cursor?: string;
}

export class EnquiryIdParamDto {
    @ApiProperty({
        example: 'cm4x9k2l40000abcd1234efgh',
        pattern: ENQUIRY_ID_PATTERN.source,
        maxLength: CURSOR_ID_MAX_LENGTH,
    })
    @IsString()
    @MaxLength(CURSOR_ID_MAX_LENGTH)
    @Matches(ENQUIRY_ID_PATTERN)
    id!: string;
}

/** E-18: a status change, a note, or both. */
export class UpdateEnquiryDto {
    @ApiProperty({
        required: false,
        enum: EnquiryStatus,
        enumName: 'EnquiryStatus',
        description: 'Required when no note is given',
    })
    @ValidateIf((dto: UpdateEnquiryDto) => dto.note === undefined)
    @IsEnum(EnquiryStatus)
    status?: EnquiryStatus;

    @ApiProperty({
        required: false,
        example: 'Called, booked for Friday.',
        maxLength: ENQUIRY_NOTE_MAX_LENGTH,
        description: 'Required when no status is given',
    })
    @ValidateIf((dto: UpdateEnquiryDto) => dto.status === undefined)
    @Transform(({ value }: { value: unknown }) =>
        typeof value === 'string' ? value.trim() : value,
    )
    @IsString()
    @IsNotEmpty()
    @MaxLength(ENQUIRY_NOTE_MAX_LENGTH)
    note?: string;

    @ApiProperty({
        required: false,
        enum: EnquiryStatus,
        enumName: 'EnquiryStatus',
        description:
            'Optimistic check: CONFLICT unless the enquiry still has this status',
    })
    @IsOptional()
    @IsEnum(EnquiryStatus)
    expectedStatus?: EnquiryStatus;
}
