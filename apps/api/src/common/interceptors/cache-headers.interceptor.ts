import {
    CallHandler,
    ExecutionContext,
    Injectable,
    NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Response } from 'express';
import { Observable, tap } from 'rxjs';
import { EtagContext, type EtagSlot } from '../cache/etag-context.js';
import {
    CACHE_CLASS_METADATA,
    CACHE_CLASSES,
    CACHE_CONTROL_HEADER,
    CacheClassName,
    ETAG_HEADER,
    NO_STORE,
} from '../enums/cache.js';

/**
 * Pipeline step 9 (S-23). Sets `no-store` before the handler so errors keep
 * it, then on success applies the route's `@CacheClass` and the ETag a service
 * supplied through `EtagContext`. Express answers a matching `If-None-Match`
 * with 304 and no body (`req.fresh` in `res.send`), because Nest resets the
 * status to the route's code just before it replies.
 */
@Injectable()
export class CacheHeadersInterceptor implements NestInterceptor {
    constructor(private readonly reflector: Reflector) {}

    intercept(
        context: ExecutionContext,
        next: CallHandler,
    ): Observable<unknown> {
        const response = context.switchToHttp().getResponse<Response>();
        response.setHeader(CACHE_CONTROL_HEADER, NO_STORE);

        const cacheClass = this.reflector.getAllAndOverride<
            CacheClassName | undefined
        >(CACHE_CLASS_METADATA, [context.getHandler(), context.getClass()]);

        return new Observable((subscriber) => {
            const slot: EtagSlot = {};
            return EtagContext.run(slot, () =>
                next
                    .handle()
                    .pipe(
                        tap(() => {
                            if (!cacheClass) return;
                            response.setHeader(
                                CACHE_CONTROL_HEADER,
                                CACHE_CLASSES[cacheClass],
                            );
                            if (slot.tag) {
                                response.setHeader(ETAG_HEADER, slot.tag);
                            }
                        }),
                    )
                    .subscribe(subscriber),
            );
        });
    }
}
