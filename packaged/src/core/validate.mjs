import { DURATIONS, LIMITS } from './limits.mjs';
import { decodePdfPayload, inspectPdf } from './pdf-extract.mjs';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function trimStr(value, max) {
  if (typeof value !== 'string') return '';
  return value.replace(/\s+/g, ' ').trim().slice(0, max);
}

export function validateAnswers(input) {
  const errors = [];
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, errors: ['Upload a PDF and complete the form.'] };
  }

  const audience = trimStr(input.audience, LIMITS.maxAudienceChars);
  if (audience.length < 3) errors.push('Say who the workshop is for.');

  const duration = typeof input.duration === 'string' ? input.duration : '';
  if (!DURATIONS[duration]) errors.push('Choose a workshop length.');

  const email = trimStr(input.email, LIMITS.maxEmailChars).toLowerCase();
  if (!EMAIL_RE.test(email)) errors.push('Enter the email that should receive the download link.');

  if (input.rightsConfirmed !== true) {
    errors.push('Confirm you have the right to upload and use this document.');
  }

  const filename = trimStr(input.filename, LIMITS.maxFilenameChars) || 'paper.pdf';
  const pdf = decodePdfPayload(input.pdfBase64);
  if (!pdf) errors.push('Upload a PDF of the paper.');

  if (errors.length) return { ok: false, errors };

  const inspected = inspectPdf(pdf, { filename });
  if (!inspected.ok) {
    return {
      ok: false,
      errors: [inspected.message],
      code: inspected.code,
      pageCount: inspected.pageCount ?? null,
    };
  }

  return {
    ok: true,
    answers: {
      audience,
      duration,
      email,
      rightsConfirmed: true,
      filename,
      pageCount: inspected.pageCount,
      extractedText: inspected.text,
      sourceTitle: inspected.citationHints.title || filename,
      citation: inspected.citation,
      citationHints: inspected.citationHints,
    },
  };
}
