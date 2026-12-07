import { api, esc } from './common.js';
import { decisionLabel, reasons, reconsider, watches } from './need-options.js';

export function signalText(repo) {
  const signal = repo.need?.signal;
  if (!signal) return '';
  const target = signal.questionId ? '#projekt/' + signal.projectId + '/' + signal.questionId : signal.url;
  return `<p class="need-signal"><strong>Possible match</strong> · <a href="${esc(target)}"${signal.url ? ' target="_blank" rel="noreferrer"' : ''}>${esc(signal.title)}</a></p>`;
}

export function needNote(repo) {
  const n = repo.need;
  if (!n) return '';
  if (n.mode === 'confirmed') return esc([n.project, n.text].filter(Boolean).join(' · '));
  if (n.mode === 'watch') return esc([watches[n.condition], n.keyword].filter(Boolean).join(' · '));
  if (n.mode === 'pass') return esc(n.note || 'Skip this trial. Your earlier evidence is still available.');
  if (n.mode === 'archive') return esc(repo.archived.reason);
  if (repo.testedNeed) return esc('Tested for ' + repo.testedNeed.project + ' · ' + repo.testedNeed.text);
  return 'An AI suggestion alone does not establish a need.';
}

const control = (code, label, primary = false) =>
  `<button type="button" data-pick-need="${code}" class="${primary ? '' : 'subtle'}">${label}</button>`;
const options = (items, value) =>
  Object.entries(items)
    .map(([key, label]) => `<option value="${key}"${value === key ? ' selected' : ''}>${esc(label)}</option>`)
    .join('');

export function needActions(repo, inline = false) {
  if (repo.archived) return '';
  const n = repo.need,
    tested = n.mode === 'unknown' && repo.testedNeed,
    waiting = n.mode === 'watch',
    pass = n.mode === 'pass';
  return `<div class="need-controls${inline ? ' need-inline' : ''}" data-needs="${repo.id}">
    ${inline ? '' : `<div class="need-summary"><b>${esc(decisionLabel(repo))}</b> · ${needNote(repo)}</div>`}
    ${inline ? '' : `<div data-need-signal>${signalText(repo)}</div>`}
    <div class="need-buttons">
    ${pass ? control('pass', 'Archive with reason', true) : ''}
    ${tested ? control('tested', 'Use tested need', true) : ''}
    ${control('confirmed', n.mode === 'confirmed' ? 'Edit need' : 'Set need', !tested && n.mode === 'unknown')}
    ${!pass ? control('pass', 'Not for me') : ''}
    ${control('watch', waiting ? 'Edit watch' : 'Watch for…')}
    ${waiting ? control('clear', 'Stop watching') : ''}
    ${inline ? control('updates', 'Check for updates') : ''}
    ${inline && repo.reviewStatus !== 'unavailable' ? `<button type="button" class="subtle" data-reevaluate="${repo.id}" aria-haspopup="dialog">Re-evaluate</button>` : ''}
    </div><div data-need-content hidden></div><p class="error" role="alert"></p></div>`;
}

function editor(repo, mode) {
  const n = repo.need;
  const reason = n.reason || 'none';
  const close = control('close', 'Cancel');
  if (mode === 'pass')
    return `<form data-choice="pass">
    <strong>Why pass on ${esc(repo.url.split('/').at(-1))}?</strong>
    <div class="need-reasons">${Object.entries(reasons)
      .map(
        ([key, label]) =>
          `<label><input type="radio" name="reason" value="${key}" ${key === reason ? 'checked' : ''}>${label}</label>`,
      )
      .join('')}</div>
    <label>Note (optional)<textarea name="note" rows="2" maxlength="500" placeholder="What would have to change?">${esc(n.note || '')}</textarea></label>
    <small data-reconsider>Reconsider · ${watches[reconsider[reason]]}</small>
    <p>Keep the reason and all reports. No automatic retests. Trial files stay until you review cleanup.</p>
    <div class="need-buttons"><button value="archive">Archive &amp; remember</button><button value="pass" class="subtle">Save without archiving</button>${close}</div>
  </form>`;
  if (mode === 'watch')
    return `<form data-choice="watch"><label>What would make it worth another look?
    <select name="condition">${options(watches, n.condition || 'need')}</select></label>
    <label data-keyword>Specific phrase (optional)<input maxlength="80" name="keyword" value="${esc(n.keyword || '')}" placeholder="e.g. Discord or offline installer"></label>
    <small data-watch-note></small><div class="need-buttons"><button>Watch this condition</button>${close}</div></form>`;
  return `<form data-choice="confirmed"><label>What problem should this solve?
    <textarea name="text" required maxlength="600" rows="2" placeholder="What would this replace or improve in your workflow?">${esc(n.text || '')}</textarea></label>
    <small>A new trial will assess this need. Past reports stay unchanged.</small>
    <div class="need-buttons"><button>Confirm need</button>${n.mode === 'confirmed' && !n.questionId ? control('clear', 'Remove need') : ''}${close}</div>
  </form>`;
}

export function bindNeeds(container, repo, render, checkUpdates) {
  if (!container) return;
  const panel = container.querySelector('[data-need-content]');
  const error = container.querySelector('[role=alert]');
  let busy = false,
    opener;
  function hint() {
    const form = panel.querySelector('form');
    if (!form) return;
    if (form.dataset.choice === 'pass')
      form.querySelector('[data-reconsider]').textContent =
        'Reconsider · ' + watches[reconsider[form.elements.reason.value]];
    if (form.dataset.choice === 'watch') {
      const key = form.elements.condition.value;
      const manual = key === 'manual';
      form.querySelector('[data-keyword]').hidden = manual;
      form.elements.keyword.disabled = manual;
      form.querySelector('[data-watch-note]').textContent = manual
        ? 'Stay quiet until you review this decision.'
        : (key === 'need'
            ? 'Look for new open questions in your projects.'
            : 'Check new commit titles and release notes when the workbench refreshes.') +
          ' A phrase narrows the search to that text. A match never starts a trial.';
    }
  }
  async function save(data) {
    if (busy) return;
    busy = true;
    error.textContent = '';
    const buttons = [...container.querySelectorAll('button')];
    for (const b of buttons) b.disabled = true;
    try {
      const result = await api('/api/repositories/' + repo.id + '/need', 'POST', data);
      if (!container.isConnected) return;
      if (result.archived && location.hash !== '#repo/' + repo.id) location.hash = 'repo/' + repo.id;
      else {
        await render();
        const updated = document.querySelector('[data-needs="' + repo.id + '"]');
        if (data.mode === 'tested' && updated?.querySelector('[data-reevaluate]'))
          updated.querySelector('[data-reevaluate]').click();
        else (updated?.closest('[data-pick]')?.querySelector('[data-more]') || updated?.querySelector('button'))?.focus({ preventScroll: true });
      }
    } catch (e) {
      error.textContent = e.message;
    } finally {
      busy = false;
      for (const b of buttons) b.disabled = false;
    }
  }
  container.addEventListener('click', async (e) => {
    const button = e.target.closest('[data-pick-need]');
    if (!button || busy) return;
    const mode = button.dataset.pickNeed;
    error.textContent = '';
    if (mode === 'tested') return save({ mode, runId: repo.testedNeed.testedRunId });
    if (mode === 'clear') return save({ mode });
    if (mode === 'close' || (opener === button && !panel.hidden && mode !== 'updates')) {
      panel.hidden = true;
      panel.replaceChildren();
      opener?.focus();
      return;
    }
    opener = button;
    panel.hidden = false;
    if (mode === 'updates') {
      button.disabled = true;
      panel.innerHTML = '<p role="status">Checking GitHub…</p>';
      try {
        const html = await checkUpdates();
        if (opener === button) panel.innerHTML = html + control('close', 'Close changes');
      } catch (e) {
        if (opener === button) panel.textContent = e.message;
      } finally {
        button.disabled = false;
      }
      return;
    }
    panel.innerHTML = editor(repo, mode);
    hint();
    panel.querySelector('textarea, input:checked, select')?.focus({ preventScroll: true });
  });
  panel.addEventListener('change', hint);
  panel.addEventListener('submit', (e) => {
    e.preventDefault();
    const form = e.target;
    const mode = form.dataset.choice === 'pass' ? e.submitter?.value || 'pass' : form.dataset.choice;
    const data = { mode, ...Object.fromEntries(new FormData(form)) };
    if (mode === 'confirmed' && repo.need.testedRunId && data.text.trim() === repo.need.text) {
      panel.hidden = true;
      opener?.focus();
      return;
    }
    save(data);
  });
}
