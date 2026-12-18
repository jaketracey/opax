import { askFetch } from './ask-fetch.js';

// Keep a single player alive. Switching parts stops playback without losing a question.
function wirePlayer(player) {
  const selector = player.querySelector('.hearing-parts');
  const parts = [...player.querySelectorAll('[data-part]')];
  if (parts.length < 2) return;
  const posters = parts.map(part => part.querySelector('.video-frame button').cloneNode(true));
  const show = number => {
    parts.forEach((part, i) => {
      part.hidden = part.dataset.part !== number;
      if (part.hidden && part.querySelector('iframe')) {
        part.querySelector('.video-frame').replaceChildren(posters[i].cloneNode(true));
        part.querySelector('figure').removeAttribute('data-playing');
      }
    });
    for (const button of selector.querySelectorAll('button')) {
      button.setAttribute('aria-pressed', String(button.dataset.showPart === number));
    }
  };
  selector.addEventListener('click', e => {
    const number = e.target.closest('button')?.dataset.showPart;
    if (number) show(number);
  });
  show('1');
  selector.hidden = false;
}

function append(parent, tag, text) {
  const node = parent.ownerDocument.createElement(tag);
  if (text) node.textContent = text;
  parent.append(node);
  return node;
}

function showAnswer(slot, data, askAnother) {
  // The writer returns plain text and separately attributed sources. Treat both as text.
  for (const line of data.answer.split(/\n\n+/)) append(slot, 'p', line);
  for (const line of [data.coverage?.note, data.machine_notice, data.transcript_note]) {
    if (line) append(slot, 'small', line);
  }
  for (const source of data.sources || []) {
    const panel = append(slot, 'details');
    append(panel, 'summary', [source.speaker, source.title].filter(Boolean).join(' · '));
    append(panel, 'blockquote', source.snippet);
  }
  const another = append(slot, 'button', 'Ask another question');
  another.type = 'button';
  another.className = 'ui-button';
  another.addEventListener('click', askAnother);
  slot.focus({ preventScroll: true });
  slot.scrollIntoView({ block: 'nearest' });
}

export function wireAsk(form) {
  const area = form.closest('.hearing-ask');
  const field = form.elements.question;
  const status = area.querySelector('[role=status]');
  const answer = area.querySelector('[data-answer]');
  const cancel = form.querySelector('[data-cancel]');
  const prompts = form.querySelector('.hearing-prompts');
  const submit = form.querySelector('[type=submit]');
  const initialRows = field.rows;
  let current;

  // An answer and its citations belong only to the submitted question.
  function clearResult() {
    answer.replaceChildren();
    status.textContent = '';
    prompts.hidden = false;
  }
  function askAnother() {
    field.value = '';
    field.rows = initialRows;
    clearResult();
    field.focus();
  }
  field.addEventListener('input', () => {
    if (!current && (status.textContent || answer.childElementCount)) clearResult();
  });
  cancel.addEventListener('click', () => current?.abort());
  prompts.addEventListener('click', event => {
    const button = event.target.closest('[data-question]');
    if (!button || current) return;
    field.value = button.textContent;
    field.rows = 3;
    form.requestSubmit();
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const question = field.value.trim();
    if (current) return;
    if (!question) { field.focus(); return; }
    current = new AbortController();
    const { signal } = current;
    answer.replaceChildren();
    field.readOnly = submit.disabled = prompts.hidden = true;
    cancel.hidden = false;
    const reading = () => { status.textContent = 'Reading this hearing’s transcript…'; };
    reading();
    try {
      const response = await askFetch('/api/ask', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ hearing: form.dataset.hearing, question }), signal,
      }, { checkShown: () => { status.textContent = 'Checking your request…'; }, checkPassed: reading });
      const data = await response.json();
      if (signal.aborted) return;
      if (!response.ok || !data.answer) {
        status.textContent = data.error || 'Ask is unavailable. Please try again.';
        return;
      }
      status.textContent = 'Answer';
      showAnswer(answer, data, askAnother);
    } catch (err) {
      status.textContent = signal.aborted ? 'Question cancelled.' : err.reason === 'check' ? err.message : 'Ask is unavailable. Please try again.';
    } finally {
      current = null;
      field.readOnly = submit.disabled = false;
      prompts.hidden = !!answer.childElementCount;
      cancel.hidden = true;
    }
  });
  area.hidden = false;
}

if (typeof document !== 'undefined') {
  document.querySelectorAll('.hearing-player').forEach(wirePlayer);
  document.querySelectorAll('form[data-hearing]').forEach(wireAsk);
}
