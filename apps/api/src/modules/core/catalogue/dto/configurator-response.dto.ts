import { ApiProperty } from '@nestjs/swagger';
import {
    RuleType,
    SelectionMode,
} from '../../../../../generated/prisma/enums.js';
import { Currency } from '../../../../common/enums/catalogue.js';
import type {
    CatalogueOption,
    CatalogueSnapshot,
} from '../../../../lib/configurator-snapshot.types.js';

export class ConfiguratorTrimDto {
    @ApiProperty({ example: 'gt-launch-edition' })
    code!: string;

    @ApiProperty({ example: 'Launch Edition' })
    name!: string;

    @ApiProperty({ type: 'integer', minimum: 0, example: 18950000 })
    basePrice!: number;

    @ApiProperty({
        type: [String],
        example: ['paint-obsidian-black', 'wheel-20-aero'],
        description: 'What S-01 selects on this trim when nothing is chosen',
    })
    defaults!: string[];
}

export class ConfiguratorOptionDto {
    @ApiProperty({ example: 'paint-obsidian-black' })
    code!: string;

    @ApiProperty({ example: 'Obsidian Black' })
    name!: string;

    @ApiProperty({ type: String, nullable: true })
    description!: string | null;

    @ApiProperty({ type: String, nullable: true, example: '#0B0B0D' })
    swatchHex!: string | null;

    @ApiProperty({ type: String, nullable: true })
    thumbnailUrl!: string | null;

    @ApiProperty({
        type: 'object',
        additionalProperties: { type: 'integer', minimum: 0 },
        example: { 'gt-launch-edition': 0 },
        description:
            'Trim code → price in cents. A trim that does not offer the option is absent.',
    })
    prices!: Record<string, number>;
}

export class ConfiguratorCategoryDto {
    @ApiProperty({ example: 'paint' })
    code!: string;

    @ApiProperty({ example: 'Paint' })
    name!: string;

    @ApiProperty({ enum: SelectionMode, enumName: 'SelectionMode' })
    selection!: SelectionMode;

    @ApiProperty()
    required!: boolean;

    @ApiProperty({ type: [ConfiguratorOptionDto] })
    options!: ConfiguratorOptionDto[];
}

export class ConfiguratorRuleDto {
    @ApiProperty({ enum: RuleType, enumName: 'RuleType' })
    type!: RuleType;

    @ApiProperty({ example: 'wheel-21-carbon' })
    option!: string;

    @ApiProperty({ type: String, nullable: true, example: 'pkg-performance' })
    target!: string | null;

    @ApiProperty({
        type: String,
        nullable: true,
        description: 'Trim code the rule is scoped to; null for every trim',
    })
    trim!: string | null;

    @ApiProperty({ example: 'Carbon wheels need the Performance Package.' })
    message!: string;
}

/** E-03: everything the configurator needs, in one call (F-03). */
export class ConfiguratorResponseDto {
    @ApiProperty({ example: 'gt' })
    model!: string;

    @ApiProperty({ type: 'integer', example: 3 })
    rulesVersion!: number;

    @ApiProperty({ enum: Currency, enumName: 'Currency' })
    currency!: Currency;

    @ApiProperty({ type: [ConfiguratorTrimDto] })
    trims!: ConfiguratorTrimDto[];

    @ApiProperty({ type: [ConfiguratorCategoryDto] })
    categories!: ConfiguratorCategoryDto[];

    @ApiProperty({ type: [ConfiguratorRuleDto] })
    rules!: ConfiguratorRuleDto[];
}

type Category = CatalogueSnapshot['categories'][number];

export interface ConfiguratorResponse {
    model: string;
    rulesVersion: number;
    currency: Currency;
    trims: (CatalogueSnapshot['trims'][number] & { defaults: string[] })[];
    categories: (Pick<Category, 'code' | 'name' | 'selection' | 'required'> & {
        options: Pick<
            CatalogueOption,
            | 'code'
            | 'name'
            | 'description'
            | 'swatchHex'
            | 'thumbnailUrl'
            | 'prices'
        >[];
    })[];
    rules: CatalogueSnapshot['rules'];
}
