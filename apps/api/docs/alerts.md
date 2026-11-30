# Error tracking and alerts (I-13)

The API sends traces to Grafana Cloud over OTLP. There is no vendor SDK: `src/instrument.ts` starts the OpenTelemetry NodeSDK, and every span passes the BR-25 scrubber before it leaves the process. The four I-13 alerts are PromQL rules over the span metrics Grafana Cloud derives from those traces. You create them in Grafana; this file is their source.

## Setup (once per environment)

1. **Grafana Cloud stack → Connections → OpenTelemetry (OTLP).** Note the OTLP endpoint (`https://otlp-gateway-<region>.grafana.net/otlp`) and the instance id, then create an access policy token with the `traces:write` scope.
2. **Vercel → Project → Settings → Environment Variables** (Production, plus Preview if you want preview traces):
   - `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT` = `https://otlp-gateway-<region>.grafana.net/otlp/v1/traces`. Use the full traces path: this is the signal-specific variable.
   - `OTEL_EXPORTER_OTLP_HEADERS` = `Authorization=Basic%20<base64 of "<instance id>:<token>">`. Mark it **Sensitive**. To build the value: `printf '%s:%s' "$ID" "$TOKEN" | base64`.
   - `OTEL_SERVICE_NAME` = `avero-api` (the default).
3. **Application Observability → enable** for the stack, so Grafana generates the `traces_spanmetrics_*` metrics the rules below read.
4. Redeploy. Send a request, then check **Explore → Tempo** for a `avero-api` trace, and **Explore → Prometheus** for `traces_spanmetrics_calls_total`.
5. **Check two things in Explore before creating the rules.** Neither can be confirmed from this repo:
   - **The service label's name.** These queries use `service`; some stacks name it `service_name`. Use whichever `traces_spanmetrics_calls_total` carries.
   - **Whether the alert spans have metrics.** They are INTERNAL spans. If `traces_spanmetrics_calls_total{span_name=~"alert.*|job.*"}` returns nothing after one has fired, the stack only counts server spans. In that case, create those three rules as TraceQL alerts instead (the fallback under each).

Unset endpoint means tracing is off: local, CI and tests export nothing.

## What the API records

| Signal | Where | Span |
|---|---|---|
| 5xx and non-HTTP errors | `HttpExceptionFilter` | The request span gets an `exception` event (type, message, stack, and the cause's), status ERROR, and a `request.id` matching the `X-Request-ID` header and the log line |
| Crashes | `uncaughtExceptionMonitor`, registered in `common/observability/tracing.ts` when tracing starts | `process.crash`, with `crash.origin` set to `uncaughtException` or `unhandledRejection`. The monitor only observes, so Node still exits. The export is best effort, because the process may die before it completes. |
| Asset rejected | `assets/asset-alerts.ts` | `alert.asset_registration_rejected` (`asset.model`, `asset.version`, `asset.missing_count`) |
| Refresh-token reuse | `admin-session.service.ts` | `alert.refresh_token_reuse` |
| Retention ran | `jobs.service.ts`, after a successful run | `job.enquiry_retention` |

Spans are flushed after every response with `waitUntil` from `@vercel/functions`, so Vercel does not freeze the function with spans still unsent.

**BR-25:** before export, every span is scrubbed. The scrubber:
- drops IP, user-agent, `url.query`, `enduser.*` and request and response header attributes;
- cuts the query string from URL attributes;
- masks emails as `[email]` and Bearer tokens, JWTs and Blob tokens as `[token]` in every string, including exception messages, stacks and status messages.

The rules live in `src/lib/span-scrub.ts`.

## Alert rules

Create each one in **Alerting → Alert rules → New alert rule**, with the Prometheus data source of the stack. Evaluate every 1 minute unless stated otherwise.

### 1. 5xx ratio above 1% over 5 minutes

The HTTP instrumentation marks a server span ERROR only for 5xx; 4xx stays UNSET.

```promql
sum(rate(traces_spanmetrics_calls_total{service="avero-api", span_kind="SPAN_KIND_SERVER", status_code="STATUS_CODE_ERROR"}[5m]))
/
sum(rate(traces_spanmetrics_calls_total{service="avero-api", span_kind="SPAN_KIND_SERVER"}[5m]))
> 0.01
```

- Pending period: 5m.
- No data: OK, because no traffic means no errors.
- Investigate in Tempo with `{ resource.service.name = "avero-api" && status = error }`, then search the logs by the span's `request.id`.

### 2. Retention job missed 2 days

The cron runs daily at 03:00 UTC (`vercel.json`). This fires when no successful run has landed in 48 hours.

```promql
(sum(increase(traces_spanmetrics_calls_total{service="avero-api", span_name="job.enquiry_retention"}[2d])) or vector(0)) < 1
```

- Evaluate every 1h, pending period 0.
- No data: Alerting.
- TraceQL fallback: `{ name = "job.enquiry_retention" } | count() ` over 48h, alerting when the count is below 1.

### 3. Refresh-token reuse

Any reuse revokes every session of that admin. One is worth a look.

```promql
sum(increase(traces_spanmetrics_calls_total{service="avero-api", span_name="alert.refresh_token_reuse"}[5m])) > 0
```

- Pending period: 0.
- No data: OK.
- The admin id is in the matching log line (`Refresh token reuse: revoked every session of admin …`), not on the span.
- TraceQL fallback: `{ name = "alert.refresh_token_reuse" }`.

### 4. Asset registration rejected (Q-OB-04)

A rejected version cannot go live. Usually this means an export missed a variant code.

```promql
sum by (span_name) (increase(traces_spanmetrics_calls_total{service="avero-api", span_name="alert.asset_registration_rejected"}[5m])) > 0
```

- Pending period: 0.
- No data: OK.
- The model, version and missing count are span attributes. The first missing codes are in the log line with `event: "asset_registration_rejected"`.
- TraceQL fallback: `{ name = "alert.asset_registration_rejected" }`.

## Source maps

`src/source-maps.ts` calls `module.setSourceMapsSupport(true)`. It is the first import of `src/instrument.ts`, and `main.ts` loads that first, so stacks in logs and span exceptions point at `.ts` lines. tsc emits the `.js.map` files (`"sourceMap": true`). The Docker image also runs `node --enable-source-maps`. Vercel takes no node flags, so the call in code is what applies there. If a Vercel stack still shows `.js` lines, the deployment is missing the `.map` files: check the function's output files in the deployment's Source tab.
