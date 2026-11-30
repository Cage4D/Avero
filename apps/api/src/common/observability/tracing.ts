import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { ExpressInstrumentation } from '@opentelemetry/instrumentation-express';
import { HttpInstrumentation } from '@opentelemetry/instrumentation-http';
import { PgInstrumentation } from '@opentelemetry/instrumentation-pg';
import { resourceFromAttributes } from '@opentelemetry/resources';
import { NodeSDK, tracing } from '@opentelemetry/sdk-node';
import { ATTR_SERVICE_NAME } from '@opentelemetry/semantic-conventions';
import { DEFAULT_SERVICE_NAME } from '../enums/observability.js';
import { installCrashMonitor } from './crash-monitor.js';
import { ScrubbingSpanExporter } from './scrubbing.exporter.js';

const NO_FLUSH = (): Promise<void> => Promise.resolve();

let flusher: () => Promise<void> = NO_FLUSH;

/** True once `startTracing` found an endpoint; false locally and in tests. */
export const isTracing = (): boolean => flusher !== NO_FLUSH;

/** Exports every ended span now. Never rejects; a no-op when tracing is off. */
export const flushTraces = (): Promise<void> =>
    flusher().catch(() => undefined);

/**
 * Off unless OTEL_EXPORTER_OTLP_TRACES_ENDPOINT is set. The OTLP exporter
 * reads OTEL_EXPORTER_OTLP_HEADERS itself (Grafana Cloud's Basic auth).
 * Spans pass the BR-25 scrubber before they leave the process.
 */
export const startTracing = (): (() => Promise<void>) => {
    const endpoint = process.env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT?.trim();
    if (!endpoint) {
        return NO_FLUSH;
    }

    const serviceName =
        process.env.OTEL_SERVICE_NAME?.trim() || DEFAULT_SERVICE_NAME;
    const processor = new tracing.BatchSpanProcessor(
        new ScrubbingSpanExporter(new OTLPTraceExporter({ url: endpoint })),
    );

    const sdk = new NodeSDK({
        resource: resourceFromAttributes({
            [ATTR_SERVICE_NAME]: serviceName,
        }),
        spanProcessors: [processor],
        instrumentations: [
            new HttpInstrumentation(),
            new ExpressInstrumentation(),
            new PgInstrumentation(),
        ],
    });

    sdk.start();
    flusher = () => processor.forceFlush();
    const uninstall = installCrashMonitor(flushTraces);

    return () => {
        uninstall();
        flusher = NO_FLUSH;
        return sdk.shutdown();
    };
};
