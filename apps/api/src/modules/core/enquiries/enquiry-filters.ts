import type { Prisma } from '../../../../generated/prisma/client.js';
import { validationFailed } from '../../../common/errors/validation.js';
import { dayAfter, parseIsoDate } from '../../../lib/enquiry-dates.js';
import type { ListEnquiriesQueryDto } from './dto/index.js';

/** E-16 filters: `from`/`to` are inclusive UTC calendar days on `createdAt`. */
export function enquiryFilters(
    query: ListEnquiriesQueryDto,
): Prisma.EnquiryWhereInput {
    const from = query.from ? parseIsoDate(query.from) : null;
    const to = query.to ? parseIsoDate(query.to) : null;
    if (from && to && from > to) {
        throw validationFailed([
            {
                path: 'from',
                rule: 'notAfterTo',
                message: 'from must not be after to',
            },
        ]);
    }
    return {
        ...(query.type && { type: query.type }),
        ...(query.status && { status: query.status }),
        ...((from || to) && {
            createdAt: {
                ...(from && { gte: from }),
                ...(to && { lt: dayAfter(to) }),
            },
        }),
        ...(query.hasBuild !== undefined && {
            buildId: query.hasBuild ? { not: null } : null,
        }),
    };
}
