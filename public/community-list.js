import { checkNames } from './community-checks.js';

const escape = (text) =>
  String(text).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const date = (value) =>
  new Date(value + 'T12:00:00Z').toLocaleDateString('en-GB', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

function checkLine(check, url) {
  const { passed, failed, blocked } = check;
  const mixed = passed && failed;
  const count = passed + failed + blocked;
  const verdict = mixed ? 'Mixed results' : passed ? 'Passed' : failed ? 'Failed' : 'Blocked';
  const label = check.release ? escape(check.release) : escape(check.revision.slice(0, 9));
  const link = check.release
    ? '/releases/tag/' + encodeURIComponent(check.release)
    : '/tree/' + check.revision;
  const observations = [
    passed && passed + ' passed',
    failed && failed + ' failed',
    blocked && blocked + ' blocked',
  ]
    .filter(Boolean)
    .join(' · ');
  return `<div class="pool-check">
    <div><strong>${escape(checkNames[check.test])}</strong>
      <small><a href="${url + link}" target="_blank" rel="noreferrer">${label}</a> · Linux container · Test v${check.version} · ${date(check.date)}</small></div>
    <div class="pool-numbers"><span class="pool-result ${mixed || failed ? 'conflict' : !passed ? 'blocked' : ''}">${verdict}</span>
    <small>${count} ${count === 1 ? 'lab' : 'labs'} · ${observations}</small></div></div>`;
}

export function communityList(root, load, personal) {
  root.innerHTML = `<form class="pool-search" role="search">
    <label>Search public repositories<input type="search" name="q" placeholder="Owner or repository" maxlength="140" autocomplete="off"></label>
    <button>Search</button></form>
    <div class="pool-summary"><span role="status"></span><button type="button" class="subtle" data-refresh>Refresh</button></div>
    <div class="pool-items"></div><div class="pool-pages"></div>`;
  const form = root.querySelector('form');
  const results = root.querySelector('.pool-items');
  const status = root.querySelector('[role=status]');
  const pages = root.querySelector('.pool-pages');
  let query = '',
    offset = 0,
    number = 0;
  async function draw() {
    const current = ++number;
    status.textContent = 'Checking the pool…';
    pages.replaceChildren();
    try {
      const { entries, total } = await load(new URLSearchParams({ q: query, offset }));
      if (current !== number || !root.isConnected) return;
      if (!entries.length && offset > 0) {
        offset = 0;
        return draw();
      }
      status.textContent =
        (total > 30 ? offset + 1 + '–' + (offset + entries.length) + ' of ' : '') +
        total +
        (total === 1 ? ' repository' : ' repositories');
      results.replaceChildren();
      if (!entries.length) {
        results.innerHTML = query
          ? '<div class="card"><h3>No matching repositories</h3><button class="subtle">Clear search</button></div>'
          : `<div class="card pool-empty"><h2>No public trials yet</h2><p>The first eligible trial from a participating lab will appear here. Importing stars and saving repositories stay private.</p>${personal ? '<a href="#repos" class="textlink">Open my workbench →</a>' : ''}</div>`;
        if (query)
          results.querySelector('button').onclick = () => {
            form.elements.q.value = '';
            form.requestSubmit();
          };
      }
      for (const repo of entries) {
        const card = document.createElement('article');
        const url = 'https://github.com/' + escape(repo.name);
        card.className = 'card pool-entry';
        const checks = repo.checks.map((check) => checkLine(check, url));
        card.innerHTML = `<div class="pool-top"><div><h2><a href="${url}" rel="noreferrer" target="_blank">${escape(repo.name)} ↗</a></h2>
          <small>Last evaluated ${date(repo.date)} · <a href="${url}/tree/${repo.revision}" rel="noreferrer" target="_blank">${escape(repo.revision.slice(0, 9))}</a></small></div></div>
          ${!repo.checks.some((c) => c.revision === repo.revision) ? '<p class="pool-open">Open · No standard check for this revision yet.</p>' : ''}
          ${checks.slice(0, 4).join('')}
          ${checks.length > 4 ? '<details><summary>Show ' + (checks.length - 4) + ' more checks</summary>' + checks.slice(4).join('') + '</details>' : ''}`;
        if (personal) personal(card.querySelector('.pool-top'), repo.name);
        results.append(card);
      }
      for (const [label, delta] of [
        ['Previous', -30],
        ['Next', 30],
      ]) {
        if (offset + delta < 0 || offset + delta >= total) continue;
        const button = document.createElement('button');
        button.textContent = label;
        button.onclick = () => {
          offset += delta;
          void draw();
          form.scrollIntoView();
        };
        pages.append(button);
      }
    } catch {
      if (current !== number) return;
      results.replaceChildren();
      status.textContent = 'Pool unavailable. Please try again later.';
    }
  }
  form.onsubmit = (event) => {
    event.preventDefault();
    query = form.elements.q.value.trim();
    offset = 0;
    void draw();
  };
  form.elements.q.addEventListener('search', () => {
    if (!form.elements.q.value && query) form.requestSubmit();
  });
  root.querySelector('[data-refresh]').onclick = draw;
  return draw();
}
