/** A file as both the E-34 request and a stored D-12 row describe it. */
export interface RegisteredFile {
    tier: string;
    url: string;
    bytes: number;
}

export interface Registration {
    environmentUrl: string;
    files: readonly RegisteredFile[];
}

const key = ({ tier, url, bytes }: RegisteredFile) => `${tier} ${url} ${bytes}`;

/**
 * S-16 step 2: an E-34 call is a replay of a stored version when it names the
 * same environment URL and exactly the same files (tier, URL, size). A replay
 * answers 200 with the stored version; anything else is VERSION_TAKEN.
 */
export const isReplay = (
    stored: Registration,
    request: Registration,
): boolean => {
    if (stored.environmentUrl !== request.environmentUrl) return false;
    if (stored.files.length !== request.files.length) return false;
    const keys = new Set(stored.files.map(key));
    return request.files.every((file) => keys.has(key(file)));
};
