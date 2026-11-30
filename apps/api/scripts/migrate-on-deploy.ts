/**
 * Q-OP-01 deploy step, run by the Vercel build after `pnpm build` (vercel.json).
 * Applies pending migrations over DIRECT_URL on production deploys once the
 * owner sets MIGRATE_ON_DEPLOY=true; skips everything else. A non-zero exit
 * fails the build, so the deployment is never promoted and the current one
 * keeps serving. See docs/migrations.md.
 */
import { spawnSync } from 'node:child_process';
import { MigrationAction } from '../src/common/enums/deploy.js';
import { migrationPlan } from '../src/lib/deploy-migrations.js';

const TAG = '[migrate-on-deploy]';
const say = (line: string) => process.stdout.write(`${TAG} ${line}\n`);
const fail = (line: string, code = 1): never => {
    process.stderr.write(`${TAG} ${line}\n`);
    process.exit(code);
};

const plan = migrationPlan(process.env);
if (plan.action === MigrationAction.SKIP) {
    say(`skipped: ${plan.reason}`);
    process.exit(0);
}
if (plan.action === MigrationAction.FAIL) fail(plan.reason);

say('applying pending migrations over DIRECT_URL (prisma migrate deploy)');
const result = spawnSync('pnpm', ['exec', 'prisma', 'migrate', 'deploy'], {
    stdio: 'inherit',
    env: process.env,
    shell: process.platform === 'win32',
});
if (result.status !== 0) {
    fail(
        'prisma migrate deploy failed; this deployment will not be promoted',
        result.status ?? 1,
    );
}
say('migrations applied');
