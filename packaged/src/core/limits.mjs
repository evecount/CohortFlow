// Input and generation caps. Unpaid visitors cannot exceed these, and paid
// generation stays inside them too. See docs/GENERATION.md.

export const LIMITS = Object.freeze({
  maxPdfBytes: 8 * 1024 * 1024,
  maxPdfPages: 40,
  minExtractedChars: 400,
  minCharsPerPage: 40,
  maxExtractedChars: 80_000,
  maxAudienceChars: 120,
  maxEmailChars: 200,
  maxFilenameChars: 180,
  maxAiInputChars: 24_000,
  maxAiOutputTokens: 2500,
  previewModuleCount: 1,
});

export const DURATIONS = Object.freeze({
  '90': Object.freeze({ id: '90', label: '90 minutes', minutes: 90, modules: 3 }),
  half_day: Object.freeze({ id: 'half_day', label: 'Half day', minutes: 210, modules: 4 }),
  full_day: Object.freeze({ id: 'full_day', label: 'Full day', minutes: 390, modules: 6 }),
});
