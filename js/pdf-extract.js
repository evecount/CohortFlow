// Browser PDF inspection and text extraction. Uses DecompressionStream for FlateDecode.
// Rejects unreadable, encrypted, oversized, over-page, and scanned / low-text files.

import { LIMITS } from './limits.js';

function fail(code, message, extra = {}) {
  return { ok: false, code, message, ...extra };
}

function asBytes(input) {
  if (!input) return null;
  if (input instanceof Uint8Array) return input;
  if (input instanceof ArrayBuffer) return new Uint8Array(input);
  if (ArrayBuffer.isView(input)) return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  return null;
}

function toLatin1(bytes) {
  const chunk = 0x8000;
  let out = '';
  for (let i = 0; i < bytes.length; i += chunk) {
    out += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return out;
}

function latin1Bytes(text) {
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i += 1) out[i] = text.charCodeAt(i) & 0xff;
  return out;
}

async function inflatePdf(raw) {
  async function tryFormat(format) {
    const ds = new DecompressionStream(format);
    const stream = new Blob([raw]).stream().pipeThrough(ds);
    const buf = await new Response(stream).arrayBuffer();
    return new Uint8Array(buf);
  }
  try { return await tryFormat('deflate'); } catch { /* zlib wrapper failed */ }
  try { return await tryFormat('deflate-raw'); } catch { return null; }
}

function findStreams(latin) {
  const streams = [];
  let idx = 0;
  while (idx < latin.length) {
    const startKw = latin.indexOf('stream', idx);
    if (startKw === -1) break;
    let dataStart = startKw + 6;
    if (latin.charCodeAt(dataStart) === 0x0d && latin.charCodeAt(dataStart + 1) === 0x0a) dataStart += 2;
    else if (latin.charCodeAt(dataStart) === 0x0a || latin.charCodeAt(dataStart) === 0x0d) dataStart += 1;
    const endKw = latin.indexOf('endstream', dataStart);
    if (endKw === -1) break;
    let dataEnd = endKw;
    if (latin.charCodeAt(dataEnd - 1) === 0x0a) dataEnd -= 1;
    if (latin.charCodeAt(dataEnd - 1) === 0x0d) dataEnd -= 1;
    const headerStart = Math.max(0, startKw - 400);
    const header = latin.slice(headerStart, startKw);
    streams.push({
      header,
      dataStart,
      dataEnd,
      flate: /\/FlateDecode/.test(header),
      image: /\/Subtype\s*\/Image/.test(header),
    });
    idx = endKw + 9;
  }
  return streams;
}

function decodeLiteral(src, i) {
  let out = '';
  i += 1;
  while (i < src.length) {
    const ch = src[i];
    if (ch === '\\') {
      const n = src[i + 1];
      if (n === 'n') { out += '\n'; i += 2; continue; }
      if (n === 'r') { out += '\r'; i += 2; continue; }
      if (n === 't') { out += '\t'; i += 2; continue; }
      if (n === 'b') { out += '\b'; i += 2; continue; }
      if (n === 'f') { out += '\f'; i += 2; continue; }
      if (n === '(' || n === ')' || n === '\\') { out += n; i += 2; continue; }
      if (n === '\n') { i += 2; continue; }
      if (n === '\r') { i += src[i + 2] === '\n' ? 3 : 2; continue; }
      if (n >= '0' && n <= '7') {
        let oct = n;
        let k = i + 2;
        while (oct.length < 3 && src[k] >= '0' && src[k] <= '7') { oct += src[k]; k += 1; }
        out += String.fromCharCode(parseInt(oct, 8));
        i = k;
        continue;
      }
      out += n ?? '';
      i += 2;
      continue;
    }
    if (ch === ')') return { text: out, next: i + 1 };
    out += ch;
    i += 1;
  }
  return { text: out, next: i };
}

function decodeHex(src, i) {
  const end = src.indexOf('>', i + 1);
  if (end === -1) return { text: '', next: src.length };
  const hex = src.slice(i + 1, end).replace(/\s+/g, '');
  let text = '';
  for (let k = 0; k + 1 < hex.length; k += 2) {
    text += String.fromCharCode(parseInt(hex.slice(k, k + 2), 16));
  }
  if (hex.length % 2 === 1) text += String.fromCharCode(parseInt(hex.slice(-1) + '0', 16));
  return { text, next: end + 1 };
}

function extractTextFromContent(contentLatin) {
  const src = contentLatin;
  let i = 0;
  let out = '';
  let pending = '';
  const flush = () => {
    if (pending) { out += pending; pending = ''; }
  };
  while (i < src.length) {
    const ch = src[i];
    if (ch === '(') {
      const lit = decodeLiteral(src, i);
      pending += lit.text;
      i = lit.next;
      continue;
    }
    if (ch === '<' && src[i + 1] !== '<') {
      const hex = decodeHex(src, i);
      pending += hex.text;
      i = hex.next;
      continue;
    }
    if (ch === '-' || (ch >= '0' && ch <= '9')) {
      const m = /^-?\d+(?:\.\d+)?/.exec(src.slice(i));
      if (m) {
        const n = Number(m[0]);
        if (pending && n <= -80) pending += ' ';
        i += m[0].length;
        continue;
      }
    }
    if (src.startsWith('Tj', i) || src.startsWith('TJ', i) || src.startsWith("'", i) || src.startsWith('"', i)) {
      flush();
      out += ' ';
      i += src.startsWith('TJ', i) || src.startsWith('Tj', i) ? 2 : 1;
      continue;
    }
    if (src.startsWith('T*', i) || src.startsWith('Td', i) || src.startsWith('TD', i) || src.startsWith('ET', i)) {
      flush();
      if (!out.endsWith('\n')) out += '\n';
      i += 2;
      continue;
    }
    i += 1;
  }
  flush();
  return out;
}

function decodePdfInfoString(raw) {
  if (!raw) return '';
  const s = raw.trim();
  if (s.startsWith('(') && s.endsWith(')')) {
    return decodeLiteral(s, 0).text.replace(/\s+/g, ' ').trim();
  }
  if (s.startsWith('<') && s.endsWith('>')) {
    return decodeHex(s, 0).text.replace(/\s+/g, ' ').trim();
  }
  return s.replace(/^\(|\)$/g, '').trim();
}

function infoField(latin, name) {
  const re = new RegExp(`/${name}\\s*(\\((?:\\\\.|[^\\\\)])*\\)|<[0-9A-Fa-f\\s]+>)`);
  const m = re.exec(latin);
  return m ? decodePdfInfoString(m[1]) : '';
}

function countPages(latin) {
  const pages = latin.match(/\/Type\s*\/Page(?![sA-Za-z])/g);
  return pages ? pages.length : 0;
}

function cleanExtracted(text) {
  return String(text || '')
    .replace(/\u0000/g, '')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function looksLikeReadableText(text) {
  const letters = (text.match(/[A-Za-z]/g) || []).length;
  return letters >= Math.min(LIMITS.minExtractedChars, Math.floor(text.length * 0.4));
}

function isContentStream(header, decoded) {
  if (/\/Type\s*\/Metadata\b/.test(header) || /\/Subtype\s*\/XML\b/.test(header)) return false;
  if (/\/Subtype\s*\/Image\b/.test(header)) return false;
  const sample = toLatin1(decoded.subarray(0, Math.min(decoded.length, 4000)));
  if (!/\bBT\b/.test(sample) && !/\bTj\b/.test(sample) && !/\bTJ\b/.test(sample)) return false;
  let printable = 0;
  const n = Math.min(decoded.length, 2000);
  for (let i = 0; i < n; i += 1) {
    const c = decoded[i];
    if (c === 9 || c === 10 || c === 13 || (c >= 32 && c <= 126)) printable += 1;
  }
  return n === 0 || printable / n >= 0.75;
}

export function extractCitationHints(text, info = {}) {
  const hay = `${info.title || ''}\n${info.author || ''}\n${text || ''}`;
  const arxiv = hay.match(/\barXiv:\s*(\d{4}\.\d{4,5}(?:v\d+)?)/i)
    || hay.match(/\b(\d{4}\.\d{4,5}v\d+)\b/);
  const doi = hay.match(/\b(10\.\d{4,9}\/[-._;()/:A-Z0-9]+)\b/i);
  return {
    title: info.title || '',
    author: info.author || '',
    arxivId: arxiv ? arxiv[1] : '',
    doi: doi ? doi[1].replace(/[.,;]+$/, '') : '',
  };
}

export function citationFromHints(hints) {
  const parts = [];
  if (hints.author) parts.push(hints.author);
  if (hints.title) parts.push(hints.title);
  if (hints.arxivId) parts.push(`arXiv:${hints.arxivId}`);
  if (hints.doi) parts.push(`doi:${hints.doi}`);
  if (!parts.length) {
    return 'Source document uploaded by the buyer. No author, title, DOI or arXiv id was found in the file.';
  }
  if (!hints.arxivId && !hints.doi) {
    parts.push('No DOI or arXiv id was found in the uploaded document.');
  }
  return parts.join('. ') + (parts[parts.length - 1].endsWith('.') ? '' : '.');
}

export async function inspectPdf(input, { filename = '' } = {}) {
  const buf = asBytes(input);
  if (!buf || buf.length < 8) {
    return fail('unreadable_pdf', 'That file is not a readable PDF.');
  }
  if (buf.length > LIMITS.maxPdfBytes) {
    return fail('pdf_too_large', `PDFs must be ${Math.floor(LIMITS.maxPdfBytes / (1024 * 1024))} MB or smaller.`, {
      bytes: buf.length,
    });
  }
  if (toLatin1(buf.subarray(0, 4)) !== '%PDF') {
    return fail('not_pdf', 'Upload a PDF of the paper. Other file types are not accepted.');
  }
  const latin = toLatin1(buf);
  if (/\/Encrypt\b/.test(latin)) {
    return fail('encrypted_pdf', 'This PDF is password-protected. Upload an unlocked copy.');
  }
  const pageCount = countPages(latin);
  if (pageCount > LIMITS.maxPdfPages) {
    return fail('pdf_too_many_pages', `PDFs must be ${LIMITS.maxPdfPages} pages or fewer.`, { pageCount });
  }
  if (pageCount === 0) {
    return fail('unreadable_pdf', 'This PDF has no readable pages.');
  }

  const chunks = [];
  let imageStreams = 0;
  for (const stream of findStreams(latin)) {
    if (stream.image) { imageStreams += 1; continue; }
    let decoded = latin1Bytes(latin.slice(stream.dataStart, stream.dataEnd));
    if (stream.flate) {
      decoded = await inflatePdf(decoded);
      if (!decoded) continue;
    }
    if (!isContentStream(stream.header, decoded)) continue;
    const piece = extractTextFromContent(toLatin1(decoded));
    if (piece.trim()) chunks.push(piece);
  }

  let text = cleanExtracted(chunks.join('\n'));
  if (text.length > LIMITS.maxExtractedChars) text = text.slice(0, LIMITS.maxExtractedChars);

  const info = {
    title: infoField(latin, 'Title'),
    author: infoField(latin, 'Author'),
  };
  const hints = extractCitationHints(text, info);
  if (!hints.title) {
    const firstLine = text.split('\n').map((l) => l.trim()).find((l) => l.length >= 12 && l.length <= 180);
    if (firstLine) hints.title = firstLine;
  }

  const charsPerPage = text.length / pageCount;
  const scanned = text.length < LIMITS.minExtractedChars
    || charsPerPage < LIMITS.minCharsPerPage
    || !looksLikeReadableText(text);

  if (scanned) {
    return fail(
      'scanned_or_unreadable',
      'This PDF looks scanned or has too little selectable text. Upload a text PDF, or run OCR first.',
      { pageCount, extractedChars: text.length, imageStreams, filename },
    );
  }

  return {
    ok: true,
    pageCount,
    extractedChars: text.length,
    text,
    filename: String(filename || '').slice(0, LIMITS.maxFilenameChars),
    info,
    citationHints: hints,
    citation: citationFromHints(hints),
  };
}
