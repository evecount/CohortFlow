# Generation, caps, and cost

## Buyer input

- Text PDF, max **8 MB** and **40 pages**
- Audience, workshop length (`90`, `half_day`, `full_day`)
- Email for the download link
- Required confirmation that the buyer has the right to upload the document

Unreadable, encrypted, oversized, over-page, and scanned / low-text PDFs are
refused on preview and checkout. Nothing is charged.

## Grounding

The pack is built from text extracted on this server. Takeaways are sentences
from the document. Citations use only identifiers found in the file (PDF info,
arXiv id, DOI). Missing identifiers are omitted; they are never invented.

## Preview vs paid

The free preview returns citation, outcomes, agenda, and the first module only.
Paid download returns the full pack as JSON and as a PDF.

Preview never calls the optional AI adapter, so unpaid visitors cannot run up
model cost.

## AI adapter (optional)

If the three `COHORTFLOW_AI_*` variables are set, **paid** generation may call
an OpenAI-compatible `/chat/completions` endpoint. Input is capped
(`COHORTFLOW_AI_MAX_INPUT_CHARS`, default 24000) and output tokens are capped
(`COHORTFLOW_AI_MAX_OUTPUT_TOKENS`, default 2500). Tests stub `fetch` and never
call a paid API.

If generation fails after payment, the order stays paid. The buyer can retry
from the pack page without paying again.

## Expected per-order cost

| Path | Model cost |
| --- | --- |
| Default extractive generation | **US$0** |
| Optional AI, one paid call at the caps above | roughly **US$0.01 or less** on a small flash-class model; confirm against the chosen provider before enabling |

Hosting target remains Render + Turso + Resend free tiers. This pass does not
deploy.
