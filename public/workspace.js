import { mountWorkbench } from './workbench.js';
import { excerpt, latestVM, vmFinding } from './trial-evidence.js';
import { finding } from './followup.js';
import { prepareTrial } from './shell.js';
import { bindReevaluation } from './reevaluation.js';
import { needActions,bindNeeds,signalText } from './needs.js';
import { paused } from './need-options.js';
import { projectMatches } from './project-matches.js';
import { maintenance } from './engineering.js';
import { api, esc, when } from './common.js';
import { archiveDashboard } from './revisit.js';
import { decisionPanel, bindRestore, assessmentLinks } from './lifecycle.js';
import { locale, tr, localStatus } from './language.js';
const main = document.querySelector('#main');
const repoName = (url) => url.replace('https://github.com/', '');
const count = (n, one, many) => n + ' ' + (n === 1 ? one : many);
const reportText = (r) =>
  [
    r.parentId ? 'Follow-up' : null,
    r.example ? 'Example profile' : null,
    r.collectionBlocked ? 'Tests blocked · Python imports' : r.test
      ? 'Test ' + localStatus(r.test)
      : {
          checkout: 'Checking out',
          test: 'Tests running',
          auswertung: 'Assessment in progress',
          fehlgeschlagen: 'Trial failed',
          abgebrochen: 'Interrupted',
        }[r.status] || 'No trial result',
    r.scenario ? 'Functional trial ' + localStatus(r.scenario) : null,
    localStatus(r.verdict),
  ]
    .filter(Boolean)
    .join(' · ');
function onForm(id, action) {
  const form = document.getElementById(id);
  if (!form) return;
  form.onsubmit = async (ev) => {
    ev.preventDefault();
    const button = ev.submitter || form.querySelector('button');
    const error = form.querySelector('[role=alert]');
    button.disabled = true;
    error.textContent = '';
    try {
      await action(Object.fromEntries(new FormData(form)), form);
    } catch (e) {
      error.textContent = e.message;
    } finally {
      button.disabled = false;
    }
  };
}
const formError = '<p role="alert" class="error"></p>';
const repoLink = (repo) => `<a href="#repo/${repo.id}">${esc(repoName(repo.url))}</a>`;
function bookmarkForm(project, repos) {
  const options = project?.questions.filter((q) => q.answer === null) || [];
  return `<form id="bookmark"><label>GitHub repository<input name="url" type="url" required maxlength="250" list="known-repos" placeholder="https://github.com/owner/repository"></label>
  <datalist id="known-repos">${repos.map((r) => `<option value="${esc(r.url)}"></option>`).join('')}</datalist>
  ${options.length ? `<label>Link to<select name="questionId"><option value="">The project as a whole</option>${options.map((q) => `<option value="${q.id}">${esc(q.text)}</option>`).join('')}</select></label>` : ''}
  <button>${project ? 'Link to project' : 'Save repository'}</button>${formError}</form>`;
}
function bindBookmark(projectId, done) {
  onForm('bookmark', async (data) => {
    const repo = await api('/api/repositories', 'POST', {
      url: data.url,
      projectId,
      questionId: data.questionId || undefined,
    });
    await done(repo);
  });
}
function projectForm() {
  return `<form id="new-project"><label>Project name<input name="name" required maxlength="100" placeholder="What is your project called?"></label>
    <label>First open question <span class="optional">(optional)</span><textarea name="question" maxlength="600" placeholder="What would you like to find out for this project?"></textarea></label>
    <button>Create project</button>${formError}</form>`;
}

function kajutoStatus(p) {
  if (!p.kajutoStatus) return '';
  if (!p.kajutoPresent) return 'Missing from the latest Kajuto import';
  const labels = {
    Continue: 'Continue',
    Undecided: 'Undecided',
    Stopped: 'Stopped',
    Frozen: 'Frozen',
    Parked: 'Parked',
  };
  const date = /^Parked until (.+)$/.exec(p.kajutoStatus);
  if (date && Number.isFinite(Date.parse(date[1])))
    return 'Parked until ' + new Date(date[1]).toLocaleDateString(locale);
  return labels[p.kajutoStatus] || p.kajutoStatus;
}
export function projectsView(space, current, render, say) {
  const { projects } = space;
  const repositories = space.repositories.filter((r) => !r.archived);
  const questions = projects.flatMap((p) =>
    p.questions.filter((q) => q.answer === null).map((q) => ({ ...q, project: p })),
  );
  const directory = projects.length
    ? `<section class="card"><h2>Project directory</h2><label>Search projects<input type="search" id="project-search" placeholder="Name or short description"></label><p id="project-count" class="metadata" aria-live="polite"></p><ul class="rows" id="project-results"></ul><button class="subtle" id="more-projects" hidden>Show more projects</button><details class="section"><summary>Create another project</summary>${projectForm()}</details></section>`
    : `<section class="card"><h2>Your first project</h2>${projectForm()}</section>`;
  main.innerHTML = `<h1>My projects</h1><p class="lede">${count(projects.length, 'project', 'projects')} · ${count(questions.length, 'open question', 'open questions')}</p>
    <div class="grid projects-grid">${directory}<aside>
    ${questions.length ? `<section class="card"><h2>Open questions</h2><ul class="rows">${questions.map((q) => `<li><a href="#projekt/${q.project.id}/${q.id}"><small>${esc(q.project.name)}</small><strong>${esc(q.text)}</strong></a></li>`).join('')}</ul></section>` : ''}
    <section class="card"><h2>Projects from Kajuto</h2><p>${projects.some((p) => p.kajutoStatus) ? count(projects.filter((p) => p.kajutoPresent).length, 'project in the last sync', 'projects in the last sync') : 'Import names, descriptions and status from your local portfolio.'}</p>
    <form id="import-kajuto"><button class="subtle">${projects.some((p) => p.kajutoStatus) ? 'Sync with Kajuto' : 'Import from Kajuto'}</button>${formError}</form></section></aside></div>`;
  onForm('import-kajuto', async (_, form) => {
    const button = form.querySelector('button'),
      title = button.textContent;
    button.textContent = 'Reading from Kajuto …';
    try {
      const result = await api('/api/kajuto/import', 'POST', {});
      if (current()) {
        await render();
        say(
          `Kajuto synced. ${result.total} projects, ${result.added} new, ${result.updated} updated, ${result.missing} missing from portfolio.`,
        );
      }
    } finally {
      button.textContent = title;
    }
  });
  if (projects.length) {
    const search = document.getElementById('project-search'),
      more = document.getElementById('more-projects');
    const visible = new Set(repositories.map((r) => r.id));
    const withActiveSuggestions = projects.map((p) => ({
      ...p,
      suggestions: p.suggestions.filter((s) => visible.has(s.repoId)),
    }));
    const sorted = withActiveSuggestions.sort(
      (a, b) => b.suggestions.length - a.suggestions.length || a.name.localeCompare(b.name, locale),
    );
    let limit = 20;
    function projectList() {
      const term = search.value.trim().toLocaleLowerCase(locale);
      const matches = sorted.filter((p) =>
        (p.name + ' ' + p.description).toLocaleLowerCase(locale).includes(term),
      );
      document.getElementById('project-count').textContent = matches.length
        ? Math.min(limit, matches.length) + ' of ' + count(matches.length, 'project', 'projects')
        : 'No matching project found.';
      document.getElementById('project-results').innerHTML = matches
        .slice(0, limit)
        .map((p) => {
          const info = [
            p.kajutoStatus ? 'Kajuto · ' + kajutoStatus(p) : '',
            count(p.questions.filter((q) => q.answer === null).length, 'open question', 'open questions'),
            count(
              repositories.filter((r) => r.links.some((l) => l.projectId === p.id)).length,
              'Repository',
              'Repositories',
            ),
            p.suggestions.length ? count(p.suggestions.length, 'tool suggestion', 'tool suggestions') : '',
          ]
            .filter(Boolean)
            .join(' · ');
          return `<li><a href="#projekt/${p.id}"><strong>${esc(p.name)}</strong><small>${esc(info)}</small></a></li>`;
        })
        .join('');
      more.hidden = limit >= matches.length;
    }
    search.oninput = () => {
      limit = 20;
      projectList();
    };
    more.onclick = () => {
      limit += 20;
      projectList();
    };
    projectList();
  }
  onForm('new-project', async (data) => {
    const p = await api('/api/projects', 'POST', {
      name: data.name,
      question: data.question.trim() || undefined,
    });
    location.hash = 'projekt/' + p.id;
  });
}
export function projectView(space, id, selected, render) {
  const p = space.projects.find((x) => x.id === id);
  if (!p) throw new Error('This project is no longer in your profile.');
  const assigned = space.repositories.filter((r) => !r.archived && r.links.some((l) => l.projectId === id));
  const open = p.questions.filter((q) => q.answer === null),
    closed = p.questions.filter((q) => q.answer !== null);
  function question(q) {
    const linked = assigned.filter((r) => r.links.some((a) => a.questionId === q.id));
    return `<article class="question" id="q-${q.id}"><h3>${esc(q.text)}</h3>
      ${linked.length ? `<p class="question-links">${linked.map(repoLink).join(' · ')}</p>` : ''}
      ${
        q.answer !== null
          ? `<p>${esc(q.answer)}</p><form id="answer-${q.id}"><button class="subtle">Reopen</button>${formError}</form>`
          : `<details ${q.id === selected ? 'open' : ''}><summary>Record answer</summary><form id="answer-${q.id}"><label>Answer<textarea name="answer" required maxlength="2000"></textarea></label><button>Close question</button>${formError}</form></details>`
      }</article>`;
  }
  const suggestions = p.suggestions.filter(
    (s) =>
      space.repositories.some((r) => r.id === s.repoId && !r.archived) &&
      !assigned.some((r) => r.id === s.repoId),
  );
  main.innerHTML = `<a class="back" href="#projekte">← My projects</a><h1 class="detail-title">${esc(p.name)}</h1>${p.kajutoStatus ? `<p class="metadata">Kajuto · ${esc(kajutoStatus(p))}</p>` : ''}${p.description ? `<p class="lede">${esc(p.description)}</p>` : ''}
    <div class="grid"><section class="card"><h2>Open questions</h2>${open.map(question).join('') || `<p>No open questions for this project.</p>`}
    <form class="section" id="new-question"><label>New question<input name="text" required maxlength="600"></label><button>Add question</button>${formError}</form>
    ${closed.length ? `<details class="section"><summary>Answered questions (${closed.length})</summary>${closed.map(question).join('')}</details>` : ''}</section>
    <aside class="card aside"><h2>Tools for this project</h2>${space.stars?.total ? `<p><a href="#stars/${p.id}">Find matching GitHub stars →</a></p>` : ''}${assigned.length ? `<ul>${assigned.map((r) => `<li>${repoLink(r)}<small>${esc(finding(r.history[0]))}</small><small>${assessmentLinks(r)}</small></li>`).join('')}</ul>` : `<p>Save a find for this project or for a specific question.</p>`}
    <div class="divider"></div>${bookmarkForm(p, space.repositories)}</aside></div>
    ${
      suggestions.length
        ? `<section class="card section"><h2>Suggested uses</h2>${suggestions
            .map((s) => {
              const r = space.repositories.find((r) => r.id === s.repoId);
              return `<article class="question"><h3>${repoLink(r)}</h3><p>${esc(s.reason)}</p>${s.nextTest ? `<p><b>Next trial</b><br>${esc(s.nextTest)}</p>` : ''}<a href="#probe/${s.runId}">Read trial evidence</a></article>`;
            })
            .join('')}</section>`
        : ''
    }`;
  onForm('new-question', async (data) => {
    await api('/api/projects/' + id + '/questions', 'POST', data);
    await render();
  });
  for (const q of p.questions)
    onForm('answer-' + q.id, async (data) => {
      await api('/api/questions/' + q.id, 'PUT', { answer: q.answer === null ? data.answer : null });
      await render();
    });
  bindBookmark(id, render);
  if (selected) document.getElementById('q-' + selected)?.scrollIntoView({ block: 'center' });
}

function changeSummary(repo) {
  if (!repo.baseline && repo.vmTrial?.revision)
    return 'Revision ' + repo.vmTrial.revision.slice(0, 8) + (repo.vmTrial.deleted ? ' · VM removed' : '');
  const s = repo.snapshot,
    c = s?.comparison;
  if (!s)
    return repo.error
      ? 'Refresh failed'
      : repo.baseline
        ? 'Checking for changes …'
        : 'No tested revision for comparison';
  if (!repo.baseline)
    return s.latestRelease ? 'Latest release · ' + s.latestRelease.tag : 'No tested revision for comparison';
  if (!c || c.status === 'unavailable') return 'Commit comparison unavailable';
  if (c.status === 'diverged' || c.status === 'behind') return 'Branch history differs';
  const releases =
    s.releasesPartial && !s.releaseCount
      ? 'no releases in retrieved results'
      : (s.releasesPartial ? 'at least ' : '') + count(s.releaseCount, 'release', 'releases');
  if (c.ahead === 0 && s.releaseCount === 0)
    return s.releasesPartial ? 'No new commits · Release check incomplete' : 'No changes since the trial';
  return count(c.ahead, 'new commit', 'new commits') + ' · ' + releases;
}
export function repositoriesView(space, current, hasProfile, targetId, panel, render, say) {
  const list = space.repositories.filter((r) => !r.archived);
  const archived = space.repositories.some((repo) => repo.archived);
  const activeIds = new Set(list.map(repo => repo.id));
  const runs = list.reduce((count, repo) => count + repo.history.length, 0) + (space.vmTrials || []).filter(job => activeIds.has(job.repoId)).length;
  main.innerHTML = `<section class="workbench" aria-labelledby="bench-title"><div class="bench-heading"><div><h1 id="bench-title">Workbench</h1><p class="library-meta">${list.length} ${list.length === 1 ? 'repository' : 'repositories'} · ${runs} ${runs === 1 ? 'trial' : 'trials'}</p></div>
    <div class="bench-actions">
    ${list.some(r => r.reviewStatus !== 'unavailable') ? '<button type="button" class="subtle" data-reevaluate="" aria-haspopup="dialog">Re-evaluate all</button>' : ''}</div></div>
    <div id="bench-list"></div>${!list.some((repo) => repo.history.some((run) => run.example)) ? '<p class="example-link"><a href="#beispiel">Explore the MimVox example report →</a></p>' : ''}</section>${archived ? '<section id="revisits" class="card section"></section>' : ''}`;
  if (archived) archiveDashboard(space.repositories, hasProfile, current);
  bindReevaluation(main.querySelector('.workbench'), render, say, new Map(list.map((r) => [r.id, r])));
  mountWorkbench(
    document.getElementById('bench-list'),
    list,
    current,
    changeSummary,
    space.projects,
    targetId,
    panel,
    render,
    changes,
    hasProfile,
  );
}

function archiveComparison(repo) {
  const decision = repo.archived;
  if (!decision) return '';
  const then = repo.history.find((run) => run.id === decision.runId);
  const newer = repo.history.find((run) => run.created > decision.created && (run.test || run.scenario));
  if (newer)
    return `<p><a href="#probe/${newer.id}">Trial after you discarded this tool · ${esc(reportText(newer))}</a></p>`;
  const head = repo.snapshot?.head;
  if (!then?.sha || !head || repo.error) return '';
  if (head === then.sha) return `<p>The default branch is still at the revision you tested then.</p>`;
  return `<p>The default branch has changed since you discarded this tool. Run another trial to see whether your reason still applies. <a href="${esc(repo.url)}/compare/${esc(then.sha)}...${esc(head)}" target="_blank" rel="noreferrer">Changes since the archived report ↗</a></p>`;
}
function changes(repo) {
  const s = repo.snapshot,
    b = repo.baseline,
    vm = !b && repo.vmTrial?.revision && repo.vmTrial,
    c = s?.comparison;
  const error = repo.error
    ? `<p class="error">${esc(tr(repo.error.message))}${s ? ' Showing the last successful refresh.' : ''}</p>`
    : '';
  const releases = s && b ? s.releases : s?.latestRelease ? [s.latestRelease] : [];
  const baseline = b
    ? `<p class="metadata">Baseline · <a href="#probe/${b.id}">${esc(b.sha.slice(0, 10))}</a> · ${esc(when(b.finished || b.created))}${b.example ? ' · Example profile' : ''}</p>`
    : vm ? `<p>VM revision <a href="#vm/${esc(vm.id)}">${esc(vm.revision.slice(0, 10))}</a> · ${esc(when(vm.testedAt))}</p>
        ${s?.head && s.head !== vm.revision ? `<a href="${esc(repo.url)}/compare/${esc(vm.revision)}...${esc(s.head)}" target="_blank" rel="noreferrer">Changes since this VM trial ↗</a>` : ''}`
    : '<p>A completed test is needed for comparison.</p>';
  return `<h2>${vm || !repo.history.length ? 'GitHub activity' : 'Since the last trial'}</h2>${baseline}
    ${archiveComparison(repo)}${error}${
      s
        ? `${b ? `<p class="hint"><strong>${esc(changeSummary(repo))}</strong></p>` : ''}<small>Checked ${esc(when(s.checkedAt))} · Branch ${esc(s.branch)}</small>
    ${c?.status === 'unavailable' ? `<p>GitHub cannot compare the tested commit to the main branch. Releases are listed by date.</p>` : ''}
    ${
      c && c.status !== 'unavailable'
        ? `<p class="hint"><a href="${esc(c.url)}" target="_blank" rel="noreferrer">Compare commits on GitHub ↗</a></p>
    ${['behind', 'diverged'].includes(c.status) ? `<p>The main branch is ${c.behind} commits behind the tested revision and includes ${c.ahead} additional commits.</p>` : ''}
    ${c.commits.length ? `<h3 class="section">Commits on the main branch</h3><ul>${c.commits.map((x) => `<li><a href="${esc(x.url)}" rel="noreferrer" target="_blank">${esc(x.title)}</a></li>`).join('')}</ul>${c.ahead > c.commits.length ? `<small>Excerpt. View the full history on GitHub.</small>` : ''}` : ''}`
        : ''
    }
    ${releases.length ? `<h3 class="section">${b ? 'Released since the trial' : 'Latest release'}</h3>${releases.map((r) => `<article class="release"><a href="${esc(r.url)}" target="_blank" rel="noreferrer"><strong>${esc(r.title || r.tag)} ↗</strong></a><small>${r.title && r.tag !== r.title ? esc(r.tag) + ' · ' : ''}${esc(when(r.published))}${r.preview ? ' · Prerelease' : ''}${vm && r.published > vm.testedAt ? ' · Published after the VM trial' : ''}</small>${r.notes ? `<p class="release-notes">${esc(excerpt(r.notes.replace(/[`*#]/g, '')))}</p>` : ''}</article>`).join('')}` : ''}
    ${s.releasesPartial || s.releaseCount > releases.length ? `<small>Showing a selection of releases. <a href="${esc(repo.url)}/releases">All releases on GitHub</a></small>` : ''}`
        : !repo.error
          ? `<small>Checking GitHub …</small>`
          : ''
    }`;
}
function trialProjectPicker(space, repo, profile) {
  if (!profile || profile.includeKajuto) return '';
  const available = space.projects.filter(
    (p) => p.kajutoStatus && !repo.links.some((l) => l.projectId === p.id),
  );
  if (!available.length) return '';
  return `<details class="trial-projects"><summary>Choose projects for this trial</summary>
  <p>Choose up to eight additional Kajuto projects. With no linked or selected Kajuto project, the AI picks up to three from matching project summaries. Selected projects include open questions for this trial.</p>
  <label>Search projects<input type="search" id="trial-project-search" autocomplete="off"></label>
  <div class="project-choices">${available.map((p) => `<label class="trial-project"><input type="checkbox" name="projectId" value="${p.id}"><span>${esc(p.name)}</span></label>`).join('')}</div><p id="selected-projects" aria-live="polite"></p></details>`;
}
export function repositoryView(space, repo, profile, current, render) {
  const vmTrials = repo.vmTrials;
  const insight = repo.insight;
  const activeRun = repo.history.find((r) => ['checkout', 'test', 'auswertung'].includes(r.status));
  main.innerHTML = `<a class="back" href="#${repo.archived ? 'archiv' : 'repos'}">${repo.archived ? '← Archive' : '← Saved repositories'}</a><div class="report-head"><p class="metadata">${esc(repoName(repo.url).split('/')[0])}</p><h1>${esc(repoName(repo.url).split('/')[1])}</h1>
  <p id="repo-description">${esc(latestVM(repo)?.use || repo.snapshot?.description)}</p><a href="${esc(repo.url)}" rel="noreferrer" target="_blank">Repository on GitHub ↗</a></div>
  ${decisionPanel(repo)}
  ${needActions(repo)}
  <div class="repo-actions"><a href="#vm-new/${repo.id}">Local VM trials →</a>${activeRun ? `<a href="#probe/${activeRun.id}">View active trial →</a>` : profile ? `<form id="start"><button class="${paused(repo)?'subtle':''}">${repo.archived ? 'Retest archived repository' : paused(repo) ? 'Run trial anyway' : repo.history.length ? 'Run another trial' : 'Run trial'}</button>${trialProjectPicker(space, repo, profile)}${formError}</form>` : '<button type="button" id="prepare-trial">Set up trial</button>'}
  ${repo.history.length ? `<a href="#probe/${repo.history[0].id}">Latest report · ${esc(finding(repo.history[0]))} →</a>` : ''}</div>
  ${maintenance(repo.insight?.maturity, repo.url)}
  ${
    repo.suggestions.length
      ? `<section class="card fit-section"><h2>For your projects</h2>
  <p>These suggestions connect trial evidence to a specific use in your portfolio.</p>
  <div class="fits">${repo.suggestions
    .map((s, i) => {
      const p = space.projects.find((item) => item.id === s.projectId);
      return `<article><h3><a href="#projekt/${s.projectId}">${esc(s.name)}</a></h3>${p?.kajutoStatus ? `<small>Kajuto · ${esc(kajutoStatus(p))}</small>` : ''}
      <p>${esc(s.reason)}</p>${s.nextTest ? `<p><strong>Next trial</strong><br>${esc(s.nextTest)}</p>` : ''}
      <small>${s.projectSource ? esc(s.projectSource) + ' · ' : ''}<a href="#probe/${s.runId}">Trial evidence</a></small>
      ${repo.links.some((l) => l.projectId === s.projectId) ? `<small>Already linked</small>` : `<form id="accept-fit-${i}"><button class="subtle">Link to this project</button>${formError}</form>`}</article>`;
    })
    .join('')}</div></section>`
      : ''
  }
  <div class="grid"><section class="card"><div id="changes">${changes(repo)}</div><button id="refresh" class="subtle section">Refresh GitHub status</button></section>
  <aside class="card aside"><h2>Trial history</h2>${repo.history.length ? `<ul class="rows">${repo.history.map((r) => `<li><a href="#probe/${r.id}"><strong>${esc(reportText(r))}</strong><small>${esc(when(r.created))}${r.sha ? ' · ' + esc(r.sha.slice(0, 10)) : ''}</small></a></li>`).join('')}</ul>` : `<p>No standard trial yet.</p>`}
  ${vmTrials.length ? `<h3>VM reports</h3><ul class="rows">${vmTrials.map(job => `<li><a href="#vm/${esc(job.id)}"><strong>${esc(vmFinding(job))}</strong><small>${esc(when(job.created))}${job.deleted ? ' · VM removed' : ''}</small></a></li>`).join('')}</ul>` : ''}
  ${insight ? `<details class="hint"><summary>Latest AI assessment${insight.example ? ' (example profile)' : ''}</summary><p class="hint">${esc(insight.summary)}</p><p><strong>Suggested next trial</strong><br>${esc(insight.next)}</p></details>` : ''}

  <div class="divider"></div><h3>Project links</h3>${repo.links.length ? `<ul>${repo.links.map((l, i) => `<li><a href="#projekt/${l.projectId}/${l.questionId}">${esc(l.name)}${l.question ? ' · ' + esc(l.question) : ''}</a><form id="unlink-${i}"><button class="subtle">Remove link</button>${formError}</form></li>`).join('')}</ul>` : ''}
  ${
    space.projects.length
      ? `<form id="attach"><label>Project or open question<select name="link" required><option value="">Select an option</option>${space.projects
          .map(
            (p) =>
              `<optgroup label="${esc(p.name)}"><option value="${p.id}">${esc(p.name)} as a whole</option>${p.questions
                .filter((q) => q.answer === null)
                .map((q) => `<option value="${p.id}/${q.id}">${esc(q.text)}</option>`)
                .join('')}</optgroup>`,
          )
          .join('')}</select></label><button>Link</button>${formError}</form>`
      : `<p><a href="#projekte">Create your first project →</a></p>`
  }</aside></div>`;
  const prepare = document.querySelector('#prepare-trial');
  if (prepare) prepare.onclick = () => prepareTrial(repo);
  bindRestore(repo, render);
  bindNeeds(main.querySelector('[data-needs]'),repo,render);
  repo.suggestions.forEach((s, i) =>
    onForm('accept-fit-' + i, async () => {
      await api('/api/repositories', 'POST', { url: repo.url, projectId: s.projectId });
      await render();
    }),
  );
  const search = document.getElementById('trial-project-search');
  function suggestProjects(detail) {
    if (!search) return;
    const container = main.querySelector('.project-choices'),
      labels = [...container.children];
    const byId = new Map(labels.map((label) => [label.querySelector('input').value, label]));
    const candidates = space.projects.filter((p) => byId.has(p.id));
    const matches = projectMatches(detail, candidates);
    for (const label of labels) label.querySelector('small')?.remove();
    for (const match of matches.reverse()) {
      const label = byId.get(match.id);
      const note = document.createElement('small');
      note.textContent = 'Related topics' + ' · ' + match.matched.slice(0, 3).join(', ');
      label.append(note);
      container.prepend(label);
    }
  }
  if (search) {
    const choices = main.querySelector('.project-choices'),
      summary = document.getElementById('selected-projects');
    function showSelected() {
      const selected = [...choices.querySelectorAll('input:checked')].map(
        (input) => input.nextElementSibling.textContent,
      );
      summary.textContent =
        'Additional selection' +
        ' (' +
        selected.length +
        '/8)' +
        (selected.length ? ' · ' + selected.join(', ') : '');
      for (const input of choices.querySelectorAll('input'))
        input.disabled = selected.length >= 8 && !input.checked;
    }
    choices.onchange = showSelected;
    showSelected();
  }
  suggestProjects(repo);
  if (search)
    search.oninput = () => {
      for (const option of document.querySelectorAll('.trial-project'))
        option.hidden = !option.textContent.toLowerCase().includes(search.value.trim().toLowerCase());
    };
  onForm('start', async (_, form) => {
    const projectIds = new FormData(form).getAll('projectId');
    const j = await api('/api/runs', 'POST', { interactiveEnvironment: true, url: repo.url, locale, projectIds, decisionId:repo.archived?.id, reviewed:repo.need.since });
    location.hash = 'probe/' + j.id;
  });
  repo.links.forEach((l, i) =>
    onForm('unlink-' + i, async () => {
      await api('/api/repositories/' + repo.id + '/assignment', 'DELETE', {
        projectId: l.projectId,
        questionId: l.questionId || undefined,
      });
      await render();
    }),
  );
  onForm('attach', async (data) => {
    const [projectId, questionId] = data.link.split('/');
    await api('/api/repositories', 'POST', { url: repo.url, projectId, questionId });
    await render();
  });
  const button = document.getElementById('refresh');
  async function update(force) {
    button.disabled = true;
    try {
      const latest = await api('/api/repositories/' + repo.id + '/updates', 'POST', { force });
      if (!current()) return;
      suggestProjects(latest);
      const signal=main.querySelector('[data-need-signal]');
      if(signal)signal.innerHTML=signalText(latest);
      document.getElementById('changes').innerHTML = changes({ ...latest, vmTrial:repo.vmTrial });
      document.getElementById('repo-description').textContent = latestVM(repo)?.use || latest.snapshot?.description || '';
    } catch (e) {
      if (current())
        document
          .getElementById('changes')
          .insertAdjacentHTML('beforeend', `<p class="error">${esc(e.message)}</p>`);
    } finally {
      button.disabled = false;
    }
  }
  button.onclick = () => void update(true);
  void update(!!repo.archived);
}
