import { context, trace } from '@opentelemetry/api';
import { node, tracing } from '@opentelemetry/sdk-node';
import { ScrubbingSpanExporter } from '../../src/common/observability/scrubbing.exporter.js';

/**
 * A real tracer provider (with the async context manager, so active spans
 * work) whose ended spans land in memory, optionally through the BR-25
 * scrubber exactly as production wires it.
 */
export const recordSpans = (options: { scrub?: boolean } = {}) => {
    const memory = new tracing.InMemorySpanExporter();
    const exporter = options.scrub
        ? new ScrubbingSpanExporter(memory)
        : memory;
    const provider = new node.NodeTracerProvider({
        spanProcessors: [new tracing.SimpleSpanProcessor(exporter)],
    });
    provider.register();
    return {
        spans: () => memory.getFinishedSpans(),
        reset: () => memory.reset(),
        stop: async () => {
            await provider.shutdown();
            trace.disable();
            context.disable();
        },
    };
};
