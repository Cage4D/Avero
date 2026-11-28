import { SetMetadata } from '@nestjs/common';
import { CACHE_CLASS_METADATA, CacheClassName } from '../enums/cache.js';

/** Sends the route's Phase 4 cache class; routes without one are `no-store`. */
export const CacheClass = (name: CacheClassName) =>
    SetMetadata(CACHE_CLASS_METADATA, name);
