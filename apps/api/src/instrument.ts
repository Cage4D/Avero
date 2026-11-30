import './source-maps.js';
import 'dotenv/config';
import { startTracing } from './common/observability/tracing.js';

export const stopTracing = startTracing();
