import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import Ajv from 'ajv';
import addFormats from 'ajv-formats';
import {
    PHASE4_EXAMPLES,
    type ExampleMapping,
} from '../contract/phase4-examples.js';

type Json = Record<string, unknown>;
interface Operation {
    requestBody?: { content?: Record<string, { schema?: Json }> };
    responses?: Record<string, { content?: Record<string, { schema?: Json }> }>;
}
interface OpenApi {
    paths: Record<string, Record<string, Operation>>;
    components: { schemas: Record<string, Json> };
}

const ROOT = join(__dirname, '..', '..', '..', '..');
const DOC = JSON.parse(
    readFileSync(join(ROOT, 'packages/contract/openapi.json'), 'utf8'),
) as OpenApi;
const PHASE4 = readFileSync(
    join(__dirname, '../../generated/design-os/phase-4-api-surface.md'),
    'utf8',
).replace(/\r\n/g, '\n');
const PREFIX = '/api/v1';
const JSON_TYPE = 'application/json';
const ERROR_STATUS = /^[45]\d\d$/;
const SUCCESS_STATUS = /^2\d\d$/;

const operations = () =>
    Object.entries(DOC.paths).flatMap(([path, methods]) =>
        Object.entries(methods)
            .filter(([, op]) => typeof op === 'object' && 'responses' in op)
            .map(([method, op]) => ({
                name: `${method.toUpperCase()} ${path}`,
                op,
            })),
    );

/** Phase 4 JSON blocks in order, each with the `###` heading above it. */
const examples = (): { heading: string; body: string }[] => {
    const blocks: { heading: string; body: string }[] = [];
    let heading = '';
    const lines = PHASE4.split('\n');
    for (let i = 0; i < lines.length; i++) {
        if (/^#{2,4} /.test(lines[i])) heading = lines[i];
        if (!lines[i].trim().startsWith('```json')) continue;
        const body: string[] = [];
        while (!lines[++i].trim().startsWith('```')) body.push(lines[i]);
        blocks.push({ heading, body: body.join('\n') });
    }
    return blocks;
};

/**
 * Every documented object rejects fields it does not declare, so an example
 * showing a field the API lacks fails. Maps (no `properties`) stay open.
 */
const closed = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(closed);
    if (typeof node !== 'object' || node === null) return node;
    const copy: Json = Object.fromEntries(
        Object.entries(node).map(([k, v]) => [k, closed(v)]),
    );
    if ('properties' in copy && !('additionalProperties' in copy)) {
        copy.additionalProperties = false;
    }
    // OpenAPI 3.0 `nullable` beside a `$ref`/`allOf` (no `type`) is not JSON
    // Schema; say "this or null" the JSON Schema way.
    if (copy.nullable === true && !('type' in copy)) {
        const rest = { ...copy };
        delete rest.nullable;
        return { anyOf: [rest, { type: 'null' }] };
    }
    return copy;
};

const ajv = new Ajv({ strict: false, allErrors: true });
addFormats(ajv);
ajv.addSchema({ $id: 'openapi', components: closed(DOC.components) });
const ref = (pointer: string) => ({
    $ref: `openapi#/components/schemas/${pointer}`,
});

const refName = (schema: unknown): string | undefined => {
    if (typeof schema !== 'object' || schema === null || !('$ref' in schema))
        return undefined;
    return typeof schema.$ref === 'string'
        ? schema.$ref.split('/').pop()
        : undefined;
};

/** The schema name the operation really uses for this part. */
const usedSchema = (map: ExampleMapping): string | undefined => {
    const [method, path] = (map.op ?? '').split(' ');
    const op = DOC.paths[`${PREFIX}${path}`]?.[method.toLowerCase()];
    if (!op) return undefined;
    if (map.part === 'request')
        return refName(op.requestBody?.content?.[JSON_TYPE]?.schema);
    const ok = Object.entries(op.responses ?? {}).find(([code]) =>
        SUCCESS_STATUS.test(code),
    );
    const schema = ok?.[1].content?.[JSON_TYPE]?.schema;
    const envelope = (schema?.allOf as Json[] | undefined)?.[1];
    const data = (envelope?.properties as Json | undefined)?.data;
    const name = refName(data);
    if (map.mode !== 'item' || !name) return name;
    const page = DOC.components.schemas[name].properties as Json;
    return refName((page.items as Json).items);
};

describe('Contract (openapi.json)', () => {
    it('Q-CT-04: every operation declares at least one error response', () => {
        const missing = operations()
            .filter(({ op }) =>
                Object.keys(op.responses ?? {}).every(
                    (code) => !ERROR_STATUS.test(code),
                ),
            )
            .map(({ name }) => name);
        expect(missing).toEqual([]);
    });

    it('Q-CT-07: every Phase 4 JSON block is mapped, in order', () => {
        expect(examples().map((e) => e.heading)).toEqual(
            PHASE4_EXAMPLES.map((m) => m.heading),
        );
    });

    const cases = PHASE4_EXAMPLES.map(
        (map, index) => [index, map.heading, map] as const,
    ).filter(([, , map]) => map.mode !== 'skip');

    it.each(cases)(
        'Q-CT-07: example %i (%s) matches its schema',
        (index, _heading, map) => {
            const example = JSON.parse(examples()[index].body) as Json;
            const schema = map.schema ?? '';
            if (map.op) expect(usedSchema(map)).toBe(schema);

            const declared = Object.keys(
                (DOC.components.schemas[schema]?.properties as Json) ?? {},
            );
            const pending = Object.keys(map.pending ?? {});
            expect(pending.filter((key) => declared.includes(key))).toEqual([]);
            const shown = Object.entries(example).filter(
                ([key]) => !pending.includes(key),
            );
            if (map.mode === 'partial') {
                expect(
                    shown
                        .map(([key]) => key)
                        .filter((key) => !declared.includes(key)),
                ).toEqual([]);
            }
            const checks: [string, object, unknown][] =
                map.mode === 'partial'
                    ? shown.map(([key, value]) => [
                          key,
                          ref(`${schema}/properties/${key}`),
                          value,
                      ])
                    : [[schema, ref(schema), example]];
            for (const [label, target, value] of checks) {
                const validate = ajv.compile(target);
                const valid = validate(value);
                expect({
                    label,
                    errors: valid ? null : validate.errors,
                }).toEqual({
                    label,
                    errors: null,
                });
            }
        },
    );

    it.each(
        PHASE4_EXAMPLES.filter((m) => m.mode === 'skip').map((m) => [
            m.heading,
            m.reason,
        ]),
    )('Q-CT-07: %s is skipped with a reason', (_heading, reason) => {
        expect(reason).toEqual(expect.any(String));
    });
});
