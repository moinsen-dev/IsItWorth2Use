import { api, esc } from './common.js';

const names = { codex: 'Codex', claude: 'Claude Code', agy: 'Google Antigravity' };

// Allow only simple text emphasis and lists; model output never supplies HTML.
function answerHtml(text) {
  const clean = text.replace(/^[^·\n]{1,90} · (?:Fertig|Läuft|Braucht dich|Blockiert) · /, '');
  return clean.trim().split(/\n\s*\n/).map(block => {
    const inline = line => esc(line).replace(/\x60([^\x60\n]+)\x60/g, '<code>$1</code>').replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
    const lines = block.split('\n');
    return lines.every(line => /^[-*] /.test(line))
      ? '<ul>' + lines.map(line => '<li>' + inline(line.slice(2)) + '</li>').join('') + '</ul>'
      : '<p>' + lines.map(inline).join('<br>') + '</p>';
  }).join('');
}
export function mountAdvisor(root, path, vm) {
  root.innerHTML = `${vm ? '<section class="card section" data-review><h2>Should I use it?</h2><p role="status">Reading the trial assessment…</p></section>' : ''}
    <section class="card section report-chat"><h2>Ask Codex about this trial</h2>
      <p class="hint">Your local Codex CLI sends your question, trial evidence and recent messages to Codex. The conversation is saved with this report.</p>
      <div data-turns aria-live="polite"></div>
      <form><label>Question<textarea name="question" rows="2" required maxlength="1600" placeholder="Which result supports this recommendation?"></textarea></label>
        <button>Ask Codex</button></form>
      <p class="error" data-advisor-error role="alert" hidden></p>
    </section><section class="card section" data-source hidden><h3 tabindex="-1"></h3><pre></pre></section>`;
  const form = root.querySelector('form');
  const message = root.querySelector('[data-advisor-error]');
  let timer, sequence = 0, pending, lastReview, lastTurns;
  const citations = new Map();
  function showError(error) {
    if (!root.isConnected) return;
    message.hidden = false;
    message.textContent = error.message;
  }
  function show(data) {
    const references = (record) => record.result.sources.map(id => {
      const item = (record.citations || data.evidence).find(s => s.id === id);
      if (!item) return '';
      const citation = (record.key || 'review') + '-' + id;
      citations.set(citation, item);
      const label = item.id + ' · ' + (item.label === 'Run check' ? 'Test output' : item.label);
      return vm && item.step != null
        ? `<button type="button" class="subtle advisor-ref" data-step="${item.step}">${esc(label)}</button>`
        : `<button type="button" class="subtle advisor-ref" data-citation="${esc(citation)}">${esc(label)}</button>`;
    }).join(' · ');
    const r = data.review;
    const reviewKey = JSON.stringify([r, data.outcome]);
    if (vm && lastReview !== reviewKey) {
      lastReview = reviewKey;
      const result = r?.result;
      root.querySelector('[data-review]').innerHTML = `<p class="metadata">VM RESULT · ${esc(data.outcome)}</p><h2>Should I use it?</h2>
        ${result ? `<h3>${esc(result.decision)}</h3><p>${esc(result.use)}</p>
          <dl><dt>What the trial showed</dt><dd>${esc(result.finding)}</dd>
          <dt>What remains open</dt><dd>${esc(result.limitation)}</dd>
          <dt>Next useful check</dt><dd>${esc(result.next)}</dd></dl>
          <small>${esc(names[r.provider])} · ${references(r)}</small>`
        : r?.state === 'working' ? `<p role="status">${esc(names[r.provider])} is reviewing the recorded results…</p>`
        : `<p>${esc(r?.error || 'Request an assessment of this saved trial.')}</p><button type="button" data-review-start>${r ? 'Retry assessment' : 'Assess this trial'}</button>`}`;
    }
    const turnsKey = JSON.stringify(data.turns);
    if (turnsKey !== lastTurns) {
      lastTurns = turnsKey;
      const list = root.querySelector('[data-turns]');
      const atEnd = list.scrollHeight - list.scrollTop - list.clientHeight < 48;
      list.innerHTML = data.turns.map(t => `<article class="chat-turn"><b>You</b><p>${esc(t.question)}</p>
        <b>Codex</b>${answerHtml(t.result?.answer || t.error || 'Reading the trial evidence…')}
        ${t.result ? `<small>${references(t)}</small>` : ''}
        ${t.state === 'error' ? `<button type="button" class="subtle" data-retry="${esc(t.key)}">Retry answer</button>` : ''}</article>`).join('');
      if (atEnd) list.scrollTop = list.scrollHeight;
    }
    pending = data.turns.find(t => t.state === 'working');
    form.querySelector('button').disabled = !!pending;
    root.querySelectorAll('[data-retry]').forEach(b => {
      const turn = data.turns.find(t => t.key === b.dataset.retry);
      b.disabled = !!pending;
      b.onclick = () => submit('/ask', {key:turn.key, question:turn.question}, b);
    });
    clearTimeout(timer);
    if (r?.state === 'working' || pending) timer = setTimeout(refresh, 1500);
  }
  async function refresh() {
    if (!root.isConnected) return;
    const seq = ++sequence;
    try {
      const data = await api(path);
      if (root.isConnected && seq === sequence) show(data);
    } catch (error) { showError(error); }
  }
  async function submit(action, payload, button) {
    sequence++;
    clearTimeout(timer);
    message.hidden = true;
    button.disabled = true;
    try {
      const data = await api(path + action, 'POST', payload);
      if (root.isConnected) show(data);
      return true;
    } catch (error) {
      button.disabled = false;
      showError(error);
      void refresh();
      return false;
    }
  }
  let draft;
  form.onsubmit = async event => {
    event.preventDefault();
    const question = form.elements.question.value.trim();
    const button = form.querySelector('button');
    if (!question || pending || button.disabled) return;
    if (draft?.question !== question) draft = { question, key:crypto.randomUUID() };
    if (await submit('/ask', draft, button)) {
      if (form.elements.question.value.trim() === question) form.elements.question.value = '';
      draft = null;
    }
  };
  root.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (button?.hasAttribute('data-review-start')) void submit('/review', {}, button);
    if (button?.dataset.citation) {
      const source = citations.get(button.dataset.citation);
      const panel = root.querySelector('[data-source]');
      panel.hidden = false;
      panel.querySelector('h3').textContent = source.label;
      panel.querySelector('pre').textContent = source.content;
      panel.querySelector('h3').focus();
    }
    if (button?.hasAttribute('data-step')) {
      const step = document.getElementById('evidence-step-' + button.dataset.step);
      if (step) { step.open = true; step.scrollIntoView({block:'center'}); step.querySelector('summary').focus({preventScroll:true}); }
    }
  });
  void refresh();
}
