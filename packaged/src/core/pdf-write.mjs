// Minimal PDF writer for the workshop pack. Helvetica / WinAnsi, no dependencies.

function winAnsi(text) {
  return String(text ?? '')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[–—]/g, '-')
    .replace(/…/g, '...')
    .replace(/[^\x09\x0a\x0d\x20-\x7e]/g, '?');
}

function escapePdf(text) {
  return winAnsi(text).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function wrap(text, width) {
  const words = winAnsi(text).split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (next.length > width) {
      if (cur) lines.push(cur);
      cur = w.length > width ? w.slice(0, width) : w;
    } else cur = next;
  }
  if (cur) lines.push(cur);
  return lines.length ? lines : [''];
}

class Page {
  constructor() {
    this.ops = ['BT', '/F1 11 Tf', '50 760 Td'];
    this.y = 760;
  }

  ensure(lines = 1) {
    return this.y - lines * 14 < 50;
  }

  line(text, { size = 11, gap = 14 } = {}) {
    this.ops.push(`/F1 ${size} Tf`);
    this.ops.push(`(${escapePdf(text)}) Tj`);
    this.ops.push(`0 -${gap} Td`);
    this.y -= gap;
  }
}

export function writeWorkshopPdf(pack) {
  const pages = [new Page()];
  const add = (text, opts) => {
    const size = opts?.size ?? 11;
    const width = size >= 16 ? 62 : 88;
    for (const line of wrap(text, width)) {
      if (pages[pages.length - 1].ensure(1)) pages.push(new Page());
      pages[pages.length - 1].line(line, opts);
    }
  };
  const blank = () => add(' ', { size: 8, gap: 10 });

  add(pack.title || 'Workshop pack', { size: 18, gap: 22 });
  add(`${pack.durationLabel || ''}  |  ${pack.audience || ''}`, { size: 12, gap: 16 });
  add(`Source: ${pack.citation || ''}`, { size: 10, gap: 13 });
  blank();
  add('Summary', { size: 14, gap: 18 });
  add(pack.summary || '');
  blank();
  add('Learning outcomes', { size: 14, gap: 18 });
  (pack.outcomes || []).forEach((o, i) => add(`${i + 1}. ${o}`));
  blank();
  add('Agenda', { size: 14, gap: 18 });
  (pack.agenda || []).forEach((b) => add(`${b.minutes} min  ${b.title}`));

  for (const mod of pack.modules || []) {
    blank();
    add(`Module ${mod.n}: ${mod.title}`, { size: 14, gap: 18 });
    add('Takeaways', { size: 12, gap: 15 });
    (mod.takeaways || []).forEach((t) => add(`- ${t}`));
    add('Exercise', { size: 12, gap: 15 });
    add(mod.exercise?.prompt || '');
    if (mod.exercise?.debrief) add(`Debrief: ${mod.exercise.debrief}`);
    add('Slide outline', { size: 12, gap: 15 });
    for (const slide of mod.slides || []) {
      add(slide.heading, { size: 11, gap: 14 });
      (slide.bullets || []).forEach((b) => add(`- ${b}`));
      if (slide.visualDescription) add(`Visual: ${slide.visualDescription}`, { size: 10, gap: 13 });
    }
  }
  if (pack.facilitatorNotes) {
    blank();
    add('Facilitator notes', { size: 14, gap: 18 });
    add(pack.facilitatorNotes);
  }
  blank();
  add(pack.disclaimer || '', { size: 9, gap: 12 });

  const objects = [];
  const addObj = (body) => { objects.push(body); return objects.length; };
  const fontId = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const contentIds = pages.map((page) => {
    const stream = `${page.ops.join('\n')}\nET\n`;
    return addObj(`<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}endstream`);
  });
  const pageIds = [];
  const pagesPlaceholder = objects.length + pages.length + 1;
  for (let i = 0; i < pages.length; i += 1) {
    pageIds.push(addObj(`<< /Type /Page /Parent ${pagesPlaceholder} 0 R /MediaBox [0 0 612 792] /Contents ${contentIds[i]} 0 R /Resources << /Font << /F1 ${fontId} 0 R >> >> >>`));
  }
  const pagesId = addObj(`<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>`);
  for (let i = 0; i < pageIds.length; i += 1) {
    objects[pageIds[i] - 1] = `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 612 792] /Contents ${contentIds[i]} 0 R /Resources << /Font << /F1 ${fontId} 0 R >> >> >>`;
  }
  const catalogId = addObj('<< /Type /Catalog /Pages ' + pagesId + ' 0 R >>');

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  objects.forEach((body, i) => {
    offsets.push(Buffer.byteLength(pdf));
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xrefAt = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`;
  return Buffer.from(pdf, 'latin1');
}
