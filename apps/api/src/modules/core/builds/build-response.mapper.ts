import { Currency } from '../../../common/enums/catalogue.js';
import type { BuildResponseDto, BuildRow } from './dto/index.js';

const isCurrency = (value: string): value is Currency =>
    Object.values<string>(Currency).includes(value);

/** E-05 / E-10 body from the stored row only (BR-16); `outdated` per S-07. */
export function toBuildResponse(
    row: BuildRow,
    currentRulesVersion: number,
): BuildResponseDto {
    if (!isCurrency(row.currency)) {
        throw new Error(`Build ${row.code} has an unknown currency`);
    }
    return {
        code: row.code,
        model: row.trim.model.code,
        trim: row.trimCode,
        selected: row.selectedOptionCodes,
        included: row.includedOptionCodes,
        price: {
            base: row.basePrice,
            options: row.optionsPrice,
            total: row.totalPrice,
            currency: row.currency,
        },
        rulesVersion: row.rulesVersion,
        outdated: row.rulesVersion !== currentRulesVersion,
        createdAt: row.createdAt,
    };
}
