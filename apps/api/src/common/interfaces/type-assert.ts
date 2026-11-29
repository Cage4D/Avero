/** `true` when A and B are mutually assignable. */
export type Same<A, B> = [A] extends [B]
    ? [B] extends [A]
        ? true
        : false
    : false;

/** Compiles only when T is `true`: `export type X = Assert<Same<A, B>>`. */
export type Assert<T extends true> = T;
