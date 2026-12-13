import { api, esc, when } from './common.js';
import { measuredLine, shortQuestion } from './trial-evidence.js';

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
export function mountAdvisor(root, path, vm, followup = false, serviceDecision) {
  root.innerHTML = `${vm ? '<section class="card section" data-review><h2>Should I use it?</h2><p role="status">Reading the trial assessment…</p></section>' : ''}
    <section class="card section report-chat"><h2>Ask Codex about this trial</h2>
      <p class="hint">Your local Codex CLI sends your question, trial evidence and recent messages to Codex. The conversation is saved with this report.</p>
      <div data-turns aria-live="polite"></div>
      <form><label>Question<textarea name="question" rows="2" required maxlength="1600" placeholder="Which result supports this recommendation?"></textarea></label>
        <div class="chat-actions"><button>Ask Codex</button>
        ${vm ? '<button type="button" class="subtle" data-plan hidden>Plan a follow-up</button>' : ''}</div></form>
      ${vm ? `<form data-plan-form hidden><h3>Follow-up in this VM</h3><p data-plan-question></p>
        <p data-plan-status role="status"></p><fieldset hidden><label>Success criterion<textarea name="criterion" required rows="2" maxlength="1600"></textarea></label>
        <label>Guest command<textarea name="command" required rows="7" spellcheck="false" maxlength="8000"></textarea></label>
        <small>Runs as the trial user in this checkout. The result and updated recommendation are saved here.</small></fieldset>
        <div class="chat-actions"><button hidden>Run in this VM</button><button type="button" class="subtle" data-dismiss>Cancel</button></div></form>
        <div data-followups aria-live="polite"></div>` : ''}
      <p class="error" data-advisor-error role="alert" hidden></p>
    </section><section class="card section" data-source hidden><h3 tabindex="-1"></h3><pre></pre></section>`;
  const form = root.querySelector('form');
  const message = root.querySelector('[data-advisor-error]');
  const planForm = root.querySelector('[data-plan-form]');
  let timer, sequence = 0, pending, lastReview, lastTurns, lastChecks, plan, planning = false;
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
      const label = item.id.startsWith('F-') ? 'Follow-up output' : item.id + ' · ' + (item.label === 'Run check' ? 'Test output' : item.label);
      return vm && item.step != null
        ? `<button type="button" class="subtle advisor-ref" data-step="${item.step}">${esc(label)}</button>`
        : `<button type="button" class="subtle advisor-ref" data-citation="${esc(citation)}">${esc(label)}</button>`;
    }).join(' ');
    const r = data.review;
    const reviewedCheck = data.followups?.find(f => f.key === r?.followupKey);
    const observed = measuredLine(reviewedCheck);
    const reviewKey = JSON.stringify([r, data.outcome, observed]);
    if (vm && lastReview !== reviewKey) {
      lastReview = reviewKey;
      const result = r?.result;
      const headline = serviceDecision && result && !r.followupKey;
      if (serviceDecision) {
        serviceDecision.hidden = !headline;
        serviceDecision.textContent = headline ? result.decision : '';
      }
      root.querySelector('[data-review]').innerHTML = `<p class="metadata">${headline ? 'AI ASSESSMENT · ' + esc(names[r.provider]) : 'VM RESULT · ' + esc(data.outcome)}</p><h2>${headline ? 'Evidence and limits' : esc(result?.decision || 'Should I use it?')}</h2>
        ${result ? `${answerHtml(result.use)}
          <dl>${result.comparison ? `<dt>What changed after the follow-up</dt><dd>${esc(result.comparison)}</dd>` : ''}
          ${observed ? `<dt>Measured in this VM${reviewedCheck.finished ? ' · ' + esc(when(reviewedCheck.finished)) : ''}</dt><dd><samp>${esc(observed)}</samp></dd>` : ''}
          <dt>What the trial showed</dt><dd>${answerHtml(result.finding)}</dd>
          <dt>What remains open</dt><dd>${answerHtml(result.limitation)}</dd>
          <dt>Next useful check</dt><dd>${answerHtml(result.next)}</dd></dl>
          <small>${esc(names[r.provider])} · ${references(r)}</small>`
        : r?.state === 'working' ? `<p role="status">${esc(names[r.provider])} is reviewing the recorded results…</p>`
        : `<p>${esc(r?.error || 'Request an assessment of this saved trial.')}</p><button type="button" data-review-start>${r ? 'Retry assessment' : 'Assess this trial'}</button>`}`;
    }
    if (vm) {
      const button = root.querySelector('[data-plan]');
      button.hidden = !data.canFollowup || !!plan;
      const checks = data.followups || [];
      const checksKey = JSON.stringify(checks);
      if (checksKey !== lastChecks) {
        lastChecks = checksKey;
        root.querySelector('[data-followups]').innerHTML = checks.length ? '<h3>Follow-up history</h3>' + checks.slice().reverse().map(f => {
          const result = f.assessment?.result;
          const state = f.state === 'running' ? 'Running in this VM…' : f.state === 'interrupted' ? f.error
            : f.code === 0 ? 'Command passed' : 'Command failed · exit ' + f.code;
          const title = shortQuestion(f.question);
          const verdict = f.before?.decision === result?.decision ? 'Recommendation retained · ' + result?.decision
            : f.before ? f.before.decision + ' → ' + result?.decision : result?.decision;
          return `<article class="chat-turn"><small><time datetime="${esc(f.created)}">${esc(when(f.created))}</time> · ${esc(state)}</small>
            <h4>${esc(title)}</h4>${measuredLine(f) ? `<p><samp>${esc(measuredLine(f))}</samp></p>` : ''}
            ${result ? `<p><b>${esc(verdict)}</b></p><p>${esc(result.comparison)}</p>` : f.state === 'complete' ? '<p>' + esc(f.assessment?.error || 'Waiting for the assessment…') + '</p>' : ''}
            <details><summary>Test details and output</summary><dl>${title !== f.question ? `<dt>Full question</dt><dd>${esc(f.question)}</dd>` : ''}
            <dt>Success criterion</dt><dd>${esc(f.criterion)}</dd>
            ${f.before ? `<dt>Previous recommendation</dt><dd>${esc(f.before.decision)} · ${esc(f.before.use)}</dd>` : ''}
            </dl>${f.output ? `<b>Guest output</b><pre>${esc(f.output)}</pre>` : ''}<b>Command</b><pre>${esc(f.command)}</pre></details></article>`;
        }).join('') : '';
      }
    }
    const turnsKey = JSON.stringify([data.turns,data.canFollowup,!!plan]);
    if (turnsKey !== lastTurns) {
      lastTurns = turnsKey;
      const list = root.querySelector('[data-turns]');
      const atEnd = list.scrollHeight - list.scrollTop - list.clientHeight < 48;
      list.innerHTML = data.turns.map(t => `<article class="chat-turn"><b>You</b><p>${esc(t.question)}</p>
        <b>Codex</b>${answerHtml(t.result?.answer || t.error || 'Reading the trial evidence…')}
        ${t.result ? `<small>${references(t)}</small>` : ''}
        ${vm && data.canFollowup && !plan && t.result ? `<button type="button" class="subtle" data-plan-turn="${esc(t.key)}">Plan a test for this answer</button>` : ''}
        ${t.state === 'error' ? `<button type="button" class="subtle" data-retry="${esc(t.key)}">Retry answer</button>` : ''}</article>`).join('');
      if (atEnd) list.scrollTop = list.scrollHeight;
    }
    pending = data.turns.find(t => t.state === 'working');
    if (followup && data.canFollowup) {
      followup = false;
      form.elements.question.value = r?.result?.next || '';
      form.elements.question.focus({preventScroll:true});
      form.scrollIntoView({block:'center'});
    }
    root.querySelectorAll('[data-plan-turn]').forEach(b => {
      b.onclick = () => preparePlan(data.turns.find(t => t.key === b.dataset.planTurn).question, b.dataset.planTurn);
    });
    syncActions();
    root.querySelectorAll('[data-retry]').forEach(b => {
      const turn = data.turns.find(t => t.key === b.dataset.retry);
      b.disabled = !!pending;
      b.onclick = () => submit('/ask', {key:turn.key, question:turn.question}, b);
    });
    clearTimeout(timer);
    if (r?.state === 'working' || pending || data.followups?.some(f => f.state === 'running')) timer = setTimeout(refresh, 1500);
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
  function syncActions() {
    const empty = !form.elements.question.value.trim();
    form.querySelector('button').disabled = !!pending || empty;
    if (vm) root.querySelector('[data-plan]').disabled = empty;
  }
  form.elements.question.addEventListener('input', syncActions);
  syncActions();
  async function preparePlan(question, turnKey) {
    if (!question || plan) return;
    const current = plan = {key:crypto.randomUUID(), question};
    planning = true;
    message.hidden = true;
    planForm.reset();
    planForm.hidden = false;
    form.hidden = true;
    planForm.querySelector('fieldset').hidden = true;
    planForm.querySelector('button').hidden = true;
    planForm.querySelector('[data-plan-question]').textContent = question;
    const status = planForm.querySelector('[data-plan-status]');
    status.textContent = 'Codex is preparing a test from this report…';
    planForm.scrollIntoView({block:'nearest'});
    try {
      const proposal = await api(path + '/plan', 'POST', {question, turnKey});
      if (plan !== current || !root.isConnected) return;
      planForm.elements.command.value = proposal.command;
      planForm.elements.command.setSelectionRange(0,0);
      planForm.elements.command.scrollTop = 0;
      planForm.elements.criterion.value = proposal.criterion;
      status.textContent = 'Review the proposed check before running it.';
    } catch (error) {
      if (plan !== current || !root.isConnected) return;
      status.textContent = error.message + ' You can enter a check below.';
    }
    if (plan !== current) return;
    planning = false;
    planForm.querySelector('fieldset').hidden = false;
    planForm.querySelector('button').hidden = false;
    planForm.elements.criterion.focus({preventScroll:true});
  }
  function closePlan() {
    plan = null;
    planning = false;
    planForm.hidden = true;
    form.hidden = false;
    form.elements.question.focus({preventScroll:true});
    void refresh();
  }
  if (vm) {
    root.querySelector('[data-plan]').onclick = () => {
      if (form.elements.question.reportValidity()) void preparePlan(form.elements.question.value.trim());
    };
    planForm.querySelector('[data-dismiss]').onclick = closePlan;
    planForm.onsubmit = async event => {
      event.preventDefault();
      const button = planForm.querySelector('button');
      if (planning || !plan || button.disabled) return;
      planForm.querySelector('[data-dismiss]').disabled = true;
      if (await submit('/followup', {...plan,criterion:planForm.elements.criterion.value,command:planForm.elements.command.value}, button)) {
        if (form.elements.question.value.trim() === plan.question) form.elements.question.value = '';
        closePlan();
        root.querySelector('[data-followups]').scrollIntoView({block:'nearest'});
      }
      button.disabled = false;
      planForm.querySelector('[data-dismiss]').disabled = false;
    };
  }
  form.onsubmit = async event => {
    event.preventDefault();
    const question = form.elements.question.value.trim();
    const button = form.querySelector('button');
    if (!question || pending || button.disabled) return;
    if (draft?.question !== question) draft = { question, key:crypto.randomUUID() };
    if (await submit('/ask', draft, button)) {
      if (form.elements.question.value.trim() === question) form.elements.question.value = '';
      syncActions();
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
