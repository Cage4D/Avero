// Canonical option codes, each mapped to its category code (Phase 3 §8, Phase 6 I-14).
// Every code is the exact Blender material-variant name. The API's catalogue
// integration test fails when the seeded catalogue differs from this list.
export const OPTION_CODES = {
  'paint-obsidian-black': 'paint',
  'paint-titanium-silver': 'paint',
  'paint-ivory-pearl': 'paint',
  'wheel-21-carbon': 'wheels',
  'wheel-21-forged-graphite': 'wheels',
  'trim-ivory-leather': 'interior',
  'pkg-performance': 'package',
  'brakes-carbon-ceramic': 'package',
} as const;

export type OptionCode = keyof typeof OPTION_CODES;
