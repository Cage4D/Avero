/**
 * Comparator over keys in priority order: the first key that differs decides.
 * Gives the deterministic ordering E-03's payload digest depends on.
 */
export const byKeys =
    <T>(...keys: ((item: T) => string | number)[]) =>
    (a: T, b: T): number => {
        for (const key of keys) {
            const x = key(a);
            const y = key(b);
            if (x !== y) return x < y ? -1 : 1;
        }
        return 0;
    };
