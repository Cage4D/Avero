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
export type AdminProfile = Schemas['AdminProfileDto'];
export type AdminRole = Schemas['AdminRole'];
export type AdminSession = Schemas['AdminSessionResponseDto'];
export type AdminLogin = Schemas['AdminLoginDto'];
export type Model = Schemas['ModelResponseDto'];
export type ModelStatus = Schemas['ModelStatus'];
export type Trim = Schemas['TrimResponseDto'];
export type TrimSpecs = Schemas['TrimSpecsDto'];
export type Currency = Schemas['Currency'];
export type SavedBuild = Schemas['BuildResponseDto'];
export type EnquiryType = Schemas['EnquiryType'];
export type EnquiryStatus = Schemas['EnquiryStatus'];
export type Showroom = Schemas['Showroom'];
export type CreateEnquiry = Schemas['CreateEnquiryDto'];
export type EnquiryReceipt = Schemas['EnquiryReceiptDto'];
export type EnquiryListItem = Schemas['EnquiryListItemDto'];
export type EnquiryPage = Schemas['EnquiryPageDto'];
export type EnquiryDetail = Schemas['EnquiryDetailDto'];
export type EnquiryNote = Schemas['EnquiryNoteDto'];
export type UpdateEnquiry = Schemas['UpdateEnquiryDto'];
