import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';
import { parseSeedEnv } from '../src/common/config/seed-env.js';
import { DEFAULT_SEED_ADMIN_NAME } from '../src/common/enums/seed.js';
import { PasswordUtil } from '../src/lib/password.js';
import { seedCatalogue } from './catalogue.seed.js';
import { seedJournal } from './journal.seed.js';
import { seedDemo } from './demo.seed.js';

const SEED_TX_TIMEOUT_MS = 30_000;

async function main() {
    // Validate before connecting, so a refused production seed writes nothing.
    const env = parseSeedEnv(process.env);
    const prisma = new PrismaClient({
        adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
    });

    try {
        console.log('Seeding database...');

        await prisma.$transaction(seedCatalogue, {
            timeout: SEED_TX_TIMEOUT_MS,
        });
        console.log('✓ Catalogue seeded');

        // Upsert by email; re-hashing on update rotates the password when
        // SEED_ADMIN_PASSWORD changes.
        const passwordHash = await PasswordUtil.hash(env.adminPassword);
        const admin = await prisma.adminUser.upsert({
            where: { email: env.adminEmail },
            create: {
                email: env.adminEmail,
                name: DEFAULT_SEED_ADMIN_NAME,
                passwordHash,
            },
            update: { passwordHash },
            select: { id: true },
        });
        console.log(`✓ Admin ${env.adminEmail} seeded`);

        await prisma.$transaction((tx) => seedJournal(tx, admin.id), {
            timeout: SEED_TX_TIMEOUT_MS,
        });
        console.log('✓ Journal seeded');

        if (env.demo) {
            await prisma.$transaction(seedDemo, {
                timeout: SEED_TX_TIMEOUT_MS,
            });
            console.log('✓ Demo builds and enquiries seeded');
        }

        console.log('\n✅ Database seeding completed successfully!');
    } finally {
        await prisma.$disconnect();
    }
}

main().catch((error: unknown) => {
    console.error('\n❌ Seeding failed:', error);
    process.exit(1);
});
