// Deterministic workshop pack from extracted PDF text.
// Every takeaway, exercise prompt and slide bullet is grounded in a sentence
// or heading that appears in the uploaded document. Citations are never invented.

import { DURATIONS, LIMITS } from './limits.js';

export const DISCLAIMER =
  'This workshop pack is a teaching aid built from the uploaded document with deterministic local parsing and rules. It is not a substitute for reading the source, and it does not invent citations.';

const BOILERPLATE_HEADING = /authors?\s+suppressed\s+due\s+to\s+excessive\s+length/i;
const FUNCTION_WORDS = new Set([
  'a', 'an', 'the', 'of', 'and', 'or', 'for', 'to', 'in', 'on', 'at', 'by', 'from', 'with', 'as', 'into', 'over',
]);

export function isBoilerplateHeading(line) {
  const text = String(line || '').replace(/\s+/g, ' ').trim();
  if (!text) return true;
  if (BOILERPLATE_HEADING.test(text)) return true;
  if (/^\d+\s+authors?\s+suppressed/i.test(text)) return true;
  return false;
}

function sentences(text) {
  const out = [];
  for (const para of String(text || '').split(/\n+/)) {
    const cleaned = para.replace(/\s+/g, ' ').trim();
    if (!cleaned) continue;
    if (isBoilerplateHeading(cleaned)) continue;
    const parts = cleaned.split(/(?<=[.!?])\s+(?=[A-Z0-9])/);
    for (const part of parts) {
      const s = part.replace(/^abstract\.\s*/i, '').trim();
      if (s.length >= 40 && s.length <= 320 && /[A-Za-z]{4}/.test(s) && /[.!?]$/.test(s)) out.push(s);
    }
  }
  return out;
}

function looksLikeAuthorLine(line) {
  if (/\barXiv:|\bdoi:/i.test(line)) return true;
  if (/@/.test(line)) return true;
  const words = line.split(/\s+/);
  const titled = words.filter((w) => /^[A-Z][a-z'’-]+$/.test(w)).length;
  return words.length >= 3 && words.length <= 14 && titled >= 3 && !/\d/.test(line);
}

function looksLikeRunningHeader(line, skipTitle) {
  const compact = line.replace(/\s+/g, ' ').trim();
  if (/^\d+$/.test(compact)) return true;
  if (skipTitle) {
    const title = skipTitle.replace(/\s+/g, ' ').trim();
    if (title && compact.toLowerCase().startsWith(title.toLowerCase().slice(0, 24)) && /\d+$/.test(compact)) {
      return true;
    }
  }
  return false;
}

function headingFromNumberedLine(line) {
  const match = String(line || '').trim().match(/^(\d+(?:\.\d+)*)\s+(.+)$/);
  if (!match) return '';
  let rest = match[2].replace(/\s+/g, ' ').trim();
  rest = rest.replace(BOILERPLATE_HEADING, ' ').replace(/\s+/g, ' ').trim();
  if (!rest || /^[^A-Za-z]/.test(rest) || /^[a-z]/.test(rest)) return '';
  if (!/[A-Za-z]{3}/.test(rest)) return '';
  if (rest.length <= 90 && !/[.!?].+\s/.test(rest) && rest.split(' ').length <= 12) {
    const shortTitle = rest.replace(/[.:]+$/, '');
    return /[A-Za-z]{3}/.test(shortTitle) ? shortTitle : '';
  }
  const words = rest.split(' ');
  const kept = [];
  for (let i = 0; i < words.length; i += 1) {
    const word = words[i];
    const bare = word.replace(/[^A-Za-z0-9'-]/g, '');
    if (!bare) continue;
    if (kept.length >= 2 && /^[A-Z]/.test(bare) && !FUNCTION_WORDS.has(kept[kept.length - 1].toLowerCase())) {
      const following = words[i + 1] || '';
      const continuation = /^[A-Z][a-z]+$/.test(bare) && bare.length <= 12
        && !FUNCTION_WORDS.has(bare.toLowerCase())
        && (/^[A-Z]{2,}$/.test(following.replace(/[^A-Za-z]/g, '')) || /^(The|This|That|These|As|While|Unlike|It|In)\b/.test(following));
      if (continuation) kept.push(bare);
      break;
    }
    kept.push(bare);
    if (kept.length >= 10) break;
  }
  const title = kept.join(' ').replace(/[.:]+$/, '').trim();
  if (title.length < 8 || title.length > 90) return '';
  if (isBoilerplateHeading(title)) return '';
  return title;
}

function headings(text, { skipTitle = '' } = {}) {
  const lines = String(text || '').split('\n').map((l) => l.trim()).filter(Boolean);
  const found = [];
  const skip = skipTitle.replace(/\s+/g, ' ').trim().toLowerCase();
  let seenAbstract = !/\babstract\b/i.test(String(text || ''));
  for (const line of lines) {
    if (/^abstract\b/i.test(line)) { seenAbstract = true; continue; }
    if (/^(references|bibliography)\b/i.test(line)) continue;
    if (/^\d+\.\s+/.test(line)) continue;
    if (!seenAbstract) continue;
    if (skip && line.replace(/\s+/g, ' ').toLowerCase() === skip) continue;
    if (looksLikeAuthorLine(line)) continue;
    if (looksLikeRunningHeader(line, skipTitle)) continue;
    if (isBoilerplateHeading(line)) continue;
    const numbered = headingFromNumberedLine(line);
    if (numbered) found.push(numbered);
    else if (/^\d+(\.\d+)*\s+[A-Z].{8,90}$/.test(line)) {
      const stripped = line.replace(/^\d+(\.\d+)*\s+/, '');
      if (!isBoilerplateHeading(stripped) && /[A-Za-z]{3}/.test(stripped)) found.push(stripped);
    } else {
      const stage = line.match(/^Stage\s+\d+\s*:\s*([A-Z].{3,80})$/i);
      if (stage && !isBoilerplateHeading(stage[1])) found.push(`Stage: ${stage[1].replace(/\s+/g, ' ').trim()}`);
    }
  }
  return [...new Set(found)].filter((title) => !isBoilerplateHeading(title) && /[A-Za-z]{3}/.test(title)).slice(0, 12);
}

function pickSentences(list, n, offset = 0) {
  if (!list.length) return [];
  const out = [];
  for (let i = 0; i < list.length && out.length < n; i += 1) {
    const s = list[(offset + i) % list.length];
    if (!out.includes(s)) out.push(s);
  }
  return out;
}

function clip(s, n = 180) {
  const t = String(s || '').trim();
  if (t.length <= n) return t;
  const cut = t.slice(0, n - 1);
  const at = Math.max(cut.lastIndexOf(' '), cut.lastIndexOf('-'));
  return `${(at > 40 ? cut.slice(0, at) : cut).trim()}…`;
}

function grounded(source, snippet) {
  const hay = source.replace(/\s+/g, ' ').toLowerCase();
  const needle = String(snippet || '').replace(/\s+/g, ' ').replace(/…$/, '').trim().toLowerCase();
  if (!needle) return false;
  return hay.includes(needle.slice(0, Math.min(needle.length, 80)));
}

const OUTCOME_VERBS = ['explain', 'apply', 'compare', 'question'];

function outcomeFrom(sentence, audience, index) {
  const verb = OUTCOME_VERBS[index % OUTCOME_VERBS.length];
  return `Participants (${audience}) can ${verb} this point from the paper: ${clip(sentence, 160)}`;
}

function cleanModuleTitle(title, index) {
  const cleaned = String(title || '').replace(BOILERPLATE_HEADING, '').replace(/\s+/g, ' ').trim();
  if (!cleaned || isBoilerplateHeading(cleaned)) return `Module ${index + 1}`;
  return cleaned;
}

function moduleFrom({ title, sourceSentences, audience, minutes, index }) {
  const safeTitle = cleanModuleTitle(title, index);
  const takeaways = pickSentences(sourceSentences, 3, index).map((s) => clip(s, 220));
  const seed = takeaways[0] || safeTitle;
  return {
    n: index + 1,
    title: safeTitle,
    minutes,
    takeaways,
    exercise: {
      title: `Apply: ${clip(safeTitle || seed, 70)}`,
      prompt: `Working as ${audience}, take this claim from the paper and test it in your own setting: ${clip(seed, 240)}`,
      sourceQuote: clip(seed, 240),
    },
    slides: [
      { heading: clip(safeTitle || `Module ${index + 1}`, 80), bullets: takeaways.slice(0, 3) },
      { heading: 'Discussion', bullets: [`Where does this show up for ${audience}?`, clip(seed, 160)] },
    ],
  };
}

function agendaFor(duration, modules) {
  const spec = DURATIONS[duration];
  const blocks = [
    { minutes: Math.max(10, Math.round(spec.minutes * 0.1)), title: 'Opening and outcomes' },
  ];
  const remain = spec.minutes - blocks[0].minutes - 10;
  const each = Math.max(15, Math.floor(remain / modules.length));
  for (const mod of modules) {
    blocks.push({ minutes: each, title: mod.title, module: mod.n });
  }
  blocks.push({ minutes: 10, title: 'Close and next steps' });
  return blocks;
}

function assertGrounded(pack, source) {
  for (const mod of pack.modules) {
    for (const t of mod.takeaways) {
      if (!grounded(source, t)) {
        throw new Error('Workshop pack contained an ungrounded takeaway.');
      }
    }
    if (mod.exercise.sourceQuote && !grounded(source, mod.exercise.sourceQuote)) {
      throw new Error('Workshop pack contained an ungrounded exercise quote.');
    }
  }
  const citation = pack.citation || '';
  const hints = pack.citationHints || {};
  if (hints.arxivId && !citation.includes(hints.arxivId)) {
    throw new Error('Citation dropped an identifier that was present in the document.');
  }
  if (hints.doi && !citation.toLowerCase().includes(hints.doi.toLowerCase())) {
    throw new Error('Citation dropped a DOI that was present in the document.');
  }
  const invented = citation.match(/\b10\.\d{4,9}\/[-._;()/:A-Z0-9]+/gi) || [];
  for (const doi of invented) {
    if (!source.toLowerCase().includes(doi.toLowerCase()) && !(hints.doi && hints.doi.toLowerCase() === doi.toLowerCase())) {
      throw new Error('Citation invented a DOI that is not in the document.');
    }
  }
}

export function generateWorkshop(answers, { preview = false } = {}) {
  const spec = DURATIONS[answers.duration];
  if (!spec) throw new Error('Invalid workshop length');
  const source = String(answers.extractedText || '');
  const audience = answers.audience;
  const heads = headings(source, { skipTitle: answers.sourceTitle || '' });
  const sents = sentences(source).filter((s) => {
    const title = String(answers.sourceTitle || '').replace(/\s+/g, ' ').trim();
    return !title || !s.toLowerCase().startsWith(title.toLowerCase().slice(0, 40));
  });
  const abstract = sents.find((s) => /framework|propos|paper|study|method/i.test(s)) || sents[0] || source.slice(0, 240);

  const moduleCount = spec.modules;
  const moduleMinutes = Math.max(15, Math.floor((spec.minutes - 20) / moduleCount));
  const titles = [];
  for (let i = 0; i < moduleCount; i += 1) {
    const heading = heads[i] && !isBoilerplateHeading(heads[i]) ? heads[i] : '';
    titles.push(heading || clip(sents[i] || `Key idea ${i + 1}`, 70));
  }

  const modules = titles.map((title, index) => moduleFrom({
    title,
    sourceSentences: sents.length ? sents : [abstract],
    audience,
    minutes: moduleMinutes,
    index,
  }));

  const outcomes = pickSentences(sents.length ? sents : [abstract], 4).map((s, i) => outcomeFrom(s, audience, i));
  const pack = {
    title: answers.sourceTitle || 'Workshop pack',
    audience,
    duration: spec.id,
    durationLabel: spec.label,
    minutes: spec.minutes,
    citation: answers.citation,
    citationHints: answers.citationHints || {},
    summary: clip(abstract, 420),
    outcomes,
    agenda: agendaFor(answers.duration, modules),
    modules,
    disclaimer: DISCLAIMER,
    groundedIn: answers.filename || 'uploaded PDF',
    pageCount: answers.pageCount,
    generatedBy: 'deterministic-local-rules',
  };
  assertGrounded(pack, source);

  if (!preview) return pack;

  return {
    title: pack.title,
    audience: pack.audience,
    durationLabel: pack.durationLabel,
    minutes: pack.minutes,
    citation: pack.citation,
    summary: pack.summary,
    outcomes: pack.outcomes.slice(0, 3),
    agenda: pack.agenda,
    sampleModule: pack.modules[0],
    remainingModules: Math.max(0, pack.modules.length - LIMITS.previewModuleCount),
    disclaimer: pack.disclaimer,
    pageCount: pack.pageCount,
  };
}
