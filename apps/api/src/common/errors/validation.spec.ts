import { HttpStatus } from '@nestjs/common';
import type { ValidationError } from 'class-validator';
import { ErrorCode } from '../enums/error-codes.js';
import {
    validationException,
    VALIDATION_FAILED_MESSAGE,
} from './validation.js';

const node = (
    property: string,
    constraints?: Record<string, string>,
    children: ValidationError[] = [],
): ValidationError => ({ property, constraints, children });

describe('validationException', () => {
    it('lists every failed rule with a dotted path, nested and unknown fields included', () => {
        const exception = validationException([
            node('email', { isEmail: 'email must be an email' }),
            node('trims', undefined, [
                node('0', undefined, [
                    node('code', { isString: 'code must be a string' }),
                ]),
            ]),
            node('colour', {
                whitelistValidation: 'property colour should not exist',
            }),
        ]);

        expect(exception.getStatus()).toBe(HttpStatus.BAD_REQUEST);
        expect(exception.getResponse()).toEqual({
            error: {
                code: ErrorCode.VALIDATION_FAILED,
                message: VALIDATION_FAILED_MESSAGE,
                details: {
                    fields: [
                        {
                            path: 'email',
                            rule: 'isEmail',
                            message: 'email must be an email',
                        },
                        {
                            path: 'trims.0.code',
                            rule: 'isString',
                            message: 'code must be a string',
                        },
                        {
                            path: 'colour',
                            rule: 'whitelistValidation',
                            message: 'property colour should not exist',
                        },
                    ],
                },
            },
        });
    });
});
