import { HttpStatus, Injectable } from '@nestjs/common';
import { RepoError } from '../errors/repo.error.js';
import { PrismaService } from '../database/prisma.service.js';

const fail = (message: string, error: unknown): never => {
    throw new RepoError(message, HttpStatus.INTERNAL_SERVER_ERROR, error);
};

/** S-10 deletes, thin and batched. Notes go with their enquiry (cascade). */
@Injectable()
export class RetentionRepo {
    constructor(private readonly prisma: PrismaService) {}

    /** Oldest first, on the `createdAt` index. */
    async findEnquiryIdsBefore(cutoff: Date, take: number): Promise<string[]> {
        try {
            const rows = await this.prisma.enquiry.findMany({
                where: { createdAt: { lt: cutoff } },
                orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
                select: { id: true },
                take,
            });
            return rows.map((row) => row.id);
        } catch (error) {
            return fail('Failed to find expired enquiries', error);
        }
    }

    async deleteEnquiries(ids: readonly string[]): Promise<number> {
        try {
            const { count } = await this.prisma.enquiry.deleteMany({
                where: { id: { in: [...ids] } },
            });
            return count;
        } catch (error) {
            return fail('Failed to delete expired enquiries', error);
        }
    }

    /** Sessions that expired, hit their absolute cap, or were revoked before `cutoff`. */
    async deleteSessionsEndedBefore(cutoff: Date): Promise<number> {
        try {
            const { count } = await this.prisma.adminSession.deleteMany({
                where: {
                    OR: [
                        { expiresAt: { lt: cutoff } },
                        { absoluteExpiresAt: { lt: cutoff } },
                        { revokedAt: { lt: cutoff } },
                    ],
                },
            });
            return count;
        } catch (error) {
            return fail('Failed to delete stale admin sessions', error);
        }
    }
}
