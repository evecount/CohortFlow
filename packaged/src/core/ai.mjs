// Capped server-side AI adapter for the paid workshop pack.
// Preview never calls this. Paid generation never falls back to extractive
// sentence reuse. Tests inject fetchImpl and never hit a paid API.
//
// Prompt shape follows the original CohortFlow generate-class-from-pdf flow:
// academic-to-practitioner translation, practical outcomes, exercises, slides.

import { DURATIONS, LIMITS } from './limits.mjs';
import { DISCLAIMER } from './workshop.mjs';

const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta';

export function aiProvider(config = {}) {
  const raw = String(config.aiProvider || 'gemini').toLowerCase();
  return raw === 'openai' ? 'openai' : 'gemini';
}

export function aiConfigured(config = {}) {
  return missingAiEnv(config).length === 0;
}

export function missingAiEnv(config = {}) {
  const missing = [];
  const provider = aiProvider(config);
  if (!config.aiApiKey) missing.push('COHORTFLOW_AI_API_KEY');
  if (!config.aiModel) missing.push('COHORTFLOW_AI_MODEL');
  if (provider === 'openai' && !config.aiBaseUrl) missing.push('COHORTFLOW_AI_BASE_URL');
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

function normalize(text) {
  return String(text || '').replace(/\s+/g, ' ').trim().toLowerCase();
}

function inventedIdentifiers(text, answers) {
  const source = `${answers.extractedText || ''}\n${answers.citation || ''}`;
  const found = [];
  for (const doi of String(text || '').match(/\b10\.\d{4,9}\/[-._;()/:A-Z0-9]+/gi) || []) {
    if (!source.toLowerCase().includes(doi.toLowerCase())) found.push(doi);
  }
  for (const id of String(text || '').match(/\b\d{4}\.\d{4,5}(?:v\d+)?\b/g) || []) {
    if (!source.includes(id) && !(answers.citationHints?.arxivId || '').includes(id)) found.push(id);
  }
  return found;
}

function groundedQuote(source, quote) {
  if (!quote) return true;
  const hay = normalize(source);
  const needle = normalize(quote).replace(/…$/, '');
  return needle.length >= 12 && hay.includes(needle.slice(0, Math.min(needle.length, 80)));
}

function mostlyVerbatim(items, source) {
  const hay = normalize(source);
  const list = (items || []).map(normalize).filter((s) => s.length >= 40);
  if (!list.length) return true;
  const copies = list.filter((s) => hay.includes(s.slice(0, Math.min(s.length, 90))));
  return copies.length / list.length >= 0.7;
}

function agendaFor(duration, modules) {
  const spec = DURATIONS[duration];
  const blocks = [{ minutes: Math.max(10, Math.round(spec.minutes * 0.1)), title: 'Opening and outcomes' }];
  const remain = spec.minutes - blocks[0].minutes - 10;
  const each = Math.max(15, Math.floor(remain / Math.max(modules.length, 1)));
  for (const mod of modules) blocks.push({ minutes: each, title: mod.title, module: mod.n });
  blocks.push({ minutes: 10, title: 'Close and next steps' });
  return blocks;
}

function asString(value, max = 800) {
  return String(value || '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function asList(value, maxItems, maxLen) {
  if (!Array.isArray(value)) return [];
  return value.map((item) => asString(item, maxLen)).filter(Boolean).slice(0, maxItems);
}

export function normalizePaidPack(parsed, answers) {
  const spec = DURATIONS[answers.duration];
  if (!spec) throw new Error('Invalid workshop length');
  const modulesIn = Array.isArray(parsed?.modules) ? parsed.modules : [];
  const modules = modulesIn.slice(0, spec.modules).map((mod, i) => ({
    n: i + 1,
    title: asString(mod.title, 120) || `Module ${i + 1}`,
    minutes: Math.max(15, Math.floor((spec.minutes - 20) / spec.modules)),
    takeaways: asList(mod.takeaways || mod.keyTakeaways, 5, 280),
    exercise: {
      title: asString(mod.exercise?.title || `Exercise ${i + 1}`, 120),
      prompt: asString(mod.exercise?.prompt || mod.applicationExercise, 600),
      debrief: asString(mod.exercise?.debrief, 400),
      sourceQuote: asString(mod.exercise?.sourceQuote, 280),
    },
    slides: (Array.isArray(mod.slides) ? mod.slides : mod.slidesOutline || []).slice(0, 6).map((slide) => ({
      heading: asString(slide.heading, 120),
      bullets: asList(slide.bullets || slide.bulletPoints, 5, 200),
      visualDescription: asString(slide.visualDescription, 200),
    })).filter((slide) => slide.heading && slide.bullets.length),
  }));

  return {
    title: asString(parsed?.title || parsed?.courseTitle, 160) || answers.sourceTitle || 'Workshop pack',
    audience: answers.audience,
    duration: spec.id,
    durationLabel: spec.label,
    minutes: spec.minutes,
    citation: answers.citation,
    citationHints: answers.citationHints || {},
    summary: asString(parsed?.summary || parsed?.executiveSummary, 700),
    outcomes: asList(parsed?.outcomes || parsed?.targetOutcomes, 6, 240),
    agenda: agendaFor(answers.duration, modules),
    modules,
    facilitatorNotes: asString(parsed?.facilitatorNotes, 700),
    disclaimer: DISCLAIMER,
    groundedIn: answers.filename || 'uploaded PDF',
    pageCount: answers.pageCount,
    generatedBy: 'ai',
  };
}

export function assertPaidPackQuality(pack, answers) {
  const spec = DURATIONS[answers.duration];
  const source = answers.extractedText || '';
  if (!pack.summary || pack.summary.length < 80) throw new Error('Paid pack summary is too thin.');
  if ((pack.outcomes || []).length < 3) throw new Error('Paid pack needs at least three learning outcomes.');
  if ((pack.modules || []).length < spec.modules) throw new Error('Paid pack is missing modules for this workshop length.');
  if (mostlyVerbatim(pack.outcomes, source)) throw new Error('Paid pack outcomes mostly repeat the source sentences.');
  const takeaways = pack.modules.flatMap((m) => m.takeaways);
  if (mostlyVerbatim(takeaways, source)) throw new Error('Paid pack takeaways mostly repeat the source sentences.');
  for (const mod of pack.modules) {
    if (mod.takeaways.length < 2) throw new Error('Each module needs rewritten takeaways.');
    if (!mod.exercise?.prompt || mod.exercise.prompt.length < 40) throw new Error('Each module needs a practical exercise.');
    if ((mod.slides || []).length < 2) throw new Error('Each module needs a slide outline.');
    if (mod.exercise.sourceQuote && !groundedQuote(source, mod.exercise.sourceQuote)) {
      throw new Error('Exercise quote is not in the uploaded document.');
    }
  }
  const blob = JSON.stringify(pack);
  const invented = inventedIdentifiers(blob, answers);
  if (invented.length) throw new Error('Paid pack invented a citation that is not in the document.');
  if (pack.citation !== answers.citation) throw new Error('Paid pack citation must come from the uploaded document.');
}

function instructionalPrompt(answers, documentText) {
  const spec = DURATIONS[answers.duration];
  return `You are an elite Instructional Designer specializing in Academic-to-Practitioner translation.

Turn the uploaded paper into a workshop pack a lecturer would pay for. Do not merely repeat sentences from the paper. Translate jargon into teaching language for the named audience.

Audience: ${answers.audience}
Workshop length: ${spec.label} (${spec.minutes} minutes)
Required modules: ${spec.modules}
Source citation to keep exactly (do not invent authors, DOIs, or arXiv ids): ${answers.citation}

Paper text:
${documentText}

Return JSON only with this shape:
{
  "title": "workshop title",
  "summary": "plain-language summary of why this paper matters to the audience",
  "outcomes": ["Participants can ...", "...", "..."],
  "facilitatorNotes": "how to run the session",
  "modules": [
    {
      "title": "module title",
      "takeaways": ["rewritten teaching point", "rewritten teaching point"],
      "exercise": {
        "title": "exercise name",
        "prompt": "what participants do",
        "debrief": "what the facilitator listens for",
        "sourceQuote": "short quote copied from the paper"
      },
      "slides": [
        { "heading": "slide title", "bullets": ["bullet", "bullet"], "visualDescription": "suggested visual" }
      ]
    }
  ]
}

Rules:
1. Write ${spec.modules} modules that fit the time.
2. Outcomes and takeaways must be rewritten for teaching, not pasted from the paper.
3. Each exercise must be practical for the audience.
4. sourceQuote must appear in the paper text. If you cannot quote, omit it.
5. Never invent citations, statistics, authors, DOIs, or arXiv ids.`;
}

async function callOpenAi({ config, fetchImpl, prompt, maxTokens }) {
  const res = await fetchImpl(`${String(config.aiBaseUrl).replace(/\/+$/, '')}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.aiApiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: config.aiModel,
      max_tokens: maxTokens,
      temperature: 0.3,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: 'Return valid JSON only. Never invent citations.' },
        { role: 'user', content: prompt },
      ],
    }),
  });
  if (!res.ok) {
    const err = new Error(`AI request failed (${res.status})`);
    err.code = 'ai_failed';
    throw err;
  }
  const data = await res.json();
  return data?.choices?.[0]?.message?.content;
}

async function callGemini({ config, fetchImpl, prompt, maxTokens }) {
  const base = String(config.aiBaseUrl || GEMINI_BASE).replace(/\/+$/, '');
  const model = encodeURIComponent(config.aiModel);
  const res = await fetchImpl(`${base}/models/${model}:generateContent`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': config.aiApiKey,
    },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.3,
        maxOutputTokens: maxTokens,
        responseMimeType: 'application/json',
        thinkingConfig: { thinkingBudget: 0 },
      },
    }),
  });
  if (!res.ok) {
    const err = new Error(`AI request failed (${res.status})`);
    err.code = 'ai_failed';
    throw err;
  }
  const data = await res.json();
  return data?.candidates?.[0]?.content?.parts?.map((p) => p.text).join('') || '';
}

export async function generatePaidWorkshop(answers, { config = {}, fetchImpl = globalThis.fetch, preview = false } = {}) {
  if (preview) {
    const err = new Error('Preview does not use the paid AI adapter.');
    err.code = 'preview_no_ai';
    throw err;
  }
  if (!aiConfigured(config)) {
    const err = new Error('Paid workshop generation is not configured.');
    err.code = 'ai_not_configured';
    throw err;
  }

  const input = clipInput(answers.extractedText, config.aiMaxInputChars || LIMITS.maxAiInputChars);
  const maxTokens = config.aiMaxOutputTokens || LIMITS.maxAiOutputTokens;
  const prompt = instructionalPrompt(answers, input);
  const raw = aiProvider(config) === 'openai'
    ? await callOpenAi({ config, fetchImpl, prompt, maxTokens })
    : await callGemini({ config, fetchImpl, prompt, maxTokens });
  const pack = normalizePaidPack(parseModelJson(raw), answers);
  assertPaidPackQuality(pack, answers);
  return pack;
}
