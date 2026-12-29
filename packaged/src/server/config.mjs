// Configuration. Values come from environment variables only; no secret
// values live in code. See .env.example for the names.

export const DEFAULTS = Object.freeze({
  amountCents: 1900,
  currency: 'usd',
  checkoutSessionTtlMs: 31 * 60 * 1000, // Stripe requires >= 30 minutes
  webhookToleranceSec: 300,
  maxBodyBytes: 12 * 1024 * 1024, // PDF upload as base64 JSON
  maxWebhookBodyBytes: 512 * 1024,
  trustProxy: false,
  successPath: '/success.html',
  cancelPath: '/?checkout=cancelled',
  aiMaxInputChars: 24_000,
  aiMaxOutputTokens: 4000,
  aiProvider: 'gemini',
  aiModel: 'gemini-3.5-flash-lite',
  rateLimits: Object.freeze({
    preview: Object.freeze({ limit: 20, windowMs: 10 * 60 * 1000 }),
    checkout: Object.freeze({ limit: 10, windowMs: 10 * 60 * 1000 }),
    download: Object.freeze({ limit: 30, windowMs: 10 * 60 * 1000 }),
  }),
});

function positiveInt(value, fallback) {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : fallback;
}

export function configFromEnv(env = process.env) {
  return {
    ...DEFAULTS,
    stripeSecretKey: env.STRIPE_SECRET_KEY || '',
    stripeWebhookSecret: env.STRIPE_WEBHOOK_SECRET || '',
    priceStandard: env.STRIPE_PRICE_COHORTFLOW || '',
    amountCents: positiveInt(env.COHORTFLOW_AMOUNT_CENTS, DEFAULTS.amountCents),
    publicBaseUrl: (env.PUBLIC_BASE_URL || '').replace(/\/+$/, ''),
    port: Number(env.PORT || 3000),
    dataFile: env.DATA_FILE || '',
    trustProxy: env.TRUST_PROXY === '1',
    tursoDatabaseUrl: env.TURSO_DATABASE_URL || '',
    tursoAuthToken: env.TURSO_AUTH_TOKEN || '',
    resendApiKey: env.RESEND_API_KEY || '',
    emailFrom: env.EMAIL_FROM || '',
    downloadLinkSecret: env.DOWNLOAD_LINK_SECRET || '',
    aiProvider: (env.COHORTFLOW_AI_PROVIDER || DEFAULTS.aiProvider).toLowerCase(),
    aiBaseUrl: env.COHORTFLOW_AI_BASE_URL || '',
    aiApiKey: env.COHORTFLOW_AI_API_KEY || env.GEMINI_API_KEY || '',
    aiModel: env.COHORTFLOW_AI_MODEL || DEFAULTS.aiModel,
    aiMaxInputChars: positiveInt(env.COHORTFLOW_AI_MAX_INPUT_CHARS, DEFAULTS.aiMaxInputChars),
    aiMaxOutputTokens: positiveInt(env.COHORTFLOW_AI_MAX_OUTPUT_TOKENS, DEFAULTS.aiMaxOutputTokens),
  };
}

// Names (never values) of the env vars checkout needs but does not have.
export function missingStripeEnv(config) {
  const missing = [];
  if (!config.stripeSecretKey) missing.push('STRIPE_SECRET_KEY');
  if (!config.stripeWebhookSecret) missing.push('STRIPE_WEBHOOK_SECRET');
  if (!config.priceStandard) missing.push('STRIPE_PRICE_COHORTFLOW');
  if (!config.publicBaseUrl) missing.push('PUBLIC_BASE_URL');
  return missing;
}

export function missingAiEnv(config) {
  const missing = [];
  if (!config.aiApiKey) missing.push('COHORTFLOW_AI_API_KEY');
  if (!config.aiModel) missing.push('COHORTFLOW_AI_MODEL');
  if (String(config.aiProvider || 'gemini').toLowerCase() === 'openai' && !config.aiBaseUrl) {
    missing.push('COHORTFLOW_AI_BASE_URL');
  }
  return missing;
}
