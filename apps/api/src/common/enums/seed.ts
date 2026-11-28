/** Local-only seed credentials, mirrored in `.env.example`. Refused when APP_ENV=production (Q-OP-07). */
export const DEFAULT_SEED_ADMIN_EMAIL = 'admin@avero.local';

export const DEFAULT_SEED_ADMIN_PASSWORD = 'change-me-locally';

export const DEFAULT_SEED_ADMIN_NAME = 'AVERO Admin';

export const SEED_DEFAULT_CREDENTIALS_REFUSED =
    'Refusing to seed the default admin credentials when APP_ENV=production. Set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD.';

export const SEED_DEMO_REFUSED =
    'Refusing SEED_DEMO when APP_ENV=production: demo builds and enquiries are for local work only.';
