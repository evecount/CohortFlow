// Minimal PDFs for tests. Not used by the product.

function xrefTable(offsets) {
  let out = 'xref\n0 ' + (offsets.length + 1) + '\n0000000000 65535 f \n';
  for (const off of offsets) out += String(off).padStart(10, '0') + ' 00000 n \n';
  return out;
}

export function makeTextPdf(pagesText, { title = '', author = '' } = {}) {
  const pages = Array.isArray(pagesText) ? pagesText : [pagesText];
  const objs = [];
  const add = (body) => { objs.push(body); return objs.length; };

  const fontId = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const pageIds = [];
  const contentIds = [];
  for (const text of pages) {
    const escaped = String(text).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
    const lines = escaped.split('\n');
    let stream = 'BT /F1 12 Tf 50 750 Td\n';
    lines.forEach((line, i) => {
      stream += `(${line}) Tj\n`;
      if (i < lines.length - 1) stream += '0 -16 Td\n';
    });
    stream += 'ET\n';
    contentIds.push(add(`<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}endstream`));
  }
  const pagesId = objs.length + pages.length + 1;
  for (let i = 0; i < pages.length; i += 1) {
    pageIds.push(add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 612 792] /Contents ${contentIds[i]} 0 R /Resources << /Font << /F1 ${fontId} 0 R >> >> >>`));
  }
  const kids = pageIds.map((id) => `${id} 0 R`).join(' ');
  const realPagesId = add(`<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`);
  // Parent ids above assumed pagesId; rebuild page objects with the real pages id.
  for (let i = 0; i < pageIds.length; i += 1) {
    objs[pageIds[i] - 1] = `<< /Type /Page /Parent ${realPagesId} 0 R /MediaBox [0 0 612 792] /Contents ${contentIds[i]} 0 R /Resources << /Font << /F1 ${fontId} 0 R >> >> >>`;
  }
  let infoId = null;
  if (title || author) {
    const bits = [];
    if (title) bits.push(`/Title (${title.replace(/[()\\]/g, '')})`);
    if (author) bits.push(`/Author (${author.replace(/[()\\]/g, '')})`);
    infoId = add(`<< ${bits.join(' ')} >>`);
  }
  const catalogId = add(`<< /Type /Catalog /Pages ${realPagesId} 0 R >>`);

  let pdf = '%PDF-1.4\n';
  const offsets = [];
  objs.forEach((body, i) => {
    offsets.push(Buffer.byteLength(pdf));
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xrefAt = Buffer.byteLength(pdf);
  pdf += xrefTable(offsets);
  pdf += `trailer\n<< /Size ${objs.length + 1} /Root ${catalogId} 0 R${infoId ? ` /Info ${infoId} 0 R` : ''} >>\nstartxref\n${xrefAt}\n%%EOF\n`;
  return Buffer.from(pdf, 'latin1');
}

export function makeScannedPdf() {
  // One page, an image XObject, no text operators.
  const image = '<< /Type /XObject /Subtype /Image /Width 1 /Height 1 /ColorSpace /DeviceGray /BitsPerComponent 8 /Length 1 >>\nstream\nX\nendstream';
  const content = 'q 100 0 0 100 50 50 cm /Im0 Do Q\n';
  const objs = [
    image,
    `<< /Length ${content.length} >>\nstream\n${content}endstream`,
    '<< /Type /Pages /Kids [4 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 3 0 R /MediaBox [0 0 612 792] /Contents 2 0 R /Resources << /XObject << /Im0 1 0 R >> >> >>',
    '<< /Type /Catalog /Pages 3 0 R >>',
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = [];
  objs.forEach((body, i) => {
    offsets.push(Buffer.byteLength(pdf));
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xrefAt = Buffer.byteLength(pdf);
  pdf += xrefTable(offsets);
  pdf += `trailer\n<< /Size ${objs.length + 1} /Root 5 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`;
  return Buffer.from(pdf, 'latin1');
}

export const SAMPLE_PAPER = `CIRCLE: A Framework for Evaluating AI from a Real-World Lens
Reva Schwartz and Carina Westling
arXiv:2602.24055v1

Abstract. This paper proposes CIRCLE, a six-stage lifecycle-based framework to bridge the reality gap between model-centric performance metrics and AI outcomes in deployment. Decision-makers lack systematic evidence about AI behaviour under real-world user variability.

1 A shift in evaluation goals
Organizations want to identify viable AI use cases in advance and convert pilot deployments into durable successes. The public expects that AI will work as advertised and not expose communities to unsafe outcomes.

2 Bringing a socio-technical frame to measurement
Benchmarking assesses AI via script-based in silico testing. CIRCLE operationalizes the Validation phase of TEVV by translating stakeholder concerns into measurable signals.

3 Field testing and longitudinal study
Field testing, red teaming, and longitudinal studies produce systematic knowledge that is comparable across sites yet sensitive to local context. Governance can then rest on materialized downstream effects rather than theoretical capabilities.

4 From evidence to decisions
Decision-makers outside the AI stack need a structured prospective protocol. CIRCLE links context-sensitive qualitative insights to scalable quantitative metrics so pilots can become durable successes.
`;
