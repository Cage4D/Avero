import { HttpStatus, Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.js';
import { RepoError } from '../errors/repo.error.js';
import { PrismaService } from '../database/prisma.service.js';
import { ENQUIRY_TX_TIMEOUT_MS } from '../enums/enquiries.js';

const fail = (message: string, error: unknown): never => {
    throw new RepoError(message, HttpStatus.INTERNAL_SERVER_ERROR, error);
};

/** Thin Enquiry and EnquiryNote queries over any client, so they also run inside a transaction. */
export class EnquiryQueries {
    constructor(protected readonly db: Prisma.TransactionClient) {}

    async create<T extends Prisma.EnquiryCreateArgs>(
        params: Prisma.SelectSubset<T, Prisma.EnquiryCreateArgs>,
    ) {
        try {
            return await this.db.enquiry.create(params);
        } catch (error) {
            return fail('Failed to save the enquiry', error);
        }
    }

    async findMany<T extends Prisma.EnquiryFindManyArgs>(
        params: Prisma.SelectSubset<T, Prisma.EnquiryFindManyArgs>,
    ) {
        try {
            return await this.db.enquiry.findMany(params);
        } catch (error) {
            return fail('Failed to list enquiries', error);
        }
    }

    async findUnique<T extends Prisma.EnquiryFindUniqueArgs>(
        params: Prisma.SelectSubset<T, Prisma.EnquiryFindUniqueArgs>,
    ) {
        try {
            return await this.db.enquiry.findUnique(params);
        } catch (error) {
            return fail('Failed to find the enquiry', error);
        }
    }

    /** S-09 conditional update: the caller checks `count` for a lost race. */
    async updateMany(
        params: Prisma.EnquiryUpdateManyArgs,
    ): Promise<Prisma.BatchPayload> {
        try {
            return await this.db.enquiry.updateMany(params);
        } catch (error) {
            return fail('Failed to update the enquiry', error);
        }
    }

    /** D-09 notes are append-only (A-05): there is no note update or delete. */
    async createNote<T extends Prisma.EnquiryNoteCreateArgs>(
        params: Prisma.SelectSubset<T, Prisma.EnquiryNoteCreateArgs>,
    ) {
        try {
            return await this.db.enquiryNote.create(params);
        } catch (error) {
            return fail('Failed to add the note', error);
        }
    }
}

@Injectable()
export class EnquiryRepo extends EnquiryQueries {
    constructor(private readonly prisma: PrismaService) {
        super(prisma);
    }

    /** Runs `fn` in one interactive transaction (S-09 update). */
    transaction<T>(fn: (repo: EnquiryQueries) => Promise<T>): Promise<T> {
        return this.prisma.$transaction((tx) => fn(new EnquiryQueries(tx)), {
            timeout: ENQUIRY_TX_TIMEOUT_MS,
        });
    }
}
