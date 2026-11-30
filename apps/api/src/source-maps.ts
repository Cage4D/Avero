import { setSourceMapsSupport } from 'node:module';

// I-13: stack traces (logs and span exceptions) point at the TypeScript
// source through the `.js.map` files tsc emits next to `dist/` and, on
// Vercel, next to the compiled `src/`. Imported first by `instrument.ts`, so
// it covers every module loaded after it. The Docker image also passes
// `--enable-source-maps`; this makes Vercel, which takes no node flags, match.
setSourceMapsSupport(true);
