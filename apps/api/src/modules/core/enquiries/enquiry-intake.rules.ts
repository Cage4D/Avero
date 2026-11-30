import {
    validationFailed,
    type ValidationField,
} from '../../../common/errors/validation.js';
import { TEST_DRIVE } from '../../../common/enums/enquiries.js';
import { parseAveroCode } from '../../../lib/avero-code.js';
import {
    isInPreferredDateWindow,
    parseIsoDate,
} from '../../../lib/enquiry-dates.js';
import type { CreateEnquiryDto } from './dto/index.js';

/** E-11: date and showroom belong to test drives; the date sits in the window. */
export function checkTestDrive(dto: CreateEnquiryDto, now: Date): Date | null {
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
        !(date && isInPreferredDateWindow(date, now))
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
export function parseBuildCode(input: string | undefined): string | null {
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
