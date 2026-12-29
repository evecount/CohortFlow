// Entry point: node src/server/main.mjs
// Health, preview and static files work with no Stripe env at all; checkout
// fails clearly (503, naming the missing vars) until Stripe is configured.

import { createServer } from 'node:http';
import * as core from '../core/index.mjs';
import { createApp } from './app.mjs';
import { configFromEnv, missingAiEnv, missingStripeEnv } from './config.mjs';
import { missingEmailEnv } from './email.mjs';
import { createStoreFromEnv } from './store.mjs';

const config = configFromEnv();
const store = await createStoreFromEnv(process.env);
if (config.tursoDatabaseUrl && config.tursoAuthToken) {
  console.log('Using Turso HTTP store for orders and webhook events.');
} else if (!config.dataFile) {
  console.warn('DATA_FILE is not set: orders live in memory and vanish on restart.');
}
const missing = missingStripeEnv(config);
if (missing.length) console.warn(`Stripe not configured yet (missing: ${missing.join(', ')}). Checkout will return 503.`);
const missingMail = missingEmailEnv(config);
if (missingMail.length) {
  console.warn(`Download email not configured yet (missing: ${missingMail.join(', ')}). Payment can still unlock the in-browser pack.`);
}
const missingAi = missingAiEnv(config);
if (missingAi.length) {
  console.warn(`AI adapter not configured yet (missing: ${missingAi.join(', ')}). Checkout will return 503; extractive fallback is not sold.`);
}

const server = createServer(createApp({ store, core, config }));
server.listen(config.port, () => console.log(`CohortFlow listening on port ${config.port}`));
