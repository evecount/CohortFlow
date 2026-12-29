# CohortFlow server and Stripe layer

Same Eve Count one-time pattern as FitYear / workbook-factory: Checkout Session,
signature-verified webhook, confirmed-payment fulfilment, HMAC-signed download
email, Turso persistence. No subscriptions.

Nothing here has been deployed. No webhook has been registered.

## Price

- Product: `prod_VtiwerrbMRQ1Tr`
- Price: `price_1UrvUJJX7P4FcFtYaav3Lpkl`
- Amount: 1900 cents, `usd`
- Env: `STRIPE_PRICE_COHORTFLOW`, `COHORTFLOW_AMOUNT_CENTS`

The server chooses the price. Quantity 1. Promo codes stay off. Payment methods
are left to the Dashboard.

## Rules

- PDF is validated before checkout. Scanned files never reach Stripe.
- Checkout also requires the AI adapter. A missing key returns 503; the product does not sell an extractive fallback pack.
- Answers, extracted text, and email stay on the server. Stripe metadata carries
  `orderId` only.
- Fulfil only when `payment_status` is `paid` and amount/currency match.
- Full refund revokes the token and the signed link. Partial refund does not.
- After payment, Resend emails an HMAC-signed link. The signature is over the
  order ID only.

## Webhook

`POST /api/stripe/webhook`

Events: `checkout.session.completed`, `checkout.session.async_payment_succeeded`,
`checkout.session.expired`, `charge.refunded`, `payment_intent.payment_failed`.

## Env names

See `.env.example`. Real values belong in the host secret store.
