import { ApiProperty } from '@nestjs/swagger';
import { IsEnum } from 'class-validator';
import { ImagePurpose } from '../../../../common/enums/media.js';

/** E-26 form field next to the file (the file itself arrives through multer). */
export class UploadImageDto {
    @ApiProperty({
        enum: ImagePurpose,
        enumName: 'ImagePurpose',
        description: 'Where the image will be used; recorded in the log only',
    })
    @IsEnum(ImagePurpose)
    purpose!: ImagePurpose;
}

/** The whole multipart body, for the contract only. */
export class UploadImageBodyDto extends UploadImageDto {
    @ApiProperty({
        type: 'string',
        format: 'binary',
        description:
            'JPEG, PNG, WebP or AVIF, at most 4 MB, checked by content. Metadata (EXIF, GPS, XMP, IPTC, ICC) is removed.',
    })
    file!: string;
}

/** E-26 response (201). No `widths`: the frontend resizes (OD-02). */
export class ImageUploadDto {
    @ApiProperty({
        example:
            'https://store123.public.blob.vercel-storage.com/journal/2027/03/9f2c4e1a0b7d4c3e8a6f5b2d1c0e9f8a/original.webp',
    })
    url!: string;

    @ApiProperty({ example: 2400 })
    width!: number;

    @ApiProperty({ example: 1350 })
    height!: number;
}
