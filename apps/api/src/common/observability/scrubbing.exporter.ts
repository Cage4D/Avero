import type { AttributeValue, Attributes } from '@opentelemetry/api';
import type { core, tracing } from '@opentelemetry/sdk-node';
import {
    isDroppedAttribute,
    maskSecrets,
    scrubText,
} from '../../lib/span-scrub.js';

/** Number and boolean arrays come back as they are; string arrays scrubbed. */
const scrubArray = (
    key: string,
    value: readonly (string | number | boolean | null | undefined)[],
): AttributeValue | undefined => {
    const strings: (string | null | undefined)[] = [];
    for (const item of value) {
        if (item === null || item === undefined) strings.push(item);
        else if (typeof item === 'string') strings.push(scrubText(key, item));
        else return undefined;
    }
    return strings;
};

const scrubValue = (key: string, value: AttributeValue): AttributeValue => {
    if (typeof value === 'string') return scrubText(key, value);
    if (!Array.isArray(value)) return value;
    return scrubArray(key, value) ?? value;
};

export const scrubAttributes = (attributes: Attributes): Attributes => {
    const scrubbed: Attributes = {};
    for (const [key, value] of Object.entries(attributes)) {
        if (value === undefined || isDroppedAttribute(key)) continue;
        scrubbed[key] = scrubValue(key, value);
    }
    return scrubbed;
};

/** A copy of the span with BR-25 applied to its attributes, events and status. */
export const scrubSpan = (span: tracing.ReadableSpan): tracing.ReadableSpan => ({
    name: span.name,
    kind: span.kind,
    spanContext: () => span.spanContext(),
    parentSpanContext: span.parentSpanContext,
    startTime: span.startTime,
    endTime: span.endTime,
    status: span.status.message
        ? { ...span.status, message: maskSecrets(span.status.message) }
        : span.status,
    attributes: scrubAttributes(span.attributes),
    links: span.links,
    events: span.events.map((event) => ({
        ...event,
        attributes: event.attributes && scrubAttributes(event.attributes),
    })),
    duration: span.duration,
    ended: span.ended,
    resource: span.resource,
    instrumentationScope: span.instrumentationScope,
    droppedAttributesCount: span.droppedAttributesCount,
    droppedEventsCount: span.droppedEventsCount,
    droppedLinksCount: span.droppedLinksCount,
});

/**
 * BR-25 at the edge: every span is scrubbed before the wrapped exporter sends
 * it, so no instrumentation (ours or a library's) can leak an IP, query
 * string, header, email or token to Grafana.
 */
export class ScrubbingSpanExporter implements tracing.SpanExporter {
    constructor(private readonly inner: tracing.SpanExporter) {}

    export(
        spans: tracing.ReadableSpan[],
        done: (result: core.ExportResult) => void,
    ): void {
        this.inner.export(spans.map(scrubSpan), done);
    }

    shutdown(): Promise<void> {
        return this.inner.shutdown();
    }

    forceFlush(): Promise<void> {
        return this.inner.forceFlush?.() ?? Promise.resolve();
    }
}
