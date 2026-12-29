import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  inspectPdf, validateAnswers, generateWorkshop, writeWorkshopPdf,
  generatePaidWorkshop, LIMITS,
} from '../src/core/index.mjs';
import { makeTextPdf, makeScannedPdf, SAMPLE_PAPER } from './pdf-fixture.mjs';
import { stubAiResponse, stubPaidPackJson } from './stub-pack.mjs';

const here = dirname(fileURLToPath(import.meta.url));

function answersFrom(pdf, over = {}) {
  return {
    pdfBase64: pdf.toString('base64'),
    filename: 'circle.pdf',
    audience: 'clinical educators',
    duration: 'half_day',
    email: 'lecturer@example.test',
    rightsConfirmed: true,
    ...over,
  };
}

test('inspectPdf reads a text PDF and finds an arXiv id that is in the file', () => {
  const pdf = makeTextPdf(SAMPLE_PAPER, { title: 'CIRCLE paper', author: 'Reva Schwartz' });
  const result = inspectPdf(pdf, { filename: 'circle.pdf' });
  assert.equal(result.ok, true);
  assert.equal(result.pageCount, 1);
  assert.match(result.text, /CIRCLE/);
  assert.equal(result.citationHints.arxivId, '2602.24055v1');
  assert.match(result.citation, /arXiv:2602.24055v1/);
  assert.doesNotMatch(result.citation, /10\.9999\/invented/);
});

test('inspectPdf refuses scanned, encrypted, oversized and non-PDF files before payment', () => {
  const scanned = inspectPdf(makeScannedPdf());
  assert.equal(scanned.ok, false);
  assert.equal(scanned.code, 'scanned_or_unreadable');

  const notPdf = inspectPdf(Buffer.from('not a pdf'));
  assert.equal(notPdf.code, 'not_pdf');

  const huge = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(LIMITS.maxPdfBytes)]);
  assert.equal(inspectPdf(huge).code, 'pdf_too_large');

  const encrypted = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Encrypt 2 0 R /Type /Page >>\nendobj\n');
  assert.equal(inspectPdf(encrypted).code, 'encrypted_pdf');
});

test('inspectPdf refuses PDFs over the page cap', () => {
  let body = '%PDF-1.4\n';
  for (let i = 0; i < LIMITS.maxPdfPages + 1; i += 1) body += `${i + 1} 0 obj\n<< /Type /Page >>\nendobj\n`;
  const result = inspectPdf(Buffer.from(body));
  assert.equal(result.ok, false);
  assert.equal(result.code, 'pdf_too_many_pages');
});

test('validateAnswers requires rights confirmation, audience, duration and email', () => {
  const pdf = makeTextPdf(SAMPLE_PAPER);
  assert.equal(validateAnswers(answersFrom(pdf, { rightsConfirmed: false })).ok, false);
  assert.equal(validateAnswers(answersFrom(pdf, { audience: '' })).ok, false);
  assert.equal(validateAnswers(answersFrom(pdf, { duration: 'weekend' })).ok, false);
  assert.equal(validateAnswers(answersFrom(pdf, { email: 'nope' })).ok, false);
  const ok = validateAnswers(answersFrom(pdf));
  assert.equal(ok.ok, true);
  assert.equal(ok.answers.rightsConfirmed, true);
  assert.ok(ok.answers.extractedText.includes('CIRCLE'));
});

test('workshop pack is grounded in the uploaded text and preview hides later modules', () => {
  const checked = validateAnswers(answersFrom(makeTextPdf(SAMPLE_PAPER)));
  const full = generateWorkshop(checked.answers, { preview: false });
  assert.equal(full.modules.length, 4);
  assert.ok(full.modules.every((m) => !/Reva Schwartz and Carina Westling/.test(m.title)));
  assert.ok(full.modules[0].takeaways.every((t) => /[.!?]$/.test(t.replace(/…$/, '.'))));
  assert.ok(full.outcomes.length >= 3);
  assert.ok(full.outcomes.some((o) => /can apply /.test(o)));
  assert.ok(full.agenda.length >= 3);
  for (const mod of full.modules) {
    assert.ok(mod.exercise.prompt);
    assert.ok(mod.slides.length >= 1);
    for (const t of mod.takeaways) {
      assert.ok(checked.answers.extractedText.replace(/\s+/g, ' ').includes(t.replace(/…$/, '').slice(0, 40)));
    }
  }
  assert.match(full.citation, /2602\.24055v1/);
  const preview = generateWorkshop(checked.answers, { preview: true });
  assert.ok(preview.sampleModule);
  assert.equal(preview.modules, undefined);
  assert.ok(preview.remainingModules >= 1);
});

test('citation never invents a DOI that is absent from the document', () => {
  const checked = validateAnswers(answersFrom(makeTextPdf(SAMPLE_PAPER)));
  const pack = generateWorkshop(checked.answers);
  assert.doesNotMatch(pack.citation, /doi:10\./i);
  assert.equal(pack.citationHints.doi, '');
});

test('writeWorkshopPdf returns a PDF containing pack text', () => {
  const checked = validateAnswers(answersFrom(makeTextPdf(SAMPLE_PAPER)));
  const pdf = writeWorkshopPdf({
    ...stubPaidPackJson({ modules: 4 }),
    citation: checked.answers.citation,
    audience: checked.answers.audience,
    durationLabel: 'Half day',
    agenda: [{ minutes: 10, title: 'Opening' }],
    disclaimer: 'Grounded in the uploaded document.',
  });
  assert.equal(pdf.subarray(0, 4).toString(), '%PDF');
  assert.match(pdf.toString('latin1'), /Learning outcomes/);
  assert.match(pdf.toString('latin1'), /CIRCLE in practice/);
});

test('paid generation refuses to run without an AI key and never uses extractive fallback', async () => {
  const checked = validateAnswers(answersFrom(makeTextPdf(SAMPLE_PAPER)));
  await assert.rejects(
    () => generatePaidWorkshop(checked.answers, { config: {}, preview: false }),
    /not configured/,
  );
});

test('preview generation stays local; paid generation uses a stubbed AI response', async () => {
  const checked = validateAnswers(answersFrom(makeTextPdf(SAMPLE_PAPER), { duration: '90' }));
  const preview = generateWorkshop(checked.answers, { preview: true });
  assert.ok(preview.sampleModule);

  let calls = 0;
  const fetchImpl = async (url) => {
    calls += 1;
    assert.match(String(url), /generateContent|chat\/completions/);
    return new Response(JSON.stringify(stubAiResponse(url, { modules: 3 })), {
      status: 200, headers: { 'Content-Type': 'application/json' },
    });
  };
  await assert.rejects(
    () => generatePaidWorkshop(checked.answers, {
      preview: true,
      config: { aiProvider: 'gemini', aiApiKey: 'fake', aiModel: 'stub' },
      fetchImpl,
    }),
    /Preview does not use/,
  );
  assert.equal(calls, 0);

  const paid = await generatePaidWorkshop(checked.answers, {
    preview: false,
    config: { aiProvider: 'openai', aiBaseUrl: 'https://ai.example.test', aiApiKey: 'fake', aiModel: 'stub' },
    fetchImpl,
  });
  assert.equal(calls, 1);
  assert.equal(paid.generatedBy, 'ai');
  assert.equal(paid.modules.length, 3);
  assert.match(paid.summary, /clinical educators/);
  assert.equal(paid.citation, checked.answers.citation);
  assert.ok(paid.modules[0].exercise.prompt.length > 40);
  assert.doesNotMatch(paid.outcomes[0], /^Participants \(clinical educators\) can explain this point from the paper:/);
});

test('paid generation rejects a stub that invents a DOI or mostly copies the paper', async () => {
  const checked = validateAnswers(answersFrom(makeTextPdf(SAMPLE_PAPER), { duration: '90' }));
  const copied = {
    title: 'Copied',
    summary: 'This summary is long enough to pass the thin-summary check for a paid workshop pack used in tests.',
    outcomes: [
      'Decision-makers lack systematic evidence about AI behaviour under real-world user variability.',
      'Organizations want to identify viable AI use cases in advance and convert pilot deployments into durable successes.',
      'Field testing, red teaming, and longitudinal studies produce systematic knowledge that is comparable across sites yet sensitive to local context.',
    ],
    modules: [1, 2, 3].map((n) => ({
      title: `M${n}`,
      takeaways: [
        'Decision-makers lack systematic evidence about AI behaviour under real-world user variability.',
        'Organizations want to identify viable AI use cases in advance and convert pilot deployments into durable successes.',
      ],
      exercise: { prompt: 'Discuss the paper with the group for twenty minutes and write notes.', sourceQuote: 'Decision-makers lack systematic evidence about AI behaviour under real-world user variability.' },
      slides: [{ heading: 'A', bullets: ['one'] }, { heading: 'B', bullets: ['two'] }],
    })),
  };
  await assert.rejects(
    () => generatePaidWorkshop(checked.answers, {
      config: { aiProvider: 'openai', aiBaseUrl: 'https://ai.example.test', aiApiKey: 'fake', aiModel: 'stub' },
      fetchImpl: async () => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(copied) } }] }), { status: 200 }),
    }),
    /mostly repeat/,
  );

  const invented = stubPaidPackJson({ modules: 3 });
  invented.summary += ' See doi:10.9999/invented-not-in-paper.';
  await assert.rejects(
    () => generatePaidWorkshop(checked.answers, {
      config: { aiProvider: 'openai', aiBaseUrl: 'https://ai.example.test', aiApiKey: 'fake', aiModel: 'stub' },
      fetchImpl: async () => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(invented) } }] }), { status: 200 }),
    }),
    /invented a citation/,
  );
});

test('sample academic PDF in the original repo extracts as readable text', () => {
  const sample = join(here, '../../docs/2602.24055v1.pdf');
  let buf;
  try { buf = readFileSync(sample); } catch { return; }
  const result = inspectPdf(buf, { filename: '2602.24055v1.pdf' });
  assert.equal(result.ok, true, result.message);
  assert.ok(result.pageCount <= LIMITS.maxPdfPages);
  assert.match(result.text, /CIRCLE/);
  assert.equal(result.citationHints.arxivId, '2602.24055v1');
});
