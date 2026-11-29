import { ApiProperty } from '@nestjs/swagger';

export class PopularOptionDto {
    @ApiProperty({ example: 'paint-obsidian-black' })
    code!: string;

    @ApiProperty({ example: 'Obsidian Black' })
    name!: string;

    @ApiProperty({ type: 'integer', example: 168 })
    count!: number;

    @ApiProperty({
        example: 0.408,
        description: 'count / totalBuilds, rounded to 3 decimals',
    })
    share!: number;
}

export class PopularCategoryDto {
    @ApiProperty({ example: 'paint' })
    category!: string;

    @ApiProperty({ type: [PopularOptionDto], description: 'Most chosen first' })
    options!: PopularOptionDto[];
}

/** E-20 (S-21). */
export class PopularOptionsDto {
    @ApiProperty({ example: '2027-02-01', format: 'date' })
    from!: string;

    @ApiProperty({
        example: '2027-03-02',
        format: 'date',
        description: 'Exclusive',
    })
    to!: string;

    @ApiProperty({ type: 'integer', example: 412 })
    totalBuilds!: number;

    @ApiProperty({ type: [PopularCategoryDto] })
    categories!: PopularCategoryDto[];
}
