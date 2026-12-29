// End-to-end local integration: real core + real server + fake Stripe fetch.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createHmac } from 'node:crypto';
import * as core from '../src/core/index.mjs';
import { createApp } from '../src/server/app.mjs';
import { createMemoryStore } from '../src/server/store.mjs';
import { createStripeClient } from '../src/server/stripe.mjs';
import { signDownloadToken } from '../src/server/email.mjs';
import { makeTextPdf, makeScannedPdf, SAMPLE_PAPER } from './pdf-fixture.mjs';
import { stubAiResponse } from './stub-pack.mjs';

const SECRET = 'whsec_fake_integration_only';
const DOWNLOAD_SECRET = 'download_fake_integration_only';

function answers(over = {}) {
  return {
    pdfBase64: makeTextPdf(SAMPLE_PAPER, { title: 'CIRCLE paper', author: 'Reva Schwartz' }).toString('base64'),
    filename: 'circle.pdf',
    audience: 'clinical educators',
    duration: '90',
    email: 'lecturer@example.test',
    rightsConfirmed: true,
    ...over,
  };
}

test('real preview -> refuse scan -> checkout -> signed webhook -> pack PDF + signed download', async () => {
  const clock = { t: 1_800_000_000_000 };
  const stripeCalls = [];
  const resendCalls = [];
  const aiCalls = [];
  const fakeFetch = async (url, init) => {
    if (String(url).includes('api.resend.com')) {
      resendCalls.push(JSON.parse(init.body));
      return new Response(JSON.stringify({ id: 'email_fake_int' }),
        { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (String(url).includes('ai.example.test') || String(url).includes('generateContent')) {
      aiCalls.push({ url, init });
      return new Response(JSON.stringify(stubAiResponse(url, { modules: 3 })),
        { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    stripeCalls.push({ url, init });
    return new Response(JSON.stringify({ id: 'cs_fake_int', url: 'https://checkout.stripe.test/int' }),
      { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  const store = createMemoryStore();
  const handler = createApp({
    store, core, now: () => clock.t, fetchImpl: fakeFetch,
    log: { warn() {}, error() {} },
    config: {
      stripeSecretKey: 'sk_test_fake_only', stripeWebhookSecret: SECRET,
      priceStandard: 'price_fake_cohortflow',
      publicBaseUrl: 'https://example.test', downloadLinkSecret: DOWNLOAD_SECRET,
      resendApiKey: 're_fake_only', emailFrom: 'CohortFlow <noreply@example.test>',
      amountCents: 1900,
      aiProvider: 'openai', aiBaseUrl: 'https://ai.example.test',
      aiApiKey: 'fake_ai_key_for_tests_only', aiModel: 'stub-model',
    },
    stripe: createStripeClient({ secretKey: 'sk_test_fake_only', fetchImpl: fakeFetch }),
  });
  const server = createServer(handler);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (path, body, headers = {}) => fetch(base + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
  try {
    const home = await (await fetch(base + '/')).text();
    assert.match(home, /Turn this paper into a workshop/);
    assert.match(home, /US\$19 one-time/);
    const js = await (await fetch(base + '/app.js')).text();
    assert.ok(!js.includes('generateWorkshop'), 'generation logic leaked to client');

    const preview = await (await post('/api/preview', { answers: answers() })).json();
    assert.ok(preview.preview.sampleModule);
    assert.ok(preview.preview.remainingModules >= 1);
    assert.match(preview.citation, /2602\.24055v1/);

    const scanned = await post('/api/checkout', { answers: answers({
      pdfBase64: makeScannedPdf().toString('base64'),
    }) });
    assert.equal(scanned.status, 422);
    assert.equal(stripeCalls.length, 0);

    const noRights = await post('/api/checkout', { answers: answers({ rightsConfirmed: false }) });
    assert.equal(noRights.status, 422);
    assert.equal(stripeCalls.length, 0);

    const co = await (await post('/api/checkout', { answers: answers() })).json();
    assert.equal(co.amountCents, 1900);
    const form = new URLSearchParams(stripeCalls[0].init.body);
    assert.equal(form.get('line_items[0][price]'), 'price_fake_cohortflow');
    assert.ok(!stripeCalls[0].init.body.includes('clinical educators'));
    assert.equal((await fetch(base + '/api/pack', { headers: { Authorization: `Bearer ${co.accessToken}` } })).status, 402);

    const order = await store.getOrder(co.orderId);
    const event = { id: 'evt_fake_int_1', type: 'checkout.session.completed', data: { object: {
      id: order.checkoutSessionId, client_reference_id: order.id, metadata: { orderId: order.id },
      payment_status: 'paid', payment_intent: 'pi_fake_int', amount_total: 1900, currency: 'usd',
      customer_details: { email: 'lecturer@example.test' },
    } } };
    const raw = JSON.stringify(event);
    const t = Math.floor(clock.t / 1000);
    const sig = createHmac('sha256', SECRET).update(`${t}.${raw}`).digest('hex');
    assert.equal((await post('/api/stripe/webhook', raw, { 'Stripe-Signature': `t=${t},v1=${sig}` })).status, 200);
    assert.equal((await post('/api/stripe/webhook', raw, { 'Stripe-Signature': `t=${t},v1=${sig}` })).status, 200);
    assert.equal(resendCalls.length, 1);

    const paid = await (await fetch(base + '/api/pack', { headers: { Authorization: `Bearer ${co.accessToken}` } })).json();
    assert.equal(paid.pack.modules.length, 3);
    assert.equal(paid.pack.generatedBy, 'ai');
    assert.match(paid.pack.title, /CIRCLE in practice/);
    assert.match(paid.pack.citation, /2602\.24055v1/);
    assert.ok(aiCalls.length >= 1);
    assert.ok(!JSON.stringify(aiCalls[0].init.body).includes('lecturer@example.test'));
    const pdfRes = await fetch(base + '/api/pack.pdf', { headers: { Authorization: `Bearer ${co.accessToken}` } });
    assert.equal(pdfRes.status, 200);
    const pdf = Buffer.from(await pdfRes.arrayBuffer());
    assert.equal(pdf.subarray(0, 4).toString(), '%PDF');

    const downloadSig = signDownloadToken(co.orderId, DOWNLOAD_SECRET);
    const signed = await fetch(`${base}/api/download?orderId=${encodeURIComponent(co.orderId)}&sig=${encodeURIComponent(downloadSig)}`);
    assert.equal(signed.status, 200);

    const refund = { id: 'evt_fake_int_refund', type: 'charge.refunded', data: { object: {
      payment_intent: 'pi_fake_int', refunded: true, amount: 1900, amount_refunded: 1900,
    } } };
    const refundRaw = JSON.stringify(refund);
    const refundSig = createHmac('sha256', SECRET).update(`${t}.${refundRaw}`).digest('hex');
    assert.equal((await post('/api/stripe/webhook', refundRaw, { 'Stripe-Signature': `t=${t},v1=${refundSig}` })).status, 200);
    assert.equal((await fetch(`${base}/api/download?orderId=${encodeURIComponent(co.orderId)}&sig=${encodeURIComponent(downloadSig)}`)).status, 403);
  } finally {
    await new Promise((r) => server.close(r));
  }
});
