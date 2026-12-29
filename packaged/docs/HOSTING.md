# Hosting notes (not deployed)

This pass does not deploy, publish, or register a webhook.

When the owner later hosts the packaged product:

- Render root directory: **`packaged`**
- Build: none (zero npm dependencies)
- Start: `npm start` (`node src/server/main.mjs`)
- Node 24
- Set Turso vars so free-tier restarts keep orders
- Set Resend vars and verify one domain before expecting email
- Keep promo codes off on the Stripe price

The original Next.js app at the repository root is a separate tree and is not
the Render root for this product.
