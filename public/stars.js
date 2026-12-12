import { api, esc, when } from './common.js';
import { number } from './language.js';
import { assessmentLinks } from './lifecycle.js';
import { paused, decisionLabel } from './need-options.js';
import { inboxBrief } from './repository-brief.js';
import { latestVM, reportFields, searchIndex, searchTerms, shortQuestion, vmFinding } from './trial-evidence.js';

const pageSize = 24;
const normalize = (x) =>
  String(x)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[-_/]+/g, ' ');
const date = (value) => new Date(value).toLocaleDateString('en', { dateStyle: 'medium' });
const choices = new Map();
let filters = { query: '', view: 'all', project: '', sort: 'recent', page: 0 };

function joinLibrary(rows, space) {
  const library = new Map(space.repositories.map((r) => [r.url.toLowerCase(), r]));
  const projects = new Map(space.projects.map((p) => [p.id, p]));
  for (const row of rows) {
    row.repo = library.get(row.url.toLowerCase());
    row.matches = row.matches.filter((m) => projects.has(m.id));
    row.text = searchIndex(
      [
        row.name,
        row.description,
        row.content?.intro,
        row.content?.structure,
        row.content?.symbols,
        row.content?.packages,
        ...(row.content?.hints || []),
        row.language || '',
        row.license || '',
        ...row.topics,
        ...row.matches.map((m) => projects.get(m.id).name),
        ...(row.repo?.history || []).flatMap(reportFields),
        ...(row.repo?.vmTrials || []).flatMap(reportFields),
      ],
    );
  }
}

function accountForm(login) {
  return `<form class="star-account"><label>GitHub username<input required maxlength="39" name="login" placeholder="octocat" value="${esc(login)}" autocapitalize="none" autocomplete="off"></label>
    <button>${login ? 'Use this account' : 'Import public stars'}</button></form>
    <small>Public repositories only. <a href="#profil">Connect GitHub in Settings</a> for private stars and a higher API limit. Sync runs every 30 minutes while the lab is running.</small>`;
}

function starTotal(data) {
  return data.connected
    ? number(data.total) + ' stars · ' + number(data.privateCount) + ' private'
    : number(data.total) + ' public stars';
}

export async function starsView(main, space, profile, current, projectId, say, briefId) {
  let data = await api('/api/stars');
  if (!current()) return;
  const projects = new Map(space.projects.map((p) => [p.id, p]));
  const sorted = [...projects.values()].sort((a, b) => a.name.localeCompare(b.name));
  const options = (list) => list.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join('');
  if (projectId) choices.clear();
  if (
    projectId ||
    (filters.view === 'private' && !data.connected) ||
    (!projects.has(filters.project) && filters.project)
  )
    filters = {
      query: '',
      view: ['content', 'unmatched'].includes(projectId)
        ? projectId
        : projectId === 'private' && data.connected
          ? 'private'
          : 'all',
      project: projects.has(projectId) ? projectId : '',
      sort: 'recent',
      page: 0,
    };
  const target = projectId === 'brief' && data.rows.find((r) => r.id === Number(briefId));
  if (target) {
    filters.query = target.name;
    if (target.dismissed) filters.view = 'dismissed';
  }
  const root = document.createElement('section');
  root.className = 'stars';
  main.replaceChildren(root);
  const find = (selector) => root.querySelector(selector);
  let visible,
    rows,
    generation = 0;
  const viewOptions = [
    ['all', 'All stars', (r) => !r.dismissed],
    ['match', 'Project matches', (r) => !r.dismissed && r.matches.length],
    ['content', 'Content matches', (r) => !r.dismissed && r.matches.some((m) => m.fromContent)],
    ['unmatched', 'No project match', (r) => !r.dismissed && !r.matches.length],
    ['private', 'Private', (r) => !r.dismissed && r.private],
    ['new', 'Unreviewed', (r) => !r.dismissed && !r.repo],
    ['saved', 'In Workbench', (r) => !r.dismissed && r.repo && !r.repo.archived],
    ['archive', 'In archive', (r) => !r.dismissed && r.repo?.archived],
    ['upstream', 'Archived on GitHub', (r) => !r.dismissed && r.archived],
    ['dismissed', 'Hidden', (r) => r.dismissed],
  ];

  function render() {
    joinLibrary(data.rows, space);
    rows = new Map(data.rows.map((r) => [r.id, r]));
    const badge = document.querySelector('[data-count="stars"]');
    badge.textContent = number(rows.size);
    root.innerHTML = `<div class="star-head"><div><h1>Star inbox</h1>
      ${data.login ? `<p><a href="https://github.com/${esc(data.login)}?tab=stars" target="_blank" rel="noreferrer">@${esc(data.login)} ↗</a> · <span data-total>${starTotal(data)}</span></p>` : '<p>Bring your GitHub bookmarks into the lab.</p>'}</div>
      ${data.login ? `<div class="star-sync"><button class="subtle" data-sync>Sync now</button><small>Last sync · ${esc(when(data.synced))}</small></div>` : ''}</div>
      <div class="star-settings">${data.connected ? '<a href="#profil">GitHub connected</a> · Sync every 30 min' : data.login ? `<details><summary>Automatic sync · Every 30 min</summary>${accountForm(data.login)}</details>` : accountForm('')}</div>
      <p role="status" class="star-progress"></p><p class="error" role="alert">${esc(data.error)}</p>
      <div class="star-analysis"></div>
      ${
        data.login
          ? `<div class="star-filters">
        <label>Search stars<input type="search" placeholder="Repo, task, topic or project" value="${esc(filters.query)}"></label>
        <button class="subtle star-expand" aria-expanded="${!!(filters.project || filters.view !== 'all' || filters.sort !== 'recent')}" aria-controls="star-project star-view star-sort">Filters</button>
        <label>Project<select id="star-project"><option value="">All projects</option>${options(sorted)}</select></label>
        <label>Show<select id="star-view"></select></label>
        <label>Sort by<select id="star-sort"><option value="recent">Newest stars</option><option value="old">Oldest stars</option><option value="updated">Last push</option><option value="popular">Most stars</option></select></label></div>
        <div class="star-meta"><b id="star-count" role="status"></b><span id="star-model"></span></div>
        <div class="star-list"></div><div class="star-pages"></div>`
          : ''
      }`;
    if (find('form'))
      find('form').onsubmit = (event) => {
        event.preventDefault();
        void sync(event.target.elements.login.value.trim());
      };
    if (!data.login) return;
    find('[data-sync]').onclick = () => sync(data.login);
    showAnalysis();
    const toggle = find('.star-expand');
    toggle.onclick = () =>
      toggle.setAttribute('aria-expanded', String(toggle.getAttribute('aria-expanded') !== 'true'));
    find('#star-sort').value = filters.sort;
    find('#star-project').value = filters.project;
    for (const [selector, key] of [
      ['input[type=search]', 'query'],
      ['#star-view', 'view'],
      ['#star-sort', 'sort'],
      ['#star-project', 'project'],
    ]) {
      const el = find(selector);
      el[key === 'query' ? 'oninput' : 'onchange'] = () => {
        if (key === 'project') choices.clear();
        filters[key] = el.value;
        filters.page = 0;
        draw();
      };
    }
    updateCounts();
    draw();
  }

  function showAnalysis(state = data) {
    const box = find('.star-analysis');
    if (!state.connected || !state.rows.length) return;
    const a = state.analysis || {};
    const checked = state.rows.filter((r) => r.content).length;
    const matches = state.rows.filter((r) => !r.dismissed && r.matches.some((m) => m.fromContent)).length;
    const missing = state.rows.filter((r) => !r.matches.length);
    const pending = missing.filter((r) => !r.content).length;
    const done = a.checked + a.failed;
    const running = a.running || state.mode === 'matching';
    const message = running
      ? a.phase === 'reading'
        ? `Reading repositories · ${number(done)} of ${number(a.total)}`
        : 'Matching projects locally…'
      : `${number(checked)} analyzed · ${number(missing.length)} without a match`;
    box.innerHTML = `<div><strong>Repository analysis</strong>
      <span role="status">${message}</span>
      ${a.running && a.total ? `<progress value="${done}" max="${a.total}" aria-label="Repositories processed"></progress>` : ''}
      <small>Checks README, folders and selected source files locally. No code runs.</small>
      ${a.error || a.failed ? `<small class="error">${esc(a.error || number(a.failed) + ' unavailable. Retry to check missing files.')}</small>` : ''}</div>
      <div>${matches ? `<a href="#stars/content">${number(matches)} content match${matches === 1 ? '' : 'es'} →</a>` : ''}
      ${!running && missing.length && state.mode !== 'none' ? `<button class="subtle" data-analyze>${pending ? 'Analyze unmatched' : 'Recheck unmatched'}</button>` : ''}</div>`;
    const button = box.querySelector('button');
    if (button)
      button.onclick = async () => {
        button.disabled = true;
        try {
          data.analysis = await api('/api/stars/analyze', 'POST', { login: data.login, refresh: !pending });
          if (!current()) return;
          showAnalysis();
          poll();
        } catch (error) {
          button.disabled = false;
          find('.error').textContent = error.message;
        }
      };
  }

  function contentDetails(r) {
    const c = r.content;
    if (!c) return '';
    const files = c.paths.map(
      (path) =>
        `<a href="${esc(r.url)}/blob/${esc(c.sha)}/${esc(path.split('/').map(encodeURIComponent).join('/'))}" target="_blank" rel="noreferrer">${esc(path)} ↗</a>`,
    );
    return `<details class="star-evidence"><summary>${c.readme ? 'README · ' : ''}Folder structure · ${c.code ? number(c.code) + ' source file' + (c.code === 1 ? '' : 's') : 'No source sampled'}</summary>
      <small>${esc(when(c.checked))} · <a target="_blank" rel="noreferrer" href="${esc(r.url)}/tree/${esc(c.sha)}">${esc(c.sha.slice(0, 8))} ↗</a></small>
      ${!c.readme ? '<small>No readable README in this sample.</small>' : ''}
      ${c.intro && r.description ? `<small>README · ${esc(c.intro)}</small>` : ''}
      ${c.hints?.map((hint) => `<small>Possible use · ${esc(hint)}</small>`).join('') || ''}
      ${c.structure ? `<small>Structure · ${esc(c.structure)}</small>` : ''}
      ${c.symbols ? `<small>Code · ${esc(c.symbols)}</small>` : ''}
      ${c.packages ? `<small>Manifest · ${esc(c.packages)}</small>` : ''}
      ${files.join('')}
      ${!r.matches.length ? '<small>No strong connection to an active project yet.</small>' : ''}</details>`;
  }

  function updateCounts() {
    find('#star-view').innerHTML = viewOptions
      .map(
        ([key, label, test]) =>
          `<option value="${key}">${label} (${number(data.rows.filter(test).length)})</option>`,
      )
      .join('');
    find('#star-view').value = filters.view;
  }

  function showMatchCount() {
    const count = visible.filter((r) => r.matches.length).length;
    const method = {
      semantic: 'Local AI + keywords',
      keywords: 'Keyword matching · local model unavailable',
      matching: 'Matching projects locally…',
      none: 'Add projects to see matches',
    }[data.mode];
    find('#star-model').textContent = number(count) + ' with project suggestions · ' + method;
  }

  function selectedProject(r) {
    const id = choices.get(r.id) ?? (filters.project || r.matches[0]?.id || '');
    return projects.has(id) ? id : '';
  }
  function matchLabel(match, project, r) {
    return (
      match?.source ||
      (match?.fromContent
        ? 'Content match · ' + (match.matched.length ? match.matched.join(', ') : 'Similar goal')
        : match?.matched?.length
          ? 'Shared topics · ' + match.matched.join(', ')
          : match
            ? 'Similar project goal'
            : project
              ? 'Your choice'
              : r.private
                ? 'No project suggestion'
                : 'Trial · Automatic project selection')
    );
  }
  function projectCell(r) {
    if (!projects.size) {
      const vm = r.repo && latestVM(r.repo);
      return vm ? `<div class="star-fit"><small>VM trial</small><p>${esc(shortQuestion(vm.question) || vm.use || vm.phase)}</p></div>`
        : '<div class="star-fit"><small>No projects linked</small><a href="#projekte">Add projects →</a></div>';
    }
    const selected = selectedProject(r);
    const project = projects.get(selected);
    const match = r.matches.find((m) => m.id === selected);
    const explanation = matchLabel(match, project, r);
    const league = r.repo?.leagueFinding;
    const related = league && r.repo.history.some((run) =>
      run.id === league.runId && (run.followupProjectId === selected || run.id === match?.run));
    const reason = related
      ? league.outcome === 'match'
        ? 'Both clients saw the same official City League standings. The score covers the practice leaderboard.'
        : 'The latest City League trial did not verify matching standings.'
      : match?.reason ||
      project?.questions.find(
        (q) => q.answer == null && match?.matched?.some((term) => normalize(q.text).includes(term)),
      )?.text ||
      project?.description;
    if (r.private)
      return `<div class="star-fit"><small>${esc(explanation)}</small>
        ${[...r.matches]
          .sort((a, b) => Number(b.id === selected) - Number(a.id === selected))
          .map((m) => `<a href="#projekt/${m.id}">${esc(projects.get(m.id).name)}</a>`)
          .join(' · ')}
        ${reason ? `<p title="${esc(reason)}">${esc(reason)}</p>` : ''}</div>`;
    return `<div class="star-fit"><small>${esc(explanation)}</small>
      <details><summary title="Choose the project for this trial">${project ? esc(project.name) : 'Choose a project'}${r.matches.length > (match ? 1 : 0) ? ` <span>+${r.matches.length - (match ? 1 : 0)} more</span>` : ''}</summary>
        <div class="star-options">${r.matches
          .filter((m) => m.id !== selected)
          .map((m) => `<button class="subtle" data-choice="${m.id}">${esc(projects.get(m.id).name)}</button>`)
          .join('')}
        <label>Project for this trial<select aria-label="Project for ${esc(r.name)}"><option value="">Automatic selection</option></select></label>
        ${project ? `<a href="#projekt/${project.id}">View project →</a>` : ''}
        ${match?.run ? `<a href="#probe/${match.run}">Read trial evidence →</a>` : ''}</div>
      </details>
      ${reason ? `<p title="${esc(reason)}">${esc(reason)}</p>` : ''}
      ${project?.kajutoStatus?.startsWith('Parked') ? '<small>Parked project</small>' : ''}</div>`;
  }
  function showBrief(el, r) {
    if (!el) return;
    const panel = el.querySelector('[data-star-brief]');
    if (panel.hidden || !current() || !el.isConnected || rows.get(r.id) !== r) return;
    const selected = selectedProject(r);
    const matches = r.matches.map((m) => {
      const project = projects.get(m.id);
      let explanation = matchLabel(m, project, r);
      if (!m.source && !m.matched?.length && project.description)
        explanation += ' · ' + project.description.slice(0, 150);
      return { ...m, name: project.name, explanation };
    });
    matches.sort((a, b) => Number(b.id === selected) - Number(a.id === selected));
    if (selected && !matches.some((m) => m.id === selected))
      matches.unshift({
        id: selected,
        name: projects.get(selected).name,
        explanation: 'Your choice · No automatic match',
      });
    panel.innerHTML = inboxBrief(r, matches, data.synced);
  }
  async function toggleBrief(el, button, r) {
    const panel = el.querySelector('[data-star-brief]');
    panel.hidden = !panel.hidden;
    button.setAttribute('aria-expanded', String(!panel.hidden));
    if (panel.hidden) return;
    if (panel.getBoundingClientRect().top > innerHeight - 160) button.scrollIntoView({ block: 'start' });
    const saved = r.repo?.snapshot;
    if (r.brief || r.reading || (saved?.readme && saved.pushed === r.pushed)) return showBrief(el, r);
    r.reading = true;
    r.briefError = false;
    showBrief(el, r);
    try {
      r.brief = await api('/api/stars/' + r.id + '/brief', 'POST', { login: data.login });
    } catch {
      r.briefError = true;
    } finally {
      r.reading = false;
      showBrief(find(`[data-star="${r.id}"]`), r);
    }
  }
  function line(r) {
    const [owner, name] = r.name.split('/');
    const known = r.repo;
    const vm = known && latestVM(known);
    const trial = known?.history.find(run => !run.example);
    const primary = known?.archived
      ? `<a href="#repo/${known.id}">Review archive →</a>`
      : paused(known)
        ? `<a href="#repo/${known.id}">${esc(decisionLabel(known))} · Review →</a>`
      : vm
        ? `<a href="#vm/${esc(vm.id)}">${esc(vmFinding(vm))} · VM report →</a>`
      : trial?.measurements?.length
        ? `<a href="#probe/${esc(trial.id)}">Measured separately · Report →</a>`
      : known?.insight?.rating
        ? `<div class="star-score">${assessmentLinks(known)}</div>`
        : profile
          ? '<button data-act="run">Run trial</button>'
          : '<a href="#profil">Set up trials →</a>';
    return `<article class="star-row" data-star="${r.id}" aria-label="${esc(r.name)}">
      <div class="star-info"><div class="star-facts">${r.private ? '<strong class="star-private">Private</strong> · ' : ''}<span>★ ${number(r.stars)} GitHub ${r.stars === 1 ? 'star' : 'stars'}</span>${r.language ? ' · ' + esc(r.language) : ''} · Starred ${date(r.starred)}</div>
      <h2><button class="subtle star-open" aria-expanded="false" aria-controls="star-brief-${r.id}" aria-label="Key questions for ${esc(r.name)}"><span><span class="star-owner">${esc(owner)}/</span>${esc(name)}</span><span class="star-key">Key questions <span aria-hidden="true">⌄</span></span></button></h2>
      <p>${esc(vm?.use || r.description || r.content?.intro || 'No description on GitHub.')}</p>
      ${contentDetails(r)}
      <div class="star-tags"><a href="${esc(r.url)}" target="_blank" rel="noreferrer" aria-label="Open ${esc(r.name)} on GitHub">GitHub ↗</a>${r.archived ? '<b>Archived on GitHub</b>' : ''}${known ? `<a href="#repo/${known.id}">${known.archived ? 'In archive' : 'In Workbench'}</a>` : ''}${r.topics
        .slice(0, 3)
        .map((t) => `<button class="subtle" data-topic="${esc(t)}">${esc(t)}</button>`)
        .join('')}</div>
      ${known?.archived ? `<p>Discarded · ${esc(known.archived.reason)}</p>` : ''}</div>
      ${projectCell(r)}
      <div class="star-actions">${
        r.dismissed
          ? '<button class="subtle" data-act="restore">Return to inbox</button>'
          : r.private
            ? '<small>Private repos stay local. Trials require public code.</small><button class="subtle" data-act="dismiss">Hide from inbox</button>'
            : primary +
              (!known ? '<button class="subtle" data-act="save">Save to Workbench</button>' : '') +
              (!paused(known) && known?.insight?.rating && profile
                ? '<button class="subtle" data-act="run">Run again</button>'
                : '') +
              '<button class="subtle" data-act="dismiss">Hide from inbox</button>'
      }</div>
        <div class="error" role="alert"></div>
        <section data-star-brief id="star-brief-${r.id}" aria-label="Key questions for ${esc(r.name)}" hidden></section></article>`;
  }
  function draw() {
    const words = searchTerms(filters.query);
    const test = viewOptions.find(([key]) => key === filters.view)[2];
    visible = data.rows.filter(
      (r) =>
        test(r) &&
        words.every((w) => r.text.includes(w)) &&
        (!filters.project || r.matches.some((m) => m.id === filters.project)),
    );
    if (filters.sort === 'old') visible.reverse();
    if (filters.sort === 'updated') visible.sort((a, b) => (b.pushed || '').localeCompare(a.pushed || ''));
    if (filters.sort === 'popular') visible.sort((a, b) => b.stars - a.stars);
    const pages = Math.ceil(visible.length / pageSize);
    filters.page = Math.min(filters.page, Math.max(0, pages - 1));
    const start = filters.page * pageSize;
    const applied = [
      projects.get(filters.project)?.name,
      filters.view !== 'all' && viewOptions.find(([key]) => key === filters.view)[1],
      filters.sort !== 'recent' && find('#star-sort').selectedOptions[0].textContent,
    ].filter(Boolean);
    find('.star-expand').textContent = 'Filters' + (applied.length ? ' · ' + applied.join(' · ') : '');
    find('#star-count').textContent =
      number(visible.length) + (visible.length === 1 ? ' repository' : ' repositories');
    showMatchCount();
    const open = [...root.querySelectorAll('.star-open[aria-expanded=true]')].map(
      (button) => button.closest('[data-star]').dataset.star,
    );
    const focused = root.querySelector('.star-open:focus')?.closest('[data-star]').dataset.star;
    find('.star-list').innerHTML =
      visible
        .slice(start, start + pageSize)
        .map(line)
        .join('') ||
      '<div class="card"><h2>No matching stars</h2><button class="subtle" data-reset>Clear filters</button></div>';
    for (const id of open) {
      const el = find(`[data-star="${id}"]`);
      if (!el) continue;
      el.querySelector('.star-open').setAttribute('aria-expanded', 'true');
      el.querySelector('[data-star-brief]').hidden = false;
      showBrief(el, rows.get(Number(id)));
    }
    if (focused) find(`[data-star="${focused}"] .star-open`)?.focus({ preventScroll: true });
    find('.star-pages').innerHTML =
      pages <= 1
        ? ''
        : `<button class="subtle" data-page="-1" ${filters.page === 0 ? 'disabled' : ''}>← Previous</button>Page ${filters.page + 1} of ${pages}<button class="subtle" data-page="1" ${filters.page === pages - 1 ? 'disabled' : ''}>Next →</button>`;
  }
  async function sync(login) {
    if (!login || find('form button')?.disabled || find('[data-sync]')?.disabled) return;
    const progress = find('.star-progress');
    progress.textContent = 'Reading stars from GitHub…';
    find('.error').textContent = '';
    for (const b of root.querySelectorAll('form button,[data-sync]')) b.disabled = true;
    try {
      await api('/api/stars/sync', 'POST', { login });
      if (data.login !== login.toLowerCase()) {
        filters = { query: '', project: '', view: 'all', sort: 'recent', page: 0 };
        choices.clear();
      }
      data = await api('/api/stars');
      if (!current()) return;
      render();
      find('.star-progress').textContent = 'Synced ' + starTotal(data) + '.';
      poll();
    } catch (error) {
      progress.textContent = '';
      find('.error').textContent = error.message;
      for (const b of root.querySelectorAll('form button,[data-sync]')) b.disabled = false;
    }
  }

  function selectProject(el, id) {
    const r = rows.get(Number(el.dataset.star));
    choices.set(r.id, id);
    el.querySelector('.star-fit').outerHTML = projectCell(r);
    showBrief(el, r);
    el.querySelector('.star-fit summary').focus({ preventScroll: true });
  }
  root.addEventListener(
    'toggle',
    (e) => {
      const el = e.target.closest('[data-star]');
      if (!el || !e.target.open || !e.target.closest('.star-fit')) return;
      const r = rows.get(Number(el.dataset.star));
      const select = e.target.querySelector('select');
      if (select.options.length === 1) select.insertAdjacentHTML('beforeend', options(sorted));
      select.value = selectedProject(r);
      select.onchange = () => selectProject(el, select.value);
    },
    true,
  );
  root.onclick = async (event) => {
    const b = event.target.closest('button');
    if (!b) return;
    if (b.hasAttribute('data-reset')) {
      filters.query = filters.project = '';
      filters.view = 'all';
      filters.page = 0;
      render();
      return;
    }
    if (b.dataset.page) {
      filters.page += Number(b.dataset.page);
      draw();
      find('.star-filters').scrollIntoView();
      return;
    }
    if (b.dataset.topic) {
      find('input[type=search]').value = filters.query = b.dataset.topic;
      filters.page = 0;
      draw();
      return;
    }
    const el = b.closest('[data-star]');
    if (!el) return;
    if (b.classList.contains('star-open')) return toggleBrief(el, b, rows.get(Number(el.dataset.star)));
    if (b.dataset.choice) return selectProject(el, b.dataset.choice);
    const action = b.dataset.act;
    if (!action || el.ariaBusy === 'true') return;
    const r = rows.get(Number(el.dataset.star));
    const project = selectedProject(r);
    el.ariaBusy = 'true';
    b.disabled = true;
    try {
      if (action === 'run') {
        const job = await api('/api/runs', 'POST', { interactiveEnvironment: true, url: r.url, projectIds: project ? [project] : [] });
        if (current()) location.hash = 'probe/' + job.id;
      } else if (action === 'save') {
        const repo = await api('/api/repositories', 'POST', { url: r.url });
        r.repo = { ...repo, history: [], links: [], suggestions: [] };
        space.repositories.push(r.repo);
        document.querySelector('[data-count="repos"]').textContent = space.repositories.filter(
          (item) => !item.archived,
        ).length;
        say('Saved to Workbench. No trial started.');
      } else {
        await api('/api/stars/' + r.id, 'PUT', { login: data.login, dismissed: action === 'dismiss' });
        r.dismissed = action === 'dismiss';
        say(r.dismissed ? 'Hidden from the inbox. Your GitHub star is unchanged.' : 'Returned to inbox.');
      }
      if (action !== 'run') {
        showAnalysis();
        updateCounts();
        draw();
        if (action === 'save') {
          const link = find(`[data-star="${r.id}"] a[href^="#repo/"]`);
          (link || find('input[type="search"]'))?.focus({ preventScroll: true });
        }
      }
    } catch (error) {
      el.querySelector('[role=alert]').textContent = error.message;
    } finally {
      b.disabled = false;
      el.ariaBusy = 'false';
    }
  };
  function poll() {
    const token = ++generation;
    const check = async () => {
      if (!current() || token !== generation) return;
      try {
        const state = await api('/api/stars/status');
        if (!current() || token !== generation) return;
        if (
          state.connected !== data.connected ||
          state.synced !== data.synced ||
          state.analysis?.finished !== data.analysis?.finished ||
          (data.mode === 'matching' && state.mode !== 'matching')
        ) {
          const next = await api('/api/stars');
          if (!current() || token !== generation) return;
          if (next.connected !== data.connected || next.login !== data.login) {
            data = next;
            render();
            poll();
            return;
          }
          const synced = next.synced !== data.synced;
          if (
            root.querySelector('article details[open],article:focus-within:not(:has(.star-open:focus))') ||
            (synced && root.querySelector('.star-open[aria-expanded=true]'))
          ) {
            showAnalysis(next);
            find('.star-progress').innerHTML =
              '<button class="subtle" data-reset>Updated stars available · Reload inbox</button>';
            find('.star-progress button').onclick = (e) => {
              e.stopPropagation();
              data = next;
              render();
              poll();
            };
            setTimeout(check, next.mode === 'matching' || next.analysis?.running ? 1500 : 30000);
            return;
          }
          find('.star-progress').replaceChildren();
          // Local ranking can finish while a README is in flight. Keep the active row and its request.
          if (!synced) next.rows = next.rows.map((r) => Object.assign(rows.get(r.id) || {}, r));
          data = next;
          joinLibrary(data.rows, space);
          rows = new Map(data.rows.map((r) => [r.id, r]));
          document.querySelector('[data-count="stars"]').textContent = number(data.total);
          find('[data-total]').textContent = starTotal(data);
          updateCounts();
          draw();
          find('.star-sync small').textContent = 'Last sync · ' + when(data.synced);
          showAnalysis();
        } else if (state.analysis?.running || data.analysis?.running) {
          data.analysis = state.analysis;
          showAnalysis();
        }
        find('.error').textContent = state.error;
      } catch {
        find('.error').textContent = 'The lab is offline. Showing saved stars.';
      }
      if (current() && token === generation)
        setTimeout(check, data.mode === 'matching' || data.analysis?.running ? 1500 : 30000);
    };
    setTimeout(check, data.mode === 'matching' || data.analysis?.running ? 1000 : 30000);
  }
  render();
  if (target) {
    const button = find(`[data-star="${target.id}"] .star-open`);
    button?.click();
    button?.scrollIntoView({ block: 'start' });
  }
  if (data.login) poll();
}
