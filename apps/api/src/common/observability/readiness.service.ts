import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import {
    DependencyStatus,
    HEALTH_PING_TIMEOUT_MS,
    POSTGRES_PROBE,
    PROBE_TIMED_OUT,
} from '../enums/health.js';

export type ReadinessProbe = () => Promise<void>;

export interface ReadinessResult {
    ok: boolean;
    checks: Record<string, DependencyStatus>;
}

/**
 * One way to ping each dependency, shared by the admin server's `/ready` and
 * the public health route (S-22). Every ping is bounded by a timeout.
 */
@Injectable()
export class ReadinessService {
    private readonly logger = new Logger(ReadinessService.name);
    private readonly probes = new Map<string, ReadinessProbe>();

    constructor(prisma: PrismaService) {
        this.register(POSTGRES_PROBE, async () => {
            await prisma.$queryRaw`SELECT 1`;
        });
    }

    register(name: string, probe: ReadinessProbe): void {
        this.probes.set(name, probe);
    }

    /**
     * Pings one dependency. A timeout and a failure both report `error`; which
     * one it was is logged, never returned. The ping itself cannot be cancelled
     * and may finish in the background after a timeout.
     */
    async run(
        name: string,
        timeoutMs = HEALTH_PING_TIMEOUT_MS,
    ): Promise<DependencyStatus> {
        const probe = this.probes.get(name);
        if (!probe) {
            this.logger.warn(`Readiness probe "${name}" is not registered`);
            return DependencyStatus.ERROR;
        }

        const started = Date.now();
        let timer: NodeJS.Timeout | undefined;
        const timeout = new Promise<never>((_, reject) => {
            timer = setTimeout(
                () => reject(new Error(PROBE_TIMED_OUT)),
                timeoutMs,
            );
        });

        try {
            await Promise.race([probe(), timeout]);
            return DependencyStatus.OK;
        } catch (err) {
            const reason = err instanceof Error ? err.message : String(err);
            this.logger.warn(
                `Readiness probe "${name}" failed after ${Date.now() - started} ms: ${reason}`,
            );
            return DependencyStatus.ERROR;
        } finally {
            clearTimeout(timer);
        }
    }

    async check(): Promise<ReadinessResult> {
        const checks: Record<string, DependencyStatus> = {};
        await Promise.all(
            [...this.probes.keys()].map(async (name) => {
                checks[name] = await this.run(name);
            }),
        );
        return {
            ok: Object.values(checks).every(
                (status) => status === DependencyStatus.OK,
            ),
            checks,
        };
    }
}
