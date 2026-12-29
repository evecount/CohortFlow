// Optional server-side AI adapter. Unpaid preview never calls this.
// Tests inject fetchImpl and never hit a paid API.
// When env is unset, generation stays extractive and costs $0.

import { LIMITS } from './limits.mjs';
import { generateWorkshop } from './workshop.mjs';

export function aiConfigured(config = {}) {
  return Boolean(config.aiBaseUrl && config.aiApiKey && config.aiModel);
}

export function missingAiEnv(config = {}) {
  const missing = [];
  if (!config.aiBaseUrl) missing.push('COHORTFLOW_AI_BASE_URL');
  if (!config.aiApiKey) missing.push('COHORTFLOW_AI_API_KEY');
  if (!config.aiModel) missing.push('COHORTFLOW_AI_MODEL');
  return missing;
}

function clipInput(text, max) {
  const s = String(text || '');
  return s.length <= max ? s : s.slice(0, max);
}

function parseModelJson(raw) {
  const text = String(raw || '').trim();
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end === -1) throw new Error('AI response was not JSON.');
  return JSON.parse(text.slice(start, end + 1));
}

function citationAllowed(citation, answers) {
  const source = `${answers.extractedText || ''}\n${answers.citation || ''}`;
  const dois = String(citation || '').match(/\b10\.\d{4,9}\/[-._;()/:A-Z0-9]+/gi) || [];
  for (const doi of dois) {
    if (!source.toLowerCase().includes(doi.toLowerCase())) return false;
  }
  const arxiv = String(citation || '').match(/\b\d{4}\.\d{4,5}(?:v\d+)?\b/g) || [];
  for (const id of arxiv) {
    if (!source.includes(id) && !(answers.citationHints?.arxivId || '').includes(id)) return false;
  }
  return true;
}

export async function generatePaidWorkshop(answers, { config = {}, fetchImpl = globalThis.fetch, preview = false } = {}) {
  if (preview || !aiConfigured(config)) {
    return generateWorkshop(answers, { preview });
  }

  const input = clipInput(answers.extractedText, config.aiMaxInputChars || LIMITS.maxAiInputChars);
  const body = {
    model: config.aiModel,
    max_tokens: config.aiMaxOutputTokens || LIMITS.maxAiOutputTokens,
    temperature: 0.2,
    messages: [
      {
        role: 'system',
        content: 'You build a workshop pack from the uploaded document only. Never invent citations, DOIs, arXiv ids, authors, or quotations. If an identifier is not in the document, omit it. Return JSON only.',
      },
      {
        role: 'user',
        content: JSON.stringify({
          audience: answers.audience,
          duration: answers.duration,
          citation: answers.citation,
          document: input,
          schema: {
            title: 'string',
            summary: 'string',
            outcomes: ['string'],
            modules: [{ title: 'string', takeaways: ['string'], exercise: { prompt: 'string', sourceQuote: 'string' }, slides: [{ heading: 'string', bullets: ['string'] }] }],
          },
        }),
      },
    ],
  };

  const res = await fetchImpl(`${String(config.aiBaseUrl).replace(/\/+$/, '')}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.aiApiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const err = new Error(`AI request failed (${res.status})`);
    err.code = 'ai_failed';
    throw err;
  }
  const data = await res.json();
  const content = data?.choices?.[0]?.message?.content;
  const parsed = parseModelJson(content);
  const fallback = generateWorkshop(answers, { preview: false });
  const pack = {
    ...fallback,
    title: parsed.title || fallback.title,
    summary: parsed.summary || fallback.summary,
    outcomes: Array.isArray(parsed.outcomes) && parsed.outcomes.length ? parsed.outcomes.slice(0, 6) : fallback.outcomes,
    modules: Array.isArray(parsed.modules) && parsed.modules.length
      ? parsed.modules.slice(0, fallback.modules.length).map((mod, i) => ({
        ...fallback.modules[i],
        title: mod.title || fallback.modules[i].title,
        takeaways: Array.isArray(mod.takeaways) ? mod.takeaways.slice(0, 5) : fallback.modules[i].takeaways,
        exercise: {
          ...fallback.modules[i].exercise,
          prompt: mod.exercise?.prompt || fallback.modules[i].exercise.prompt,
          sourceQuote: mod.exercise?.sourceQuote || fallback.modules[i].exercise.sourceQuote,
        },
        slides: Array.isArray(mod.slides) ? mod.slides.slice(0, 6) : fallback.modules[i].slides,
      }))
      : fallback.modules,
    citation: answers.citation,
  };
  if (!citationAllowed(pack.citation, answers)) {
    pack.citation = answers.citation;
  }
  return pack;
}
