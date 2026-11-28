import type { CategoryCode } from './categoryCodes';

// Canonical option codes, each mapped to its category (Phase 3 §8, Phase 6 I-14).
// Every code is the exact Blender material-variant name. The API seed is typed
// against this list, so adding or removing a code here fails the API typecheck
// until the seed matches.
export const OPTION_CODES = {
  'paint-obsidian-black': 'paint',
  'paint-titanium-silver': 'paint',
  'paint-ivory-pearl': 'paint',
  'wheel-21-carbon': 'wheels',
  'wheel-21-forged-graphite': 'wheels',
  'trim-ivory-leather': 'interior',
  'pkg-performance': 'package',
  'brakes-carbon-ceramic': 'package',
} as const satisfies Record<string, CategoryCode>;

export type OptionCode = keyof typeof OPTION_CODES;
