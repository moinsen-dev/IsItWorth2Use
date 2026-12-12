import { mountAdvisor } from './report-advisor.js';
import { attachTrials } from './trial-evidence.js';
import { vmLabView, vmReportView } from './vm.js';
import { updateShell, bindIntake, historyView } from './shell.js';
import { reportBrief } from './repository-brief.js';
import { needActions,bindNeeds } from './needs.js';
import { currentAssessment,paused } from './need-options.js';
import { nextStep, bindFollowup, followupHeading, seasonReport } from './followup.js';
import { maintenance, engineeringReport, reviewHighlights, technicalText } from './engineering.js';
import { revisitReport, bindReportDecision } from './revisit.js';
import { api, esc, when } from './common.js';
import { archiveView, storageView, cleanupView, ratingDetails, scoreInfo, assessmentFor } from './lifecycle.js';
import { locale, tr, localStatus } from './language.js';
import { projectsView, projectView, repositoriesView, repositoryView } from './workspace.js';
import { starsView } from './stars.js';
import { githubSettings, starAccess } from './github-settings.js';
import { communityView, sharingSettings, sharingReceipt } from './community.js';
starAccess.onmessage = () => {
  if (location.hash.split('/')[0] === '#stars') void render();
};
const main = document.querySelector('#main');
const notice = document.querySelector('#notice');
const nameOf = (url) => url.replace('https://github.com/', '');
const words = {
  checkout: 'Checkout',
  test: 'Tests running',
  auswertung: 'AI review in progress',
  fertig: 'Completed',
  teilweise: 'Without AI verdict',
  abgebrochen: 'Interrupted',
  fehlgeschlagen: 'Trial failed',
};
const active = (s) => ['checkout', 'test', 'auswertung'].includes(s);
let profile,
  system,
  timer,
  requestNumber = 0,
  messageTimer;
function say(text) {
  clearTimeout(messageTimer);
  notice.textContent = text;
  messageTimer = setTimeout(() => {
    notice.textContent = '';
  }, 6500);
}
function row(project = {}) {
  const div = document.createElement('div');
  div.className = 'projectrow';
  div.dataset.id = project.id || '';
  div.innerHTML = `<label>Project name<input class="pname" required maxlength="100" value="${esc(project.name)}" placeholder="e.g. Podcast studio"></label>
    <label>What do you need tools for?<textarea class="pdesc" rows="2" maxlength="600" placeholder="e.g. producing audio samples">${esc(project.description)}</textarea></label>
    <button class="subtle remove" type="button">Remove project</button>`;
  div.querySelector('.remove').onclick = () => div.remove();
  return div;
}
function profileView(projectList, returnRepoId, returnDashboard, stars, current, sharing) {
  const first = !profile;
  main.innerHTML = `<h1>Settings</h1>
    <section class="card github-settings" aria-label="GitHub connection"></section>
    <section class="card pool-settings" aria-label="Community sharing"></section>
    <div class="grid"><section class="card"><h2>Trial profile</h2><form id="profile"><label>Your interests<textarea name="interests" maxlength="2000" required placeholder="e.g. local speech generation, multilingual content, ease of setup">${esc(profile?.interests)}</textarea></label>
    <fieldset><legend>Your projects <span class="muted">(optional)</span></legend><div id="projects"></div><button id="add" type="button" class="subtle">+ Add project</button></fieldset>
    <label class="check-line"><input type="checkbox" name="includeKajuto" ${profile?.includeKajuto ? 'checked' : ''}> Include the entire Kajuto portfolio in a trial</label>
    <p class="hint">Trials include manual projects and any linked or selected projects. If none are linked or selected, the AI can choose up to three more from up to 12 matching Kajuto summaries.</p>
    <small>Included projects share names, descriptions, status and open questions with the AI. Enabling the entire portfolio includes every available Kajuto project.</small>
    <p><a href="#projekte">View or import Kajuto projects →</a></p>
    <label>AI for assessment<select name="provider">${Object.entries(system.providers)
      .map(
        ([id, p]) =>
          `<option value="${esc(id)}" ${id === (profile?.provider || Object.keys(system.providers).find((k) => system.providers[k].installed)) ? 'selected' : ''}>${esc(p.label)}${p.installed ? '' : ' · CLI missing'}</option>`,
      )
      .join('')}</select>
    <small id="provider-access"></small>
    <small>Your selected CLI receives interests, project descriptions, repository excerpts and the trial log. It uses your own account or API key. The pool cannot run trials or spend your quota.</small></label>
    <details class="hint"><summary>Use my own API key</summary>
      <p>Supply <code>CODEX_API_KEY</code> or <code>ANTHROPIC_API_KEY</code> through your local secret manager when starting the lab. Only the matching CLI receives that key. Antigravity uses its own sign-in.</p></details>
    <p class="error" role="alert"></p><button>${first ? 'Save profile' : 'Save changes'}</button></form></section>
    <aside class="card aside"><h2>How trials work</h2><ol><li>Paste a GitHub link.</li><li>The lab checks out a revision and runs available tests.</li><li>Review the verdict, project fit and open questions.</li></ol><a class="textlink" href="#beispiel">View the MimVox example report →</a>
    <div class="divider"></div>
    <h2>Connect an AI client</h2>
    <p>Search your stars, run a trial in the background or explain a score from a chat.</p>
    <details class="hint"><summary>MCP setup</summary>
      <div class="keyvalue hint">
        <label>Client configuration<select id="mcp-client">
          <option value="codex">Codex · TOML</option>
          <option value="claude">Claude Code · JSON</option>
          <option value="agy">Antigravity · JSON</option>
        </select></label>
        <small>Only connect trusted clients. They can read project details, change your profile and start trials with your configured AI.</small>
        <textarea id="mcp-config" aria-label="MCP server configuration" rows="9" readonly spellcheck="false"></textarea>
        <div><button type="button" class="subtle" id="copy-mcp">Copy configuration</button>
          <small id="mcp-status" role="status"></small></div>
        <small>Merge this entry into your client’s settings and keep the lab running.</small>
        <div><b>Try asking</b>Which of my starred repositories could solve an open project question?</div>
        <small>Clients without native Skills or Tasks can use <code>get_workflow</code> and follow trials with <code>get_evaluation</code>.</small>
      </div>
    </details>
    <div class="divider"></div><details><summary>Local configuration</summary><div class="keyvalue hint"><div><b>Trial directory</b><code>${esc(system.workspace)}</code></div><div><b>Docker context</b>${esc(system.docker)}</div></div></details></aside></div>`;
  const client = main.querySelector('#mcp-client');
  const config = main.querySelector('#mcp-config');
  const entry = { command: system.node, args: [system.mcp], env: { LAB_PORT: String(system.port) } };
  const feedback = main.querySelector('#mcp-status');
  client.onchange = () => {
    feedback.textContent = '';
    config.value = client.value === 'codex'
      ? `[mcp_servers.isitworth2use]\ncommand = ${JSON.stringify(entry.command)}\nargs = ${JSON.stringify(entry.args)}\nenv = { LAB_PORT = "${system.port}" }`
      : JSON.stringify({ mcpServers: { isitworth2use: entry } }, null, 2);
  };
  client.onchange();
  main.querySelector('#copy-mcp').onclick = async () => {
    try {
      await navigator.clipboard.writeText(config.value);
      feedback.textContent = 'Copied.';
    } catch {
      config.select();
      feedback.textContent = 'Selected. Copy with your keyboard.';
    }
  };
  githubSettings(main.querySelector('.github-settings'), stars, current);
  const section = main.querySelector('.pool-settings');
  sharingSettings(section, sharing);
  if (location.hash === '#profil/github') main.querySelector('.github-settings').scrollIntoView({ block: 'start' });
  if (location.hash === '#profil/sharing') section.scrollIntoView({ block: 'start' });
  const provider = main.querySelector('#profile [name=provider]');
  provider.onchange = () => {
    const item = system.providers[provider.value];
    main.querySelector('#provider-access').textContent = item.installed
      ? item.access + (item.access === 'API key' ? ' · Provided by your local environment' : ' · Sign in through ' + item.label)
      : 'Install ' + item.label + ' on this computer to run assessments.';
  };
  provider.onchange();
  const projects = main.querySelector('#projects');
  for (const p of projectList.filter((p) => !p.kajutoStatus)) projects.append(row(p));
  main.querySelector('#add').onclick = () => {
    const r = row();
    projects.append(r);
    r.querySelector('input').focus();
  };
  main.querySelector('form').onsubmit = async (ev) => {
    ev.preventDefault();
    const f = ev.currentTarget,
      btn = f.querySelector('button:not([type])');
    btn.disabled = true;
    try {
      profile = await api('/api/profile', 'PUT', {
        interests: f.elements.interests.value,
        provider: f.elements.provider.value,
        locale,
        includeKajuto: f.elements.includeKajuto.checked,
        projects: [...projects.children].map((r) => ({
          id: r.dataset.id || undefined,
          name: r.querySelector('.pname').value,
          description: r.querySelector('.pdesc').value,
        })),
      });
      say('Trial profile saved.');
      if (returnDashboard) location.hash = 'repos';
      else if (returnRepoId) location.hash = 'repo/' + returnRepoId;
      else await render();
    } catch (e) {
      f.querySelector('[role=alert]').textContent = e.message;
    } finally {
      btn.disabled = false;
    }
  };
}
function preparation(job) {
  const plan = job.automation;
  if (!plan) return '';
  const last = plan.attempts.at(-1);
  const status = last
    ? last.setupComplete ? 'Setup completed' : last.state ? 'Setup unconfirmed' : 'Preparing offline tests…'
    : job.status === 'test' && !plan.projects.length && !plan.warning ? 'Planning trial…' : 'Project selection';
  return `<div><b>${esc(status)}</b>
    ${plan.projects.length ? `<p>Selected from Kajuto · ${plan.projects.map(p => esc(p.name)).join(', ')}</p>` : ''}
    ${plan.warning ? `<p>${esc(plan.warning)}</p>` : ''}
    ${plan.projects.length || last ? `<details><summary>View trial plan${last ? ' and setup' : ''}</summary>
    ${plan.projects.map(p => `<p><strong>${esc(p.name)}</strong> · ${esc(p.reason)}</p>`).join('')}
    ${plan.previous ? `<p><a href="#probe/${esc(plan.previous.runId)}">Previous startup error</a></p><pre>${esc(plan.previous.error)}</pre>` : ''}
    ${plan.attempts.map((a,i) => `<p><strong>Attempt ${i+1} · ${a.state ? esc(localStatus(a.state)) : 'Running'}</strong></p>
    <p>${esc(a.reason)}</p><p>${a.kind === 'npm' ? 'Offline npm ci' + (a.legacyPeers ? ' · Legacy peer resolution' : '') : 'Offline Python environment'}${a.install ? ' · Editable package install' : ''}${a.isolate ? ' · Global pytest fixtures excluded' : ''}</p>
    ${a.packages?.length ? `<p>Requested wheels · ${esc(a.packages.join(', '))}</p>` : ''}
    ${a.importPaths?.length ? `<p>Import roots · ${esc(a.importPaths.join(', '))}</p>` : ''}
    ${a.omitted ? `<p>${a.omitted} unsupported dependency declarations omitted.</p>` : ''}
    ${a.error ? `<pre>${esc(a.error)}</pre>` : ''}`).join('')}
    </details>` : ''}</div>`;
}
function practiceEvidence(job, historical, scoreLink, decision) {
  const { trial, assessment, followup } = job;
  const { live, replay, hashes, testedAt, images, referenceId } = trial.practice;
  const label = live.kind === 'space' ? 'SpacetimeDB' : 'Supabase';
  const points = (view) => esc(view.map(([name, , value]) => name + ' ' + value).join(' · '));
  return `<a class="back" href="#repo/${esc(job.repositoryId)}">← Back to repository</a>
    <div class="report-head"><p class="metadata">Separate practice test · ${esc(when(testedAt))}</p>
    <h1>${label} for Neon Coil</h1><p class="lede">${esc(followup.question)}</p></div>
    <div class="grid section practice-report">
      <section class="card verdict"><h2>${historical ? 'Original practice score' : 'Practice score'} · ${assessment.scoring.total}/100</h2>
        <p>${esc(assessment.summary)}</p>${scoreInfo(assessment, job).body}
        ${scoreLink}<a href="#repos/compare">Compare practice scores →</a>
        <h3>What remains open</h3><ul>${assessment.limits.map((text) => `<li>${esc(text)}</li>`).join('')}</ul></section>
      <aside class="card aside"><h2>Match evidence</h2><div class="keyvalue">
        <div><b>Season · ${esc(live.season)}</b>Two clients · ${live.bots} bots · Tick ${live.tick}
          <p>${esc(assessment.needCheck.explanation)}</p></div>
        ${live.actual.map((view, i) => `<div><b>Client ${i + 1} · ${live.inputs[i]} inputs</b>${points(view)}</div>`).join('')}
        <div><b>Duplicate submission</b>Points unchanged in both tests</div>
        <div><b>Player write</b>Rejected in both tests · HTTP ${live.blocked.code}</div>
        <div><b>Synthetic update · Beta +2</b>Both clients · ${points(live.syntheticRematch[0])}</div>
        <div><b>Independent replay</b>${points(replay.actual[0])}
          <p><a href="#probe/${esc(referenceId)}">View the original Nakama match →</a></p></div>
      </div></aside>
    </div>
    <section class="card section"><h2>Where the score comes from</h2>
      <p>The separate test used the released components below. The <a href="#probe/${esc(followup.parentId)}">original repository attempt</a> remains on file and did not supply a score.</p>
      <p>Neon Coil · <code>${esc(trial.projectRevision.slice(0, 12))}</code> · Imported ${esc(when(job.created))}</p>
      ${images.map((image) => `<p><code>${esc(image)}</code></p>`).join('')}
      <details><summary>Inspect saved measurements and SHA-256 hashes</summary>
      <pre>${esc(JSON.stringify({ hashes, live, replay }, null, 2))}</pre></details>
    </section>${decision}`;
}

function environmentPanel(job) {
  const env = job.environment;
  if (!env || !active(job.status) || !['checking', 'preparing', 'waiting'].includes(env.state)) return '';
  const waiting = env.state === 'waiting';
  const blocker = { images: 'Test images missing', docker: 'Docker is unavailable', inspect: 'Cannot inspect test images' };
  const heading = waiting ? blocker[env.issue] || 'Set up this trial' : env.state === 'checking' ? 'Checking the test environment' : 'Preparing the test environment';
  return `<section class="card environment-panel" aria-labelledby="environment-heading">
    <h2 id="environment-heading">${heading}</h2>
    ${waiting ? `<p>${env.issue === 'images' ? 'Prepare the images to continue this trial, or review the source without running tests.'
      : env.issue === 'docker' ? 'Start Docker, then check again to resume the trial. The trial stays paused until you choose an action.' : esc(env.message)}</p>
      ${env.missing?.length ? `<p>Required images · <code>${esc(env.missing.join(', '))}</code></p>` : ''}
      ${env.error ? `<p role="alert" class="error">${esc(env.error)}</p>` : ''}
      <div class="environment-actions">
        ${env.issue === 'images' ? '<button data-environment="prepare">Prepare environment and run</button>' : '<button data-environment="recheck">Check Docker again</button>'}
        <button class="save-only" data-environment="sources">Analyze sources only</button>
      </div>
      <small>${env.issue === 'images' ? 'Preparation builds or downloads the listed images. ' : ''}No repository code has run. Source analysis leaves the personal score open.</small>
      <div class="environment-options">
        ${env.issue === 'images' ? '<button class="subtle" data-environment="recheck">Recheck images</button>' : ''}
        <button class="subtle" data-environment="stop">Stop trial</button>
      </div>
      <p class="error" role="alert" data-environment-error hidden></p>`
      : `<p role="status">${env.state === 'preparing' ? 'Preparing ' + esc(env.image) + ' before testing.' : 'Checking Docker and the images for this repository.'}</p>`}
    </section>`;
}
function report(job, example, repo) {
  const a = job.assessment,
    t = job.trial,
    inProgress = active(job.status);
  const reviewed = repo?.reviews?.some((review) => review.runId === job.id);
  const historical = repo && !example && !job.example &&
    (reviewed || !currentAssessment(repo) || repo.insight?.runId !== job.id);
  const decision=repo&&!example&&!job.example&&!inProgress ? (repo.archived ?
    `<div class="need-summary"><b>Archived</b> · ${esc(repo.archived.reason)} · <a href="#repo/${repo.id}">Review decision</a></div>` : needActions(repo)) : '';
  const scoreLink =
    (repo?.insight?.rating || reviewed) && !repo.archived && repo.insight?.runId === job.id
      ? `<p><a href="#repos/${repo.id}/score">${reviewed ? 'View current assessment in Workbench' : 'View score in Workbench'} →</a></p>`
      : '';
  if (job.followup?.kind === 'practice-import' && t?.practice) {
    main.innerHTML = practiceEvidence(job, historical, scoreLink, decision);
    return;
  }
  if (job.environment?.state !== 'sources' && ['neon-season', 'neon-official'].includes(job.followup?.kind)) {
    const review = a
      ? `<section class="card section"><h2>Practice season assessment</h2>
        <p>${esc(a.summary)}</p>${ratingDetails(a, job)}
        ${a.limits?.length ? `<p><small>${esc(a.limits.join(' '))}</small></p>` : ''}${scoreLink}</section>`
      : job.status === 'auswertung'
        ? '<p role="status">Assessing the practice season results…</p>'
        : job.trial?.season && job.error
          ? `<p role="alert">Practice assessment unavailable. ${esc(job.error)}</p>`
          : '';
    const leagueLink = repo?.insight?.runId === job.id ? assessmentFor(repo).leagueLink : '';
    const practiceLink = repo?.leagueFinding?.runId === job.id && repo.insight?.rating
      ? `<p class="hint">This follow-up has no separate score. <a href="#repos/${repo.id}/score">See the practice leaderboard score →</a></p>`
      : '';
    main.innerHTML = seasonReport(job, leagueLink) + practiceLink + review + decision +
      nextStep(job, repo, example) + revisitReport(job, inProgress, repo);
    return;
  }
  const phases = ['checkout', 'test', 'auswertung'];
  const summary = a?.summary?.replace(/^[^·\n]{1,90} · (?:Fertig|Läuft|Braucht dich|Blockiert) · /, '');
  main.innerHTML = `<a class="back" href="#${job.repositoryId ? 'repo/' + job.repositoryId : 'repos'}">← ${job.repositoryId ? 'Back to repository' : 'Saved repositories'}</a><div class="report-head">
    <p class="metadata">${example || job.example ? 'EXAMPLE REPORT · FICTIONAL PROFILE' : inProgress ? 'ACTIVE TRIAL' : 'TRIAL REPORT'} · ${esc(when(job.created))}</p><h1>${esc(nameOf(job.url).split('/')[1])}</h1>
    <a href="${esc(job.url)}" rel="noreferrer" target="_blank">${esc(nameOf(job.url))}</a> ${job.nextTrialKind && repo && !example && !paused(repo) ? `<a href="#next-trial" id="next-jump">Go to the next trial ↓</a>` : ''} ${example ? `<button class="subtle" id="keep-example">Save with example report</button>` : ''}</div>
    ${decision}
    ${followupHeading(job)}
    ${revisitReport(job, inProgress, repo)}
    ${inProgress && !['checking', 'waiting', 'preparing'].includes(job.environment?.state) ? `<section class="card"><h2>${esc(words[job.status])}</h2><ol class="stage">${phases.map((p, i) => `<li class="${p === job.status ? 'current' : ''}">${i + 1}. ${['Check out', 'Test', 'Assess'][i]}</li>`).join('')}</ol><small>This report updates automatically.</small></section>` : ''}
    <div class="grid section"><section class="card verdict"><h3>${historical?'Original trial assessment':'AI assessment'}</h3><h2>${historical && a ? 'Trial findings' : esc(localStatus(a?.verdict) || (inProgress ? 'In progress' : 'Verdict pending'))}</h2>
    ${historical && a ? `<p class="need-caption">Recorded verdict · ${esc(localStatus(a.verdict))}. This is evidence for the original task only.</p>`:''}
    ${job.need?.text?`<p>Tested need · ${esc(job.need.text)}</p>`:''}
    ${a?.needCheck?.explanation ? `<p>${esc(a.needCheck.explanation)}</p>${a.needCheck.quote ? `<blockquote>${esc(a.needCheck.quote)}</blockquote>`:''}` : ''}
    ${
      a
        ? `<p>${esc(summary)}</p>${reviewHighlights(job)}${ratingDetails(a, example ? { ...job, example: true } : job)}${scoreLink}<div class="divider"></div><h3>${historical?'Possible uses from this trial':'Suitable projects'}</h3>
    ${a.projects.length ? a.projects.map((p) => `<p><b>${esc(p.name)}</b><br>${technicalText(p.reason)}</p>`).join('') : `<p>No concrete fit with the projects in this profile.</p>`}
    <div class="divider"></div><h3>Open questions</h3><ul>${a.limits.map((l) => `<li>${technicalText(l)}</li>`).join('')}</ul>${nextStep(job, repo, example)}`
        : `<p>${esc(job.error || 'The AI will review the evidence and your profile after the trial.')}</p>`
    }</section>
    <aside class="card aside"><h2>Trial evidence</h2><div class="keyvalue">
    ${sharingReceipt(job.community)}
    ${preparation(job)}
    ${t?.scenario ? `<div><b>Functional trial</b><a class="pill ${t.scenario.state === 'bestanden' ? '' : t.scenario.state === 'fehlgeschlagen' ? 'failed' : 'pending'}" href="#scenario-detail" id="scenario-jump">${esc(localStatus(t.scenario.state))}</a><p>${esc(tr(t.scenario.scope))}</p></div>` : ''}
    <div><b>Software test</b>${t?.collectionBlocked ? '<span class="pill pending">Blocked</span><p>Python imports prevented test collection.</p>' : t ? `<span class="pill ${t.state === 'fehlgeschlagen' ? 'failed' : t.state === 'bestanden' ? '' : 'pending'}">${esc(localStatus(t.state))}</span><p>${esc(tr(t.scope))}</p>` : 'Pending'}</div>
    ${t?.command ? `<div><b>Test command</b><code>${esc(t.command)}</code></div>` : ''}
    ${t?.image ? `<div><b>Environment</b><code>${esc(t.image)}</code>${t.imageId ? `<br><code>${esc(t.imageId.slice(0, 19))}…</code>` : ''}</div>` : ''}
    ${t?.seconds != null ? `<div><b>Test duration / exit code</b>${t.seconds} s · Exit ${esc(t.code ?? '—')}</div>` : ''}
    ${job.commit ? `<div><b>Tested revision</b><a href="${esc(job.url)}/tree/${esc(job.commit)}" target="_blank" rel="noreferrer"><code>${esc(job.commit.slice(0, 12))}</code></a> · ${esc(job.files)} files in the checkout</div>` : ''}
    <div><b>AI provider</b>${esc(system.providers[job.profile.provider]?.label || job.profile.provider)}</div></div></aside></div>
    ${maintenance(job.maturity, job.url)}
    ${t?.scenario ? `<section class="card section" id="scenario-detail"><h2>Functional trial</h2><h3>${esc(tr(t.scenario.scope))} · ${esc(localStatus(t.scenario.state))}</h3><p>${esc(tr(t.scenario.command))}</p>${t.scenario.image ? `<code>${esc(t.scenario.image)}</code>` : ''}<pre>${esc(t.scenario.log)}</pre></section>` : ''}
    ${engineeringReport(job)}
    ${t?.log ? `<details class="card section"><summary>Show trial log excerpt</summary><pre>${esc(t.log)}</pre></details>` : ''}
    <details class="card section"><summary>Original profile and sources</summary><p class="hint">${esc(job.profile.interests)}</p>${job.profile.projects.map((p) => `<p><b>${esc(p.name)}</b> · ${esc(p.description)}</p>`).join('')}<p class="metadata">${esc(job.documents?.join(' · '))}</p></details>`;
  const jump = document.getElementById('scenario-jump');
  if (jump)
    jump.onclick = (ev) => {
      ev.preventDefault();
      document.getElementById('scenario-detail')?.scrollIntoView();
    };
}
async function render() {
  clearTimeout(timer);
  const token = ++requestNumber;
  const current = () => token === requestNumber;
  const [route, id, question] = (location.hash.slice(1) || 'repos').split('/');
  try {
    const [available, settings, space] = await Promise.all([
      system || api('/api/system'),
      api('/api/profile'),
      api('/api/workspace'),
    ]);
    if (!current()) return;
    system = available;
    profile = settings;
    attachTrials(space);
    const repoId = ['probe', 'pruefdateien'].includes(route)
      ? space.repositories.find((r) => r.history.some((run) => run.id === id))?.id
      : id;
    const archived = space.repositories.find((r) => r.id === repoId)?.archived;
    const nav = ['archiv', 'speicher', 'profil', 'trials', 'stars', 'community'].includes(route)
      ? route
      : route === 'probe'
        ? 'trials'
        : route === 'aufraeumen'
          ? 'speicher'
          : ['repo', 'repos', 'verwerfen', 'labor', 'probe', 'beispiel', 'pruefdateien'].includes(route)
            ? archived
              ? 'archiv'
              : 'repos'
            : 'projekte';
    updateShell(route, route === 'vm' || route === 'vm-new' ? 'vm' : nav, space, profile, system, id);
    main.onclick = null;
    if (route === 'vm' && id) return await vmReportView(main, id, current, question === 'followup');
    if (route === 'vm' || route === 'vm-new')
      return await vmLabView(main, space, id, current, system.providers[profile?.provider || 'codex']?.label);
    if (route === 'community') return await communityView(main, space, current);
    if (route === 'stars') return await starsView(main, space, profile, current, id, say, question);
    if (route === 'trials') return historyView(main, space);
    if (route === 'archiv') return archiveView(space.repositories);
    if (route === 'speicher') return storageView(space.repositories, current);
    if (route === 'pruefdateien') {
      const repo = space.repositories.find((r) => r.id === repoId);
      if (!repo) throw new Error('Trial not found.');
      return cleanupView(repo, 'cleanup', current, id);
    }
    if (route === 'verwerfen' || route === 'aufraeumen') {
      const repo = space.repositories.find((r) => r.id === id);
      if (!repo) throw new Error('Repository not found.');
      if (route === 'verwerfen' && repo.archived) {
        location.hash = 'repo/' + id;
        return;
      }
      return cleanupView(repo, route === 'verwerfen' ? 'archive' : 'cleanup', current);
    }
    if (route === 'profil') {
      const sharing = await api('/api/community');
      if (!current()) return;
      return profileView(
        space.projects,
        space.repositories.find((r) => r.id === id)?.id,
        question === 'wiedervorlage',
        space.stars,
        current,
        sharing,
      );
    }
    if (route === 'projekt') return projectView(space, id, question, render);
    if (route === 'repos' || route === 'labor')
      return repositoriesView(
        space,
        current,
        !!profile,
        ['score', 'brief'].includes(question) ? id : undefined,
        question,
        render,
        say,
      );
    if (route === 'repo') {
      const repo = space.repositories.find(r => r.id === id);
      if (!repo) throw new Error('Repository not found.');
      return repositoryView(space, repo, profile, current, render);
    }
    if (route === 'beispiel' || route === 'probe') {
      const job = await api(route === 'beispiel' ? '/mimvox.json' : '/api/runs/' + encodeURIComponent(id));
      if (!current()) return;
      const repo = space.repositories.find((r) => r.id === job.repositoryId);
      if (job.trial) job.trial.collectionBlocked = repo?.history.find(r => r.id === job.id)?.collectionBlocked;
      report(job, route === 'beispiel', repo);
      main.querySelector('.report-head').insertAdjacentHTML('afterend', environmentPanel(job) + reportBrief(job, repo, route === 'beispiel'));
      if (repo && route === 'probe') main.querySelector('.report-head').insertAdjacentHTML('beforeend', ` <a href="#vm-new/${esc(repo.id)}">Try in a local VM →</a>`);
      if (route === 'probe' && !job.example && !active(job.status)) {
        const panel = document.createElement('div');
        const verdict = main.querySelector('.grid.section, .verdict');
        if (verdict) verdict.insertAdjacentElement('afterend', panel);
        else main.append(panel);
        const ask = document.createElement('button');
        ask.type = 'button';
        ask.className = 'subtle';
        ask.textContent = 'Ask Codex ↓';
        ask.onclick = () => panel.querySelector('textarea').focus();
        main.querySelector('.report-head').append(ask);
        mountAdvisor(panel, '/api/runs/' + encodeURIComponent(id) + '/advisor', false);
      }
      const copyInstall = main.querySelector('[data-copy-install]');
      if (copyInstall) copyInstall.onclick = async () => {
        const code = copyInstall.parentElement.querySelector('.install-command code');
        const status = copyInstall.nextElementSibling;
        try {
          await navigator.clipboard.writeText(code.textContent);
          status.textContent = 'Copied.';
        } catch {
          const selection = window.getSelection();
          selection.selectAllChildren(code);
          status.textContent = 'Command selected. Use your device’s copy action.';
        }
      };
      bindNeeds(main.querySelector('[data-needs]'),repo,render);
      bindReportDecision(job, render, current);
      bindFollowup(job.id, current);
      const keep = document.getElementById('keep-example');
      if (keep)
        keep.onclick = async () => {
          try {
            const r = await api('/api/repositories/example', 'POST', {});
            location.hash = 'repo/' + r.id;
          } catch (e) {
            say(e.message);
          }
        };
      if (active(job.status) && job.environment?.state === 'waiting') {
        const panel = main.querySelector('.environment-panel');
        const refreshChoice = async () => {
          if (!current()) return;
          const updated = await api('/api/runs/' + encodeURIComponent(id)).catch(() => null);
          if (!current()) return;
          if (updated && (!active(updated.status) || updated.environment?.token !== job.environment.token)) return render();
          timer = setTimeout(refreshChoice, 2000);
        };
        panel.onclick = async (event) => {
          const choice = event.target.closest('[data-environment]');
          if (!choice || choice.disabled) return;
          clearTimeout(timer);
          const controls = panel.querySelectorAll('button');
          controls.forEach(button => button.disabled = true);
          try {
            await api('/api/runs/' + encodeURIComponent(id) + '/environment', 'POST', { action: choice.dataset.environment, token: job.environment.token });
            if (current()) await render();
          } catch (error) {
            if (!current()) return;
            controls.forEach(button => button.disabled = false);
            const message = panel.querySelector('[data-environment-error]');
            message.textContent = error.message;
            message.hidden = false;
            timer = setTimeout(refreshChoice, 2000);
          }
        };
        timer = setTimeout(refreshChoice, 2000);
      } else if (active(job.status)) timer = setTimeout(render, 1800);
      else if (job.community?.state === 'pending' && !job.community.reason) {
        const receipt = main.querySelector('.pool-receipt');
        const refresh = async () => {
          if (!current() || !receipt?.isConnected) return;
          const updated = await api('/api/runs/' + encodeURIComponent(id)).catch(() => null);
          if (!current() || !updated) return;
          if (updated.community.state === 'pending' && !updated.community.reason)
            timer = setTimeout(refresh, 2000);
          else receipt.outerHTML = sharingReceipt(updated.community);
        };
        timer = setTimeout(refresh, 2000);
      }
    } else projectsView(space, current, render, say);
  } catch (e) {
    if (token === requestNumber)
      main.innerHTML = `<section class="card"><h2>View unavailable</h2><p>${esc(e.message)}</p><p><a href="#projekte">Back to projects</a></p></section>`;
  }
}
addEventListener('hashchange', () => {
  main.innerHTML = '<p role="status">Opening view…</p>';
  scrollTo(0, 0);
  void render();
});
bindIntake(say);
void render();
