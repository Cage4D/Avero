export type { components, operations, paths } from './generated/api';
export * from './categoryCodes';
export * from './optionCodes';
export * from './errorCodes';

import type { components } from './generated/api';

type Schemas = components['schemas'];

/** Every API response is wrapped in this envelope; `data` holds the payload. */
export type ApiEnvelope<T> = Schemas['ApiEnvelopeDto'] & { data: T };

/** Convenience aliases for commonly used schemas. */
export type Health = Schemas['HealthResponseDto'];
export type AdminUser = Schemas['AdminUserResponseDto'];
export type AdminRole = Schemas['AdminRole'];
export type AdminStatus = Schemas['AdminStatus'];
export type AuthResponse = Schemas['AuthResponseDto'];
export type Model = Schemas['ModelResponseDto'];
export type ModelStatus = Schemas['ModelStatus'];
export type Trim = Schemas['TrimResponseDto'];
export type TrimSpecs = Schemas['TrimSpecsDto'];
export type Currency = Schemas['Currency'];
