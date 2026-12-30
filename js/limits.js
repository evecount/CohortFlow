export const LIMITS = Object.freeze({
  maxPdfBytes: 8 * 1024 * 1024,
  maxPdfPages: 40,
  minExtractedChars: 400,
  minCharsPerPage: 40,
  maxExtractedChars: 80_000,
  maxAudienceChars: 120,
  maxFilenameChars: 180,
  previewModuleCount: 1,
});

export const DURATIONS = Object.freeze({
  '90': Object.freeze({ id: '90', label: '90 minutes', minutes: 90, modules: 3 }),
  half_day: Object.freeze({ id: 'half_day', label: 'Half day', minutes: 210, modules: 4 }),
  full_day: Object.freeze({ id: 'full_day', label: 'Full day', minutes: 390, modules: 6 }),
});

export const UNLOCK_TOKEN = 'cf19-6t4n8q';
export const UNLOCK_STORAGE_KEY = 'cohortflow_unlock';
export const STRIPE_PAYMENT_LINK = 'https://buy.stripe.com/bJe4gA7KZfG87FY2WSefC0b';
export const SUPPORT_EMAIL = 'gwen@evecount.com';
export const SAMPLE_PDF_PATH = './sample/2602.24055v1.pdf';
export const SAMPLE_PDF_NAME = '2602.24055v1.pdf';
