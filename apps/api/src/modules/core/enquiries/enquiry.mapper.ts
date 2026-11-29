import type {
    EnquiryStatus,
    EnquiryType,
} from '../../../../generated/prisma/enums.js';
import type {
    EnquiryKind,
    EnquiryState,
} from '../../../common/enums/enquiries.js';
import type { Assert, Same } from '../../../common/interfaces/type-assert.js';
import { toIsoDate } from '../../../lib/enquiry-dates.js';
import { toBuildResponse } from '../builds/build-response.mapper.js';
import type {
    EnquiryDetailDto,
    EnquiryDetailRow,
    EnquiryListItemDto,
    EnquiryListRow,
} from './dto/index.js';

/** Fails to compile if the lib vocabulary drifts from the Prisma enums. */
export type EnquiryEnumsMatch = [
    Assert<Same<EnquiryKind, EnquiryType>>,
    Assert<Same<EnquiryState, EnquiryStatus>>,
];

type ItemFields = Omit<EnquiryListRow, 'build'> & {
    build: { code: string } | null;
};

const itemOf = (row: ItemFields): EnquiryListItemDto => ({
    id: row.id,
    type: row.type,
    status: row.status,
    name: row.name,
    email: row.email,
    buildCode: row.build?.code ?? null,
    preferredDate: row.preferredDate ? toIsoDate(row.preferredDate) : null,
    showroom: row.showroom,
    createdAt: row.createdAt,
    noteCount: row._count.notes,
});

/** E-16 item. */
export const toEnquiryListItem = (row: EnquiryListRow): EnquiryListItemDto =>
    itemOf(row);

/** E-17: the item plus contact details, the build (E-05 shape) and notes. */
export const toEnquiryDetail = (
    row: EnquiryDetailRow,
    currentRulesVersion: number,
): EnquiryDetailDto => ({
    ...itemOf(row),
    phone: row.phone,
    message: row.message,
    consentAt: row.consentAt,
    updatedAt: row.updatedAt,
    build: row.build ? toBuildResponse(row.build, currentRulesVersion) : null,
    notes: row.notes.map((note) => ({
        id: note.id,
        body: note.body,
        author: { id: note.author.id, name: note.author.name },
        createdAt: note.createdAt,
    })),
});
