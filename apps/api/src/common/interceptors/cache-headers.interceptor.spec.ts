import type { CallHandler, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { lastValueFrom, Observable, throwError } from 'rxjs';
import { EtagContext } from '../cache/etag-context.js';
import { CacheClass } from '../decorators/cache-class.decorator.js';
import {
    CACHE_CLASSES,
    CACHE_CONTROL_HEADER,
    ETAG_HEADER,
    NO_STORE,
} from '../enums/cache.js';
import { CacheHeadersInterceptor } from './cache-headers.interceptor.js';

class PlainController {
    plain(): void {}
}

class RouteController {
    @CacheClass('catalogue')
    catalogue(): void {}

    @CacheClass('build')
    build(): void {}
}

@CacheClass('journal')
class ClassLevelController {
    inherited(): void {}

    @CacheClass('manifest')
    overridden(): void {}
}

const TAG = 'W/"abc"';

describe('CacheHeadersInterceptor', () => {
    const interceptor = new CacheHeadersInterceptor(new Reflector());
    const etag = new EtagContext();
    let headers: Map<string, string>;

    const contextFor = <C extends object>(
        controller: new () => C,
        method: keyof C,
    ): ExecutionContext => {
        const response = {
            setHeader: (name: string, value: string) => {
                headers.set(name, value);
            },
        };
        return {
            switchToHttp: () => ({ getResponse: () => response }),
            getHandler: () => (controller.prototype as C)[method],
            getClass: () => controller,
        } as unknown as ExecutionContext;
    };

    /** A handler that resolves later and supplies `tag` the way a service would. */
    const handlerSetting = (tag?: string): CallHandler => ({
        handle: () =>
            new Observable((subscriber) => {
                void Promise.resolve().then(() => {
                    if (tag) etag.set(tag);
                    subscriber.next({ ok: true });
                    subscriber.complete();
                });
            }),
    });

    const run = <C extends object>(
        controller: new () => C,
        method: keyof C,
        next: CallHandler,
    ) =>
        lastValueFrom(
            interceptor.intercept(contextFor(controller, method), next),
        );

    beforeEach(() => {
        headers = new Map();
    });

    it('sends no-store and no ETag for a route without a class', async () => {
        await run(PlainController, 'plain', handlerSetting(TAG));
        expect(headers.get(CACHE_CONTROL_HEADER)).toBe(NO_STORE);
        expect(headers.has(ETAG_HEADER)).toBe(false);
    });

    it('sends the route class and the supplied ETag', async () => {
        const body = await run(
            RouteController,
            'catalogue',
            handlerSetting(TAG),
        );
        expect(body).toEqual({ ok: true });
        expect(headers.get(CACHE_CONTROL_HEADER)).toBe(CACHE_CLASSES.catalogue);
        expect(headers.get(ETAG_HEADER)).toBe(TAG);
    });

    it('sends the class without an ETag when none is supplied', async () => {
        await run(RouteController, 'build', handlerSetting());
        expect(headers.get(CACHE_CONTROL_HEADER)).toBe(CACHE_CLASSES.build);
        expect(headers.has(ETAG_HEADER)).toBe(false);
    });

    it('applies a controller-level class, overridable per route', async () => {
        await run(ClassLevelController, 'inherited', handlerSetting());
        expect(headers.get(CACHE_CONTROL_HEADER)).toBe(CACHE_CLASSES.journal);

        await run(ClassLevelController, 'overridden', handlerSetting());
        expect(headers.get(CACHE_CONTROL_HEADER)).toBe(CACHE_CLASSES.manifest);
    });

    it('sets no-store before the handler runs, so errors keep it', async () => {
        const failing: CallHandler = {
            handle: () => throwError(() => new Error('boom')),
        };
        await expect(
            run(RouteController, 'catalogue', failing),
        ).rejects.toThrow('boom');
        expect(headers.get(CACHE_CONTROL_HEADER)).toBe(NO_STORE);
        expect(headers.has(ETAG_HEADER)).toBe(false);
    });
});
