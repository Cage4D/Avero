import 'dotenv/config';
import { defineConfig } from 'prisma/config';

// Migrations use the direct (non-pooled) connection; the app's runtime uses the
// pooled DATABASE_URL. Locally both point at the same database, so DIRECT_URL may be omitted.
export default defineConfig({
    schema: 'prisma/schema.prisma',
    migrations: {
        path: 'prisma/migrations',
        seed: 'tsx prisma/seed.ts',
    },
    datasource: {
        url: process.env.DIRECT_URL ?? process.env.DATABASE_URL,
    },
});
