# CohortFlow workshop pack (packaged)

One-time US$19 product for a lecturer or trainer: upload a text PDF, set the
audience and workshop length, preview the first module, then pay once for a
downloadable workshop pack (learning outcomes, agenda, exercises, slide
outline).

The original Next.js academy app in the repository root is unchanged.

**Not launched.** No deploy, no live webhook, no real payment.

## Run locally

Node 24, zero npm dependencies.

```sh
cd packaged
npm test
npm start         # http://localhost:3000
                  # preview works; checkout 503s until Stripe env vars are set
```

Render (when the owner later chooses to host): set the **root directory** to
`packaged`. Start command: `npm start`. See `docs/HOSTING.md`.

## Shape

- `src/core/` PDF caps and extraction, grounded workshop generation, PDF writer,
  optional AI adapter.
- `src/server/` Checkout, webhook, Turso/file/memory store, signed email download.
- `public/` light-mode single page.
- `docs/` generation notes, Stripe layer, hosting.

Default generation is extractive and costs **$0** in model fees. The optional
AI adapter is off unless `COHORTFLOW_AI_BASE_URL`, `COHORTFLOW_AI_API_KEY` and
`COHORTFLOW_AI_MODEL` are set. Preview never calls it.

Refund-policy wording is a placeholder for the owner.
