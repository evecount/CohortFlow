import { SAMPLE_PDF_NAME, SAMPLE_PDF_PATH, STRIPE_PAYMENT_LINK, SUPPORT_EMAIL } from './js/limits.js';
import { writeWorkshopPdf } from './js/pdf-write.js';
import { hasUnlock, loadSession, persistUnlock, saveSession, tokenMatches } from './js/store.js';
import { validateAnswers } from './js/validate.js';
import { generateWorkshop } from './js/workshop.js';

const state = {
  pdfBytes: null,
  filename: '',
  answers: null,
  preview: null,
  pack: null,
  unlocked: false,
};

function $(id) { return document.getElementById(id); }

function show(id) {
  document.querySelectorAll('.screen').forEach((el) => el.classList.remove('active'));
  $(id).classList.add('active');
}

function setError(id, message) {
  const el = $(id);
  if (!message) { el.hidden = true; el.textContent = ''; return; }
  el.hidden = false;
  el.textContent = message;
}

function fillList(el, items, tag) {
  el.replaceChildren();
  (items || []).forEach((item) => {
    const li = document.createElement(tag || 'li');
    li.textContent = item;
    el.appendChild(li);
  });
}

function currentForm() {
  return {
    audience: $('audience').value,
    duration: $('duration').value,
    rightsConfirmed: $('rights').checked,
    filename: state.filename,
    pdfBytes: state.pdfBytes,
  };
}

async function persistCurrentSession() {
  if (!state.pdfBytes) return;
  await saveSession({
    pdfBytes: state.pdfBytes,
    filename: state.filename,
    audience: $('audience').value,
    duration: $('duration').value,
    rightsConfirmed: $('rights').checked,
  });
}

function applySessionToForm(session) {
  if (!session) return;
  state.pdfBytes = session.pdfBytes;
  state.filename = session.filename || 'paper.pdf';
  $('audience').value = session.audience || '';
  $('duration').value = session.duration || '90';
  $('rights').checked = session.rightsConfirmed === true;
  $('file-label').textContent = state.filename ? `Selected: ${state.filename}` : '';
}

async function fileToBytes(file) {
  return new Uint8Array(await file.arrayBuffer());
}

function renderPreview(preview, pageCount) {
  $('preview-meta').textContent = `${preview.durationLabel} · ${preview.audience} · ${pageCount} ${pageCount === 1 ? 'page' : 'pages'}`;
  $('preview-citation').textContent = preview.citation;
  $('preview-summary').textContent = preview.summary;
  fillList($('preview-outcomes'), preview.outcomes, 'li');
  fillList($('preview-agenda'), (preview.agenda || []).map((b) => `${b.minutes} min · ${b.title}`), 'li');
  const box = $('preview-module');
  box.replaceChildren();
  const h = document.createElement('p');
  h.textContent = preview.sampleModule.title;
  box.appendChild(h);
  const ul = document.createElement('ul');
  fillList(ul, preview.sampleModule.takeaways, 'li');
  box.appendChild(ul);
  const ex = document.createElement('p');
  ex.textContent = preview.sampleModule.exercise.prompt;
  box.appendChild(ex);
  $('preview-remaining').textContent = preview.remainingModules
    ? `${preview.remainingModules} further modules, the full exercise set, slide outlines, and the downloadable PDF are in the paid pack.`
    : '';
  $('pay-actions').hidden = state.unlocked;
  $('unlocked-actions').hidden = !state.unlocked;
}

function renderPack(pack) {
  $('pack-title').textContent = pack.title;
  $('pack-meta').textContent = `${pack.durationLabel} · ${pack.audience}`;
  const body = $('pack-body');
  body.replaceChildren();
  function card(title, contentNode) {
    const article = document.createElement('article');
    article.className = 'card';
    const h = document.createElement('h2');
    h.textContent = title;
    article.appendChild(h);
    article.appendChild(contentNode);
    body.appendChild(article);
  }
  const cite = document.createElement('p');
  cite.textContent = pack.citation;
  card('Source', cite);
  const sum = document.createElement('p');
  sum.textContent = pack.summary;
  card('Summary', sum);
  const ol = document.createElement('ol');
  fillList(ol, pack.outcomes, 'li');
  card('Learning outcomes', ol);
  const agenda = document.createElement('ul');
  fillList(agenda, (pack.agenda || []).map((b) => `${b.minutes} min · ${b.title}`), 'li');
  card('Timed agenda', agenda);
  (pack.modules || []).forEach((mod) => {
    const wrap = document.createElement('div');
    const t = document.createElement('p');
    t.textContent = `${mod.title} (${mod.minutes} min)`;
    wrap.appendChild(t);
    const takes = document.createElement('ul');
    fillList(takes, mod.takeaways, 'li');
    wrap.appendChild(takes);
    const exLabel = document.createElement('p');
    const exStrong = document.createElement('strong');
    exStrong.textContent = 'Exercise';
    exLabel.appendChild(exStrong);
    wrap.appendChild(exLabel);
    const ex = document.createElement('p');
    ex.textContent = mod.exercise.prompt;
    wrap.appendChild(ex);
    const slidesLabel = document.createElement('p');
    const slStrong = document.createElement('strong');
    slStrong.textContent = 'Slide outline';
    slidesLabel.appendChild(slStrong);
    wrap.appendChild(slidesLabel);
    (mod.slides || []).forEach((slide) => {
      const sh = document.createElement('p');
      sh.textContent = slide.heading;
      wrap.appendChild(sh);
      const sb = document.createElement('ul');
      fillList(sb, slide.bullets, 'li');
      wrap.appendChild(sb);
    });
    card(`Module ${mod.n}`, wrap);
  });
  const note = document.createElement('p');
  note.textContent = pack.disclaimer;
  card('Note', note);
}

async function buildFromForm({ preview }) {
  const checked = await validateAnswers(currentForm());
  if (!checked.ok) throw new Error(checked.errors[0] || 'Could not read that PDF.');
  state.answers = checked.answers;
  await persistCurrentSession();
  if (preview) {
    state.preview = generateWorkshop(checked.answers, { preview: true });
    return state.preview;
  }
  state.pack = generateWorkshop(checked.answers, { preview: false });
  return state.pack;
}

async function showFullPack() {
  const pack = state.pack || await buildFromForm({ preview: false });
  renderPack(pack);
  show('screen-pack');
}

function downloadPack() {
  if (!state.unlocked || !state.pack) {
    setError('pack-error', 'Unlock the full pack before downloading.');
    return;
  }
  const bytes = writeWorkshopPdf(state.pack);
  const blob = new Blob([bytes], { type: 'application/pdf' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'cohortflow-workshop-pack.pdf';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function cleanUnlockQuery() {
  const url = new URL(window.location.href);
  if (!url.searchParams.has('unlock')) return;
  url.searchParams.delete('unlock');
  const next = url.pathname + (url.searchParams.toString() ? `?${url.searchParams}` : '') + url.hash;
  history.replaceState({}, '', next);
}

async function restoreSessionIntoForm() {
  const session = await loadSession();
  if (session?.pdfBytes) applySessionToForm(session);
  return session;
}

async function handleUnlockOnLoad() {
  const params = new URLSearchParams(location.search);
  const token = params.get('unlock');
  state.unlocked = hasUnlock();

  if (token !== null) {
    if (!tokenMatches(token)) {
      $('unlock-banner').hidden = false;
      $('unlock-banner').textContent = 'That unlock token was rejected. The full pack stays locked.';
      $('unlock-banner').classList.add('error');
      cleanUnlockQuery();
      return;
    }
    persistUnlock();
    state.unlocked = true;
    cleanUnlockQuery();
    $('unlock-banner').hidden = false;
    $('unlock-banner').textContent = 'Payment unlock saved in this browser. You can download the full workshop pack.';
    $('unlock-banner').classList.remove('error');
  }

  if (!state.unlocked) return;

  const session = await restoreSessionIntoForm();
  if (!session?.pdfBytes) {
    show('screen-form');
    setError('form-error', 'Unlock is saved. Upload the same paper again to build and download the full pack.');
    return;
  }
  try {
    await showFullPack();
  } catch (err) {
    show('screen-form');
    setError('form-error', err.message || 'Could not rebuild the workshop pack from the saved paper.');
  }
}

$('btn-start').onclick = () => { show('screen-form'); };
$('btn-back').onclick = () => { show('screen-home'); };
$('btn-edit').onclick = () => { show('screen-form'); };
$('btn-view-pack').onclick = () => { showFullPack().catch((err) => setError('checkout-error', err.message)); };

$('pdf').onchange = async () => {
  const file = $('pdf').files[0];
  if (!file) return;
  state.pdfBytes = await fileToBytes(file);
  state.filename = file.name;
  $('file-label').textContent = `Selected: ${file.name}`;
};

$('btn-sample').onclick = async () => {
  setError('form-error', '');
  try {
    const res = await fetch(SAMPLE_PDF_PATH);
    if (!res.ok) throw new Error('The sample CIRCLE paper could not be loaded.');
    state.pdfBytes = new Uint8Array(await res.arrayBuffer());
    state.filename = SAMPLE_PDF_NAME;
    $('file-label').textContent = `Selected: ${SAMPLE_PDF_NAME} (sample CIRCLE paper)`;
    if (!$('audience').value) $('audience').value = 'workshop facilitators';
    $('rights').checked = true;
  } catch (err) {
    setError('form-error', err.message);
  }
};

$('pack-form').onsubmit = async (ev) => {
  ev.preventDefault();
  setError('form-error', '');
  try {
    if (!state.pdfBytes && $('pdf').files[0]) {
      state.pdfBytes = await fileToBytes($('pdf').files[0]);
      state.filename = $('pdf').files[0].name;
    }
    const preview = await buildFromForm({ preview: true });
    renderPreview(preview, state.answers.pageCount);
    show('screen-preview');
  } catch (err) {
    setError('form-error', err.message || 'Could not build a preview.');
  }
};

$('btn-checkout').onclick = async () => {
  setError('checkout-error', '');
  try {
    if (!state.answers) await buildFromForm({ preview: true });
    await persistCurrentSession();
    window.location.href = STRIPE_PAYMENT_LINK;
  } catch (err) {
    setError('checkout-error', err.message);
  }
};

$('btn-download').onclick = () => downloadPack();
$('btn-print').onclick = () => window.print();

document.querySelectorAll('[data-legal]').forEach((btn) => {
  btn.onclick = () => {
    const kind = btn.getAttribute('data-legal');
    $('legal-title').textContent = kind === 'support' ? 'Support' : 'Refunds';
    $('legal-refunds').hidden = kind === 'support';
    $('legal-support').hidden = kind !== 'support';
    $('legal').showModal();
  };
});
$('legal-close').onclick = () => $('legal').close();

$('support-email').textContent = SUPPORT_EMAIL;
$('support-email-2').textContent = SUPPORT_EMAIL;

handleUnlockOnLoad().catch((err) => {
  $('unlock-banner').hidden = false;
  $('unlock-banner').textContent = err.message || 'Could not restore this browser session.';
  $('unlock-banner').classList.add('error');
});
