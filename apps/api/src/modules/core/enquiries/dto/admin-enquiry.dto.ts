import { ApiProperty } from '@nestjs/swagger';
import type { Prisma } from '../../../../../generated/prisma/client.js';
import {
    EnquiryStatus,
    EnquiryType,
    Showroom,
} from '../../../../../generated/prisma/enums.js';
import { BuildResponseDto, buildSelect } from '../../builds/dto/index.js';

export const enquiryListSelect = {
    id: true,
    type: true,
    status: true,
    name: true,
    email: true,
    preferredDate: true,
    showroom: true,
    createdAt: true,
    build: { select: { code: true } },
    _count: { select: { notes: true } },
} satisfies Prisma.EnquirySelect;

export const enquiryDetailSelect = {
    ...enquiryListSelect,
    phone: true,
    message: true,
    consentAt: true,
    updatedAt: true,
    build: { select: buildSelect },
    notes: {
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        select: {
            id: true,
            body: true,
            createdAt: true,
            author: { select: { id: true, name: true } },
        },
    },
} satisfies Prisma.EnquirySelect;

export type EnquiryListRow = Prisma.EnquiryGetPayload<{
    select: typeof enquiryListSelect;
}>;
export type EnquiryDetailRow = Prisma.EnquiryGetPayload<{
    select: typeof enquiryDetailSelect;
}>;

const DATE_TIME = { type: String, format: 'date-time' } as const;

/** E-16 item. */
export class EnquiryListItemDto {
    @ApiProperty({ example: 'cm4x9k2l40000abcd1234efgh' })
    id!: string;

    @ApiProperty({ enum: EnquiryType, enumName: 'EnquiryType' })
    type!: EnquiryType;

    @ApiProperty({ enum: EnquiryStatus, enumName: 'EnquiryStatus' })
    status!: EnquiryStatus;

    @ApiProperty({ example: 'Ana Silva' })
    name!: string;

    @ApiProperty({ example: 'ana@example.com' })
    email!: string;

    @ApiProperty({ type: String, nullable: true, example: 'AV-7KQ2M9XD' })
    buildCode!: string | null;

    @ApiProperty({
        type: String,
        format: 'date',
        nullable: true,
        example: '2027-03-14',
    })
    preferredDate!: string | null;

    @ApiProperty({
        enum: Showroom,
        enumName: 'Showroom',
        nullable: true,
    })
    showroom!: Showroom | null;

    @ApiProperty(DATE_TIME)
    createdAt!: Date;

    @ApiProperty({ type: 'integer', example: 0 })
    noteCount!: number;
}

export class EnquiryPageDto {
    @ApiProperty({ type: [EnquiryListItemDto] })
    items!: EnquiryListItemDto[];

    @ApiProperty({ type: String, nullable: true })
    nextCursor!: string | null;
}

export class EnquiryNoteAuthorDto {
    @ApiProperty()
    id!: string;

    @ApiProperty({ example: 'Admin' })
    name!: string;
}

export class EnquiryNoteDto {
    @ApiProperty()
    id!: string;

    @ApiProperty({ example: 'Called, booked for Friday.' })
    body!: string;

    @ApiProperty({ type: EnquiryNoteAuthorDto })
    author!: EnquiryNoteAuthorDto;

    @ApiProperty(DATE_TIME)
    createdAt!: Date;
}

/** E-17 and the E-18 response. */
export class EnquiryDetailDto extends EnquiryListItemDto {
    @ApiProperty({ type: String, nullable: true })
    phone!: string | null;

    @ApiProperty()
    message!: string;

    @ApiProperty(DATE_TIME)
    consentAt!: Date;

    @ApiProperty(DATE_TIME)
    updatedAt!: Date;

    @ApiProperty({
        type: BuildResponseDto,
        nullable: true,
        description: 'The linked build in the E-05 shape',
    })
    build!: BuildResponseDto | null;

    @ApiProperty({ type: [EnquiryNoteDto], description: 'Oldest first' })
    notes!: EnquiryNoteDto[];
}
