import { api, esc, when } from './common.js';
import { number } from './language.js';
import { scoreInfo } from './lifecycle.js';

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
    row.text = normalize(
      [
        row.name,
        row.description,
        row.language || '',
        row.license || '',
        ...row.topics,
        ...row.matches.map((m) => projects.get(m.id).name),
      ].join(' '),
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

export async function starsView(main, space, profile, current, projectId, say) {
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
      view: projectId === 'private' && data.connected ? 'private' : 'all',
      project: projects.has(projectId) ? projectId : '',
      sort: 'recent',
      page: 0,
    };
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
      ${
        data.login
          ? `<div class="star-filters">
        <label>Search stars<input type="search" placeholder="Repo, topic, language or project" value="${esc(filters.query)}"></label>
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
  function projectCell(r) {
    const selected = selectedProject(r);
    const project = projects.get(selected);
    const match = r.matches.find((m) => m.id === selected);
    const explanation =
      match?.source ||
      (match?.matched?.length
        ? 'Shared topics · ' + match.matched.join(', ')
        : match
          ? 'Similar project goal'
          : project
            ? 'Your choice'
            : r.private
              ? 'No project suggestion'
              : 'General trial · No project selected');
    const reason =
      match?.reason ||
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
        <label>Project for this trial<select aria-label="Project for ${esc(r.name)}"><option value="">No specific project</option></select></label>
        ${project ? `<a href="#projekt/${project.id}">View project →</a>` : ''}
        ${match?.run ? `<a href="#probe/${match.run}">Read trial evidence →</a>` : ''}</div>
      </details>
      ${reason ? `<p title="${esc(reason)}">${esc(reason)}</p>` : ''}
      ${project?.kajutoStatus?.startsWith('Parked') ? '<small>Parked project</small>' : ''}</div>`;
  }
  function line(r) {
    const [owner, name] = r.name.split('/');
    const known = r.repo;
    const primary = known?.archived
      ? `<a href="#repo/${known.id}">Review archive →</a>`
      : known?.insight?.rating
        ? `<a class="star-score" href="#repos/${known.id}/score">${esc(scoreInfo(known.insight, known.history[0]).label)} →</a>`
        : profile
          ? '<button data-act="run">Run trial</button>'
          : '<a href="#profil">Set up trials →</a>';
    return `<article class="star-row" data-star="${r.id}" aria-label="${esc(r.name)}">
      <div class="star-info"><div class="star-facts">${r.private ? '<strong class="star-private">Private</strong> · ' : ''}<span>★ ${number(r.stars)} GitHub ${r.stars === 1 ? 'star' : 'stars'}</span>${r.language ? ' · ' + esc(r.language) : ''} · Starred ${date(r.starred)}</div>
      <h2><a href="${esc(r.url)}" target="_blank" rel="noreferrer"><span>${esc(owner)}/</span>${esc(name)} ↗</a></h2>
      <p>${esc(r.description || 'No description on GitHub.')}</p>
      <div class="star-tags">${r.archived ? '<b>Archived on GitHub</b>' : ''}${known ? `<a href="#repo/${known.id}">${known.archived ? 'In archive' : 'In Workbench'}</a>` : ''}${r.topics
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
              (!known?.archived && known?.insight?.rating && profile
                ? '<button class="subtle" data-act="run">Run again</button>'
                : '') +
              '<button class="subtle" data-act="dismiss">Hide from inbox</button>'
      }</div>
        <div class="error" role="alert"></div></article>`;
  }
  function draw() {
    const words = normalize(filters.query).trim().split(/\s+/);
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
    find('.star-list').innerHTML =
      visible
        .slice(start, start + pageSize)
        .map(line)
        .join('') ||
      '<div class="card"><h2>No matching stars</h2><button class="subtle" data-reset>Clear filters</button></div>';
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
    el.querySelector('summary').focus({ preventScroll: true });
  }
  root.addEventListener(
    'toggle',
    (e) => {
      const el = e.target.closest('[data-star]');
      if (!el || !e.target.open) return;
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
    if (b.dataset.choice) return selectProject(el, b.dataset.choice);
    const action = b.dataset.act;
    if (!action || el.ariaBusy === 'true') return;
    const r = rows.get(Number(el.dataset.star));
    const project = selectedProject(r);
    el.ariaBusy = 'true';
    b.disabled = true;
    try {
      if (action === 'run') {
        const job = await api('/api/runs', 'POST', { url: r.url, projectIds: project ? [project] : [] });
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
        updateCounts();
        draw();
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
          if (root.querySelector('article details[open],article:focus-within')) {
            find('.star-progress').innerHTML =
              '<button class="subtle" data-reset>Updated stars available · Reload inbox</button>';
            find('.star-progress button').onclick = (e) => {
              e.stopPropagation();
              data = next;
              render();
              poll();
            };
            return;
          }
          data = next;
          joinLibrary(data.rows, space);
          rows = new Map(data.rows.map((r) => [r.id, r]));
          document.querySelector('[data-count="stars"]').textContent = number(data.total);
          find('[data-total]').textContent = starTotal(data);
          updateCounts();
          draw();
          find('.star-sync small').textContent = 'Last sync · ' + when(data.synced);
        }
        find('.error').textContent = state.error;
      } catch {
        find('.error').textContent = 'The lab is offline. Showing saved stars.';
      }
      if (current() && token === generation) setTimeout(check, data.mode === 'matching' ? 1200 : 30000);
    };
    setTimeout(check, data.mode === 'matching' ? 1000 : 30000);
  }
  render();
  if (data.login) poll();
}
