import { HttpStatus } from '@nestjs/common';
import { RepoError } from '../errors/repo.error.js';

/** Runs one query and wraps any failure in a `RepoError` that keeps the Prisma cause. */
export const repoCall = async <T>(
    failure: string,
    query: () => Promise<T>,
): Promise<T> => {
    try {
        return await query();
    } catch (error) {
        throw new RepoError(failure, HttpStatus.INTERNAL_SERVER_ERROR, error);
    }
};
