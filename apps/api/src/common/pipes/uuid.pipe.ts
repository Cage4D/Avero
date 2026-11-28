import { ArgumentMetadata, Injectable, PipeTransform } from '@nestjs/common';
import { isUUID } from 'class-validator';
import { validationFailed } from '../errors/validation.js';

const UUID_RULE = 'isUuid';

/** Rejects a non-UUID param with the same VALIDATION_FAILED shape the ValidationPipe uses. */
@Injectable()
class UuidPipe implements PipeTransform<string, string> {
    transform(value: string, { data }: ArgumentMetadata): string {
        if (isUUID(value)) return value;
        const path = data ?? UUID_RULE;
        throw validationFailed([
            { path, rule: UUID_RULE, message: `${path} must be a UUID` },
        ]);
    }
}

export const uuidPipe = new UuidPipe();
