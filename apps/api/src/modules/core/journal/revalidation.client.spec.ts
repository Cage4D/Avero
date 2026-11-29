import type { ConfigService } from '@nestjs/config';
import { REVALIDATE_TIMEOUT_MS } from '../../../common/enums/journal.js';
import { RevalidationClient } from './revalidation.client.js';

const URL_ = 'https://www.avero.example/api/revalidate';
const REQUEST = { tags: ['journal'], paths: ['/journal'] };

const client = (env: Record<string, string | undefined>) =>
    new RevalidationClient({
        get: (key: string) => env[key],
    } as unknown as ConfigService);

describe('RevalidationClient (I-08)', () => {
    const fetchMock = jest.fn();
    const realFetch = global.fetch;

    beforeEach(() => {
        fetchMock.mockReset();
        global.fetch = fetchMock;
    });

    afterAll(() => {
        global.fetch = realFetch;
        jest.restoreAllMocks();
    });

    it('is a no-op without REVALIDATE_URL', async () => {
        await expect(client({}).send(REQUEST)).resolves.toBe(false);
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('posts the payload with the bearer secret and a timeout', async () => {
        fetchMock.mockResolvedValue({ ok: true, status: 200 });
        const timeout = jest.spyOn(AbortSignal, 'timeout');
        await expect(
            client({ REVALIDATE_URL: URL_, REVALIDATE_SECRET: 's3cret' }).send(
                REQUEST,
            ),
        ).resolves.toBe(true);
        const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
        expect(url).toBe(URL_);
        expect(init).toMatchObject({
            method: 'POST',
            body: JSON.stringify(REQUEST),
            headers: { authorization: 'Bearer s3cret' },
        });
        expect(timeout).toHaveBeenCalledWith(REVALIDATE_TIMEOUT_MS);
    });

    it('retries once after a non-2xx answer', async () => {
        fetchMock
            .mockResolvedValueOnce({ ok: false, status: 502 })
            .mockResolvedValueOnce({ ok: true, status: 200 });
        await expect(
            client({ REVALIDATE_URL: URL_ }).send(REQUEST),
        ).resolves.toBe(true);
        expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('gives up after two failed attempts without throwing', async () => {
        fetchMock.mockRejectedValue(
            Object.assign(new Error('timed out'), { name: 'TimeoutError' }),
        );
        await expect(
            client({ REVALIDATE_URL: URL_ }).send(REQUEST),
        ).resolves.toBe(false);
        expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('survives a non-Error rejection', async () => {
        fetchMock.mockRejectedValue('boom');
        await expect(
            client({ REVALIDATE_URL: URL_ }).send(REQUEST),
        ).resolves.toBe(false);
    });
});
