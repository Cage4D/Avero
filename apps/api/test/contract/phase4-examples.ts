/**
 * Q-CT-07: every JSON example in Phase 4 (`phase-4-api-surface.md`), in
 * document order, mapped to the contract schema it illustrates. A new or moved
 * block fails the test until it is mapped here, so the docs cannot drift.
 *
 * - `full`: the example is a whole body; validated as is.
 * - `partial`: the doc shows some fields ("list item fields plus"); only the
 *   fields shown are validated, against the schema's own definitions.
 * - `item`: one element of a list response.
 * - `skip`: not a body the API sends, with the reason.
 */
export type ExampleMode = 'full' | 'partial' | 'item' | 'skip';

export interface ExampleMapping {
    /** The `###` heading the block sits under. */
    heading: string;
    mode: ExampleMode;
    /** `METHOD /path` as in openapi.json, without the /api/v1 prefix. */
    op?: string;
    part?: 'request' | 'response';
    /** components.schemas name. */
    schema?: string;
    reason?: string;
    /**
     * Fields the doc shows that wait on an open decision; asserted absent from
     * the schema, so the test flags them the day they land.
     */
    pending?: Readonly<Record<string, string>>;
}

export const PHASE4_EXAMPLES: readonly ExampleMapping[] = [
    {
        heading: '### Success envelope',
        mode: 'skip',
        reason: 'Illustrates the envelope with a /* comment */ placeholder; ApiEnvelopeDto wraps every response below.',
    },
    { heading: '### Error envelope', mode: 'full', schema: 'ApiErrorDto' },
    {
        heading: '### Pagination',
        mode: 'skip',
        reason: 'Generic page shape; each concrete page DTO is validated through its endpoint.',
    },
    {
        heading: '### E-01 GET /models',
        mode: 'full',
        op: 'GET /models',
        part: 'response',
        schema: 'LineupResponseDto',
    },
    {
        heading: '### E-02 GET /models/:code',
        mode: 'full',
        op: 'GET /models/{code}',
        part: 'response',
        schema: 'ModelResponseDto',
    },
    {
        heading: '### E-03 GET /models/:code/configurator',
        mode: 'full',
        op: 'GET /models/{code}/configurator',
        part: 'response',
        schema: 'ConfiguratorResponseDto',
    },
    {
        heading: '### E-04 GET /models/:code/assets',
        mode: 'full',
        op: 'GET /models/{code}/assets',
        part: 'response',
        schema: 'AssetManifestDto',
    },
    {
        heading: '### E-05 GET /builds/:code',
        mode: 'full',
        op: 'GET /builds/{code}',
        part: 'response',
        schema: 'BuildResponseDto',
    },
    {
        heading: '### E-06 GET /articles',
        mode: 'full',
        op: 'GET /articles',
        part: 'response',
        schema: 'ArticlePageDto',
    },
    {
        heading: '### E-07 GET /articles/:slug',
        mode: 'partial',
        op: 'GET /articles/{slug}',
        part: 'response',
        schema: 'ArticleDto',
        pending: { images: 'OD-02 (upload-time image variants) is open.' },
    },
    {
        heading: '### E-08 GET /health',
        mode: 'full',
        op: 'GET /health',
        part: 'response',
        schema: 'HealthResponseDto',
    },
    {
        heading: '### E-09 POST /configurator/validate',
        mode: 'full',
        op: 'POST /configurator/validate',
        part: 'request',
        schema: 'ValidateSelectionDto',
    },
    {
        heading: '### E-09 POST /configurator/validate',
        mode: 'full',
        op: 'POST /configurator/validate',
        part: 'response',
        schema: 'ValidationResultDto',
    },
    {
        heading: '### E-11 POST /enquiries',
        mode: 'full',
        op: 'POST /enquiries',
        part: 'request',
        schema: 'CreateEnquiryDto',
    },
    {
        heading: '### E-11 POST /enquiries',
        mode: 'full',
        op: 'POST /enquiries',
        part: 'response',
        schema: 'EnquiryReceiptDto',
    },
    {
        heading: '### E-16 GET /admin/enquiries',
        mode: 'item',
        op: 'GET /admin/enquiries',
        part: 'response',
        schema: 'EnquiryListItemDto',
    },
    {
        heading: '### E-20 GET /admin/builds/popular-options',
        mode: 'full',
        op: 'GET /admin/builds/popular-options',
        part: 'response',
        schema: 'PopularOptionsDto',
    },
    {
        heading: '### E-23 POST /admin/articles',
        mode: 'full',
        op: 'POST /admin/articles',
        part: 'request',
        schema: 'CreateArticleDto',
    },
    {
        heading: '### E-26 POST /admin/media/images',
        mode: 'skip',
        reason: 'E-26 is not in the contract yet (Worker one is building it); map it when the route lands.',
    },
    {
        heading: '### E-34 POST /admin/assets',
        mode: 'full',
        op: 'POST /admin/assets',
        part: 'request',
        schema: 'RegisterAssetVersionDto',
    },
    {
        heading: '### E-34 POST /admin/assets',
        mode: 'full',
        op: 'POST /admin/assets',
        part: 'response',
        schema: 'AdminAssetVersionDto',
    },
];
