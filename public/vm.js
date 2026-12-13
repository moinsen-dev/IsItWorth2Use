import { mountAdvisor } from './report-advisor.js';
import { useCaseView } from './use-case.js';
import { api, esc, when } from './common.js';
import { repoUrl } from './repository-url.js';
import { vmFinding } from './trial-evidence.js';

function size(bytes) {
  if (bytes >= 1024 ** 3) return (bytes / (1024 ** 3)).toFixed(2) + ' GiB';
  return bytes < 1024 ** 2 ? Math.ceil(bytes / 1024) + ' KiB' : (bytes / (1024 ** 2)).toFixed(1) + ' MiB';
}
const name = url => url.replace('https://github.com/', '');
const state = job => job.deleted ? 'VM removed' : ({ running: 'Running', ready: 'VM retained', failed: 'Failed or stopped', deleting: 'Removing VM' })[job.state];
const duration = seconds => seconds < 1 ? '&lt;1&nbsp;s' : esc(seconds) + '&nbsp;s';
const errorBox = '<p class="error" data-vm-error role="alert" hidden></p>';

export async function vmLabView(main, space, repoId, current, provider) {
  const { available, trials } = await api('/api/vms');
  if (!current()) return;
  const repo = space.repositories.find(r => r.id === repoId);
  const rows = trials.filter(job => !repo || job.repoId === repo.id);
  const findings = new Map(space.vmTrials.map(vm => [vm.id, vmFinding(vm)]));
  const existing = rows.find(job => !job.deleted);
  const paused = repo?.archived || ['watch', 'pass'].includes(repo?.need.mode);
  main.innerHTML = `<a class="back" href="#${repo ? 'repo/' + repo.id : 'repos'}">← ${repo ? 'Repository' : 'Workbench'}</a>
    <div class="report-head"><h1>Local VM lab</h1><p>Test a public repo in a fresh Ubuntu VM. ${esc(provider || 'Your selected AI')} receives the trial evidence for a recommendation.</p></div>
    ${!available ? '<section class="card section"><h2>Set up Lima</h2><p>Install Lima 2.3 or later on this computer, then refresh this page.</p><p>On macOS, run <code>brew install lima</code>. <a href="https://lima-vm.io/docs/installation/" target="_blank" rel="noreferrer">Installation instructions ↗</a></p><button id="vm-refresh" class="subtle">Check again</button></section>' : ''}
    ${repo && existing ? `<section class="card section"><h2>${esc(name(repo.url))}</h2><p>${esc(existing.phase)}</p><a href="#vm/${existing.id}">Open current VM report →</a></section>`
      : paused ? '<p class="card">Review your saved decision on the repository before starting another trial.</p>'
      : `<form class="card vm-form" id="vm-start" aria-label="Start a VM trial">
      <label>Public repository<input name="url" required maxlength="250" placeholder="GitHub URL or owner/name" value="${esc(repo ? name(repo.url) : '')}"></label>
      ${repo?.vmTrial?.next ? `<p><b>Suggested check from the last trial</b><br>${esc(repo.vmTrial.next)}<br><small>Automatic setup runs the detected tests. Customize commands to test this suggestion.</small></p>` : ''}
      <p class="hint" data-check-description></p>
      <small data-vm-size></small>
      <button ${available ? '' : 'disabled'}>Start VM trial</button>${errorBox}
      <details><summary>Customize commands</summary>
      <p>Custom commands replace the automatic use case. Other steps use the detected npm, Python, Rust or static site defaults. Commands run as an unprivileged guest user with internet access.</p>
      <label>Install command<input name="install" maxlength="2000" spellcheck="false" placeholder="Automatic"></label>
      <label>Test command<input name="test" maxlength="2000" spellcheck="false" placeholder="Automatic"></label>
      <label>Demo command · HTTP port 8080<input name="demo" maxlength="2000" spellcheck="false" placeholder="Automatic"></label></details>
      </form>`}
    <section class="card section"><h2>VM reports</h2>${rows.length ? `<ul class="rows">${rows.map(job => `<li><a href="#vm/${job.id}"><strong>${esc(name(job.url))} →</strong><small>${esc(findings.get(job.id) || job.phase)} · ${esc(state(job))} · ${esc(when(job.created))}</small></a></li>`).join('')}</ul>` : '<p>No VM trials yet.</p>'}</section>`;
  main.querySelector('#vm-refresh')?.addEventListener('click', () => vmLabView(main, space, repoId, current, provider));
  const form = main.querySelector('#vm-start');
  if (form) {
    function describeTrial() {
      const memory = /(?:^|\/)(?:hindsightai|vectorize-io)\/hindsight(?:\.git)?\/?$/i.test(form.elements.url.value.trim());
      const custom = ['install', 'test', 'demo'].some(key => form.elements[key].value.trim());
      form.querySelector('[data-check-description]').textContent = custom ? 'Custom commands replace the automatic use case.' :
        memory ? 'Save two synthetic facts, restart Hindsight and check the first hit for each question. Setup downloads a local model.' :
        'The lab looks for a task it can verify twice, such as a browser calculation or finding saved facts after a server restart.';
      form.querySelector('[data-vm-size]').textContent = (memory ? '3 CPUs · 5 GiB RAM · up to 14 GiB' : '2 CPUs · 2 GiB RAM · up to 10 GiB') + ' disk · Online setup';
      let url;
      try { url = repoUrl(form.elements.url.value).toLowerCase(); } catch { /* Still typing. */ }
      const match = rows.find(row => !row.deleted && row.url.toLowerCase() === url);
      form.querySelector('button').disabled = !available && !match;
      form.querySelector('button').textContent = match ? 'Open current VM report →' : 'Start VM trial';
    }
    form.addEventListener('input', describeTrial);
    describeTrial();
  }
  if (form) form.onsubmit = async event => {
    event.preventDefault();
    const button = form.querySelector('button');
    if (button.disabled) return;
    button.disabled = true;
    const message = form.querySelector('[data-vm-error]');
    message.hidden = true;
    try {
      const url = repoUrl(form.elements.url.value);
      let saved = space.repositories.find(r => r.url.toLowerCase() === url.toLowerCase());
      if (!saved) saved = await api('/api/repositories', 'POST', { url });
      const previous = trials.find(row => row.repoId === saved.id && !row.deleted);
      if (previous) { location.hash = 'vm/' + previous.id; return; }
      const commands = Object.fromEntries(['install', 'test', 'demo'].map(k => [k, form.elements[k].value]));
      const job = await api('/api/vms', 'POST', { repoId: saved.id, commands });
      if (current()) location.hash = 'vm/' + job.id;
    } catch (error) {
      message.hidden = false;
      message.textContent = error.message;
    } finally { button.disabled = false; }
  };
}

export async function vmReportView(main, id, current, followup = false) {
  const path = '/api/vms/' + encodeURIComponent(id);
  const job = await api(path);
  if (!current()) return;
  main.innerHTML = `<a class="back" href="#vm-new/${esc(job.repoId)}">← Repository VM trials</a>
    <div class="report-head"><p class="metadata">VM TRIAL REPORT · <time>${esc(when(job.created))}</time></p><h1>${esc(name(job.url))}</h1>
    <a href="#repo/${esc(job.repoId)}">Repository details</a>
    ${job.commit ? ` · <a href="${esc(job.url)}/tree/${esc(job.commit)}" target="_blank" rel="noreferrer">Revision ${esc(job.commit.slice(0, 10))}</a>` : ''}</div>
    ${useCaseView(job.useCase)}
    <section class="card" data-vm-controls><h2>${esc(job.phase)}</h2><p>${esc(state(job))}</p>
    ${job.deleted ? `<p>VM files removed on ${esc(when(job.deleted))}. Their allocated size before removal was ${size(job.allocatedBytes)}. The report is saved here.</p>`
      : `${job.state === 'ready' && job.useCase?.runtime ? '<p>Follow-ups can restart this VM. Cleanup removes its disk and keeps the report.</p>' : ''}
      ${job.state === 'ready' && job.port ? `<p>HTTP check passed on guest port 8080. <a href="${path}/demo" target="_blank" rel="noreferrer">Open demo in browser ↗</a></p>` : ''}
      ${job.state === 'running' ? '<button data-action="cancel" class="subtle">Stop trial</button>' : job.state === 'deleting' ? '' : '<button data-action="preview" class="subtle">Preview VM cleanup</button>'}`}
    <div id="vm-preview"></div>${errorBox}</section>
    ${job.state === 'ready' && !job.deleted && job.commit && !job.port && !job.useCase?.runtime && !job.followups?.length && !job.steps.some(s => s.label === 'Run check') ? `<form class="card section" data-practice><h2>Try the checked-out tool</h2><p>Run a functional check at the saved revision, then assess its results.</p>
      <details><summary>Customize the check</summary><label>Guest test command<textarea name="test" maxlength="2000" rows="2" placeholder="Detect a supported project test"></textarea></label></details>
      <button>Run practical check</button><p class="error" role="alert" hidden></p></form>` : ''}
    ${['ready','failed'].includes(job.state) ? '<div data-advisor></div>' : ''}
    <section class="card section"><h2>Execution evidence</h2>
    ${job.steps.length ? job.steps.map((s, i) => `<details id="evidence-step-${i}"><summary>${esc(s.label)} · ${s.code === 0 ? 'Passed' : 'Failed'} · ${duration(s.seconds)}</summary><code>${esc(s.command)}</code>${s.output ? `<pre>${esc(s.output)}</pre>` : ''}</details>`).join('') : '<p>Waiting for the first step to finish.</p>'}</section>`;
  const advisor = main.querySelector('[data-advisor]');
  if (advisor) {
    mountAdvisor(advisor, path + '/advisor', true, followup, main.querySelector('[data-service-decision]'));
    const controls = main.querySelector('[data-vm-controls]');
    advisor.querySelector('[data-review]').after(controls);
  }
  const practice = main.querySelector('[data-practice]');
  if (practice) practice.onsubmit = async event => {
    event.preventDefault();
    const button = practice.querySelector('button');
    if (button.disabled) return;
    button.disabled = true;
    try {
      await api(path + '/continue', 'POST', {test:practice.elements.test.value.trim()});
      await redraw();
    } catch (error) {
      button.disabled = false;
      const message = practice.querySelector('[role=alert]');
      message.textContent = error.message;
      message.hidden = false;
    }
  };
  let preview;
  let timer;
  const redraw = () => {
    clearTimeout(timer);
    return current() && vmReportView(main, id, current);
  };
  main.onclick = async event => {
    const button = event.target.closest('[data-action]');
    if (!current() || !button || button.disabled) return;
    clearTimeout(timer);
    button.disabled = true;
    const message = main.querySelector('[data-vm-error]');
    message.hidden = true;
    try {
      if (button.dataset.action === 'preview') {
        preview = await api(path + '/preview', 'POST', {});
        if (!current()) return;
        button.hidden = true;
        main.querySelector('#vm-preview').innerHTML = `<h3>Remove this VM?</h3>
        <p>Removing the VM stops its demo and deletes its checkout, installed packages and guest files. The trial report and shared Ubuntu image stay available.</p>
        <p><strong>${size(preview.bytes)} allocated</strong> · estimated reclaimable space. Shared disk blocks and snapshots can reduce the space returned.</p>
        <details><summary>Review ${preview.files.length} VM files</summary><ul>${preview.files.map(f => `<li><code>${esc(f.name)}</code> · ${size(f.bytes)}</li>`).join('')}</ul></details>
        <div class="vm-clean-actions"><button class="subtle" data-action="back">Keep VM</button><button data-action="cleanup">Delete this VM</button></div>`;
        main.querySelector('[data-action="back"]').focus();
      } else if (button.dataset.action === 'back') {
        await redraw();
      } else {
        const action = button.dataset.action;
        await api(path + '/' + action, 'POST', action === 'cleanup' ? { token: preview?.token } : {});
        await redraw();
      }
    } catch (error) { message.hidden = false; message.textContent = error.message; button.disabled = false; }
  };
  if (job.state === 'running' || job.state === 'deleting') timer = setTimeout(async () => {
    if (!current()) return;
    const wasFocused = document.activeElement?.dataset.action === 'cancel';
    try {
      await redraw();
      if (current() && wasFocused) main.querySelector('[data-action="cancel"]')?.focus();
    } catch (error) {
      if (current()) {
        const message = main.querySelector('[data-vm-error]');
        message.hidden = false;
        message.textContent = error.message;
      }
    }
  }, 2200);
}
