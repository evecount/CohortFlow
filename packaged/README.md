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
                  # preview works; checkout 503s until Stripe and AI env vars are set
```

Render (when the owner later chooses to host): set the **root directory** to
`packaged`. Start command: `npm start`. See `docs/HOSTING.md`.

## Shape

- `src/core/` PDF caps and extraction, free structural preview, paid AI workshop
  generation, PDF writer.
- `src/server/` Checkout, webhook, Turso/file/memory store, signed email download.
- `public/` light-mode single page.
- `docs/` generation notes, Stripe layer, hosting.

The paid pack requires the AI adapter (`COHORTFLOW_AI_API_KEY` and model).
Checkout refuses to sell if that key is missing. Preview stays local and costs
**$0** in model fees. Default paid model: `gemini-3.5-flash-lite`, about
US$0.012 per order at the input/output caps. See `docs/GENERATION.md`.

Refund-policy wording is a placeholder for the owner.
