import type { Request } from 'express';
import { parse } from 'cookie';

/** Reads one request cookie on demand; Express 5 does not parse cookies itself. */
export const readCookie = (req: Request, name: string): string | undefined => {
    const header = req.headers.cookie;
    return header ? parse(header)[name] : undefined;
};
