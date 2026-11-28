import { AsyncLocalStorage } from 'node:async_hooks';
import { Injectable } from '@nestjs/common';
import { ETAG_OUTSIDE_REQUEST } from '../enums/cache.js';

export interface EtagSlot {
    tag?: string;
}

const storage = new AsyncLocalStorage<EtagSlot>();

/**
 * Per-request slot through which a service hands its ETag to
 * `CacheHeadersInterceptor`, so services never touch Express.
 * Build the tag with a recipe from `lib/etag.ts`.
 */
@Injectable()
export class EtagContext {
    /** Runs `fn` (and everything it awaits) against `slot`. */
    static run<T>(slot: EtagSlot, fn: () => T): T {
        return storage.run(slot, fn);
    }

    set(tag: string): void {
        const slot = storage.getStore();
        if (!slot) throw new Error(ETAG_OUTSIDE_REQUEST);
        slot.tag = tag;
    }
}
