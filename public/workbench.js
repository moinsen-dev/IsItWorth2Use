import { api, esc, when } from './common.js';
import { locale, localStatus, tr } from './language.js';
import { scoreInfo } from './lifecycle.js';
import { leagueVerdict, practiceVerdict } from './followup.js';
import { projectHints, repositoryBrief } from './repository-brief.js';
import { currentAssessment, decisionLabel, paused } from './need-options.js';
import { bindNeeds, needActions, needNote, signalText } from './needs.js';
import { leagueContext, reviewBadge, reviewHistory } from './reevaluation.js';

const key = (text) => text.trim().toLocaleLowerCase(locale);
const filters = { term: '', tag: '' };

function tagsFor(repo) {
  const tags = new Map();
  for (const tag of [...(repo.insight?.tags || []), ...(repo.snapshot?.topics || [])]) {
    const label = tr(tag.trim());
    const value = key(label);
    if (value && !tags.has(value)) tags.set(value, label);
  }
  return tags;
}
function tagButtons(tags) {
  const buttons = [...tags].map(
    ([value, name]) =>
      `<button type="button" class="bench-tag" data-tag="${esc(value)}" aria-pressed="false" aria-label="${esc('Filter by tag' + ' · ' + name)}">${esc(name)}</button>`,
  );
  if (buttons.length <= 3) return buttons.join('');
  return (
    buttons.slice(0, 3).join('') +
    `<details class="other-tags"><summary aria-label="More tags · ${buttons.length - 3}">+${buttons.length - 3} Tags</summary><div>${buttons.slice(3).join('')}</div></details>`
  );
}
export function finding(run) {
  if (!run) return 'No trial yet';
  if (run.officialOutcome) return leagueVerdict(run.officialOutcome);
  if (run.seasonOutcome) return practiceVerdict(run.seasonOutcome);
  if (run.followupFinding) return run.followupFinding;
  if (run.verdict) return localStatus(run.verdict);
  if (run.test) return 'Software test' + ' · ' + localStatus(run.test);
  return 'Trial' + ' · ' + localStatus(run.status);
}
function reportLink(run, text) {
  return `<a href="#probe/${esc(run.id)}">${text}</a>`;
}
function row(repo, tags, changeSummary) {
  const { id, insight, history, snapshot } = repo;
  const [owner, name] = repo.url.replace('https://github.com/', '').split('/');
  const latest = history[0];
  const source = history.find((run) => run.id === insight?.runId);
  const score = scoreInfo(insight, source || latest);
  const personal = currentAssessment(repo);
  const reviewed = repo.reviews.some((review) => review.runId === source?.id);
  const verdict = personal && latest?.id === source?.id
    ? reviewed ? localStatus(insight.verdict) : finding(latest)
    : personal && latest?.officialOutcome ? finding(latest) : decisionLabel(repo);
  const context = latest?.officialOutcome
    ? 'Neon Coil · City League'
    : latest?.seasonOutcome
      ? 'Neon Coil'
      : latest?.followupProject;
  const count = history.length + ' ' + (history.length === 1 ? 'report' : 'reports');
  const scoreHeading = source?.example
    ? 'Example assessment'
    : source?.seasonOutcome
      ? 'Neon Coil · Practice'
      : personal
        ? 'Personal score'
        : 'Trial evidence';
  const scoreLabel =
    paused(repo) && insight?.rating ? 'Past score · ' + score.label.replace('Score ', '') : score.label;
  const bibliography = source
    ? reportLink(source, 'Open assessment report') +
      ' <small class="bench-date">' +
      esc(when(source.created)) +
      '</small>'
    : '';
  const since =
    repo.baseline && new Date(repo.baseline.created).toLocaleDateString(locale, { dateStyle: 'medium' });
  const summary = insight?.summary?.replace(/^[^·\n]{1,90} · (?:Fertig|Läuft|Braucht dich|Blockiert) · /, '');
  return `<article class="bench-row" data-pick="${esc(id)}"><div class="bench-face">
    <div class="bench-tool"><small>${esc(owner)}</small><h2><button class="bench-open" type="button" data-open="info" aria-expanded="false" aria-controls="info-${id}" aria-label="${esc(name)}" aria-describedby="brief-label-${id}">${esc(name)} <span class="brief-label" id="brief-label-${id}">Key questions</span> <span class="bench-chevron" aria-hidden="true">⌄</span></button></h2>
    <small data-kind>${esc([tr(insight?.category), snapshot?.language].filter(Boolean).join(' · '))}</small><div class="bench-tags">${tagButtons(tags)}</div></div>
    <div class="bench-result"><small>${latest?.example ? 'Example profile' : personal ? 'Latest finding' : 'Your decision'}${context ? ' · ' + esc(context) : ''}</small>
    <strong>${esc(verdict)}</strong><span class="need-description">${needNote(repo)}</span><span class="bench-delta"><span data-repo="${id}">${esc(changeSummary(repo))}</span>${since ? ` <small>Compared with ${esc(since)}</small>` : ''}</span></div>
    <div class="bench-rating"><small>${scoreHeading}</small><button type="button" data-open="score" aria-expanded="false" aria-controls="score-${id}" aria-label="${esc('Explain score for' + ' ' + name + ' · ' + scoreLabel)}">${esc(scoreLabel)} <span class="bench-chevron" aria-hidden="true">⌄</span></button>${reviewBadge(repo)}${latest ? `<a class="finding-link" href="#probe/${esc(latest.id)}">Latest report ↗</a>` : '<small>No trial yet</small>'}<small>${count}</small></div>
    </div>
    ${needActions(repo, true)}
    <section class="bench-panel" id="info-${id}" hidden><div data-brief></div>
    ${
      summary
        ? `<details class="brief-assessment"><summary>${source?.example ? 'Example profile assessment' : 'Recorded assessment'}${source ? ' · ' + esc(when(source.created)) : ''}</summary><p>${esc(summary)}</p>
    ${source && source.id !== latest?.id ? reportLink(source, 'Open assessment report') : ''}</details>`
        : ''
    }
    <div class="brief-links">${latest ? reportLink(latest, 'Read latest report') : ''}<a href="#repo/${id}">Open tool details →</a></div></section>
    <section class="bench-panel" id="score-${id}" hidden><h3>${scoreHeading} · ${esc(name)}</h3>
    ${!personal && insight?.rating ? `<p class="need-caption">${repo.need.testedRunId === source?.id
      ? 'You confirmed the tested project need. Re-evaluate to compare it with the original score.'
      : 'This score describes the task tested in the original report. It does not establish a current need.'}</p>` : ''}${score.body}
    ${leagueContext(repo.leagueFinding)}
    <p>${bibliography || `<a href="#repo/${id}">Go to tool →</a>`}</p>${reviewHistory(repo)}</section></article>`;
}

export function mountWorkbench(
  root,
  list,
  current,
  changeSummary,
  projects,
  targetId,
  panel,
  render,
  changes,
) {
  if (!list.length) {
    filters.tag = '';
    filters.term = '';
    root.innerHTML = `<p>Your collection is empty.</p>`;
    return;
  }
  const entries = new Map(list.map((repo) => [repo.id, { repo, tags: tagsFor(repo) }]));
  const hint = projectHints(projects);
  function showBrief(item) {
    const brief = item.querySelector('[data-brief]');
    if (brief.parentElement.hidden) return;
    const entry = entries.get(item.dataset.pick);
    const html = repositoryBrief(entry.repo, hint);
    if (entry.brief !== html) {
      brief.innerHTML = html;
      entry.brief = html;
    }
  }
  root.innerHTML = `<div class="bench-toolbar"><label>Search tools<input type="search" id="filter-tools" value="${esc(filters.term)}" placeholder="Name or tag"></label>
    <label>Filter by tag<select id="bench-filter"></select></label>
    <span role="status" id="bench-count"></span></div><div class="bench-rows">${list.map((repo) => row(repo, entries.get(repo.id).tags, changeSummary)).join('')}</div>
    <div class="bench-empty" hidden><p>No matching tools.</p><button class="subtle" type="button" data-reset>Reset filters</button></div>`;
  const search = root.querySelector('#filter-tools'),
    select = root.querySelector('#bench-filter');
  const rows = [...root.querySelectorAll('[data-pick]')];
  for (const row of rows) {
    const entry = entries.get(row.dataset.pick);
    bindNeeds(row.querySelector('[data-needs]'), entry.repo, render, async () => {
      const latest = await api('/api/repositories/' + entry.repo.id + '/updates', 'POST', { force: true });
      if (!current()) return '';
      updateRow(row.querySelector('[data-repo]'), entry, latest);
      return changes(latest);
    });
  }
  function options() {
    const tags = new Map();
    for (const entry of entries.values())
      for (const [value, name] of entry.tags) {
        if (!tags.has(value)) tags.set(value, name);
      }
    if (!tags.has(filters.tag)) filters.tag = '';
    select.innerHTML =
      `<option value="">All tags</option>` +
      [...tags]
        .sort((a, b) => a[1].localeCompare(b[1], locale))
        .map(([value, name]) => `<option value="${esc(value)}">${esc(name)}</option>`)
        .join('');
    select.value = filters.tag;
  }
  function filter() {
    const term = key(filters.term);
    let shown = 0;
    for (const el of rows) {
      const { repo, tags } = entries.get(el.dataset.pick);
      const text = [
        repo.url,
        tr(repo.insight?.category),
        repo.insight?.summary,
        repo.need?.text,
        repo.need?.note,
        repo.need?.keyword,
        decisionLabel(repo),
        repo.snapshot?.description,
        repo.snapshot?.language,
        ...tags.keys(),
      ]
        .filter(Boolean)
        .join(' ');
      el.hidden = (filters.tag !== '' && !tags.has(filters.tag)) || !key(text).includes(term);
      if (!el.hidden) shown++;
      for (const button of el.querySelectorAll('[data-tag]'))
        button.setAttribute('aria-pressed', String(button.dataset.tag === filters.tag));
    }
    root.querySelector('#bench-count').textContent =
      (shown === list.length ? shown : shown + ' of ' + list.length) +
      ' ' +
      (list.length === 1 ? 'repository' : 'repositories');
    root.querySelector('#bench-count').hidden = !filters.term && !filters.tag;
    root.querySelector('.bench-empty').hidden = shown > 0;
  }
  options();
  filter();
  search.oninput = () => {
    filters.term = search.value;
    filter();
  };
  select.onchange = () => {
    filters.tag = select.value;
    filter();
  };
  root.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.hasAttribute('data-tag')) {
      filters.tag = filters.tag === button.dataset.tag ? '' : button.dataset.tag;
      select.value = filters.tag;
      filter();
    } else if (button.hasAttribute('data-reset')) {
      filters.tag = select.value = '';
      filters.term = search.value = '';
      filter();
      search.focus();
    } else if (button.hasAttribute('data-open')) {
      const item = button.closest('[data-pick]');
      const opening = button.getAttribute('aria-expanded') === 'false';
      for (const control of item.querySelectorAll('[data-open]')) {
        const expanded = opening && control === button;
        control.setAttribute('aria-expanded', String(expanded));
        document.getElementById(control.getAttribute('aria-controls')).hidden = !expanded;
      }
      showBrief(item);
    }
  });

  const target = rows.find((row) => row.dataset.pick === targetId);
  if (target) {
    if (target.hidden) {
      filters.tag = filters.term = select.value = search.value = '';
      filter();
    }
    const button = target.querySelector(panel === 'brief' ? '[data-open="info"]' : '[data-open="score"]');
    button.click();
    button.focus({ preventScroll: true });
    target.scrollIntoView({ block: panel === 'brief' ? 'start' : 'center' });
  }

  // Refresh only visible tools. Keep their expanded panels and the active search intact.
  const queue = [];
  let workers = 0;
  function updateRow(el, entry, latest) {
    el.closest('[data-pick]').querySelector('[data-need-signal]').innerHTML = signalText(latest);
    el.textContent =
      changeSummary(latest) + (latest.error && latest.snapshot ? ' · Last refresh failed' : '');
    entry.repo = latest;
    showBrief(el.closest('[data-pick]'));
    const tags = tagsFor(latest);
    const face = el.closest('.bench-face');
    face.querySelector('[data-kind]').textContent = [tr(latest.insight?.category), latest.snapshot?.language]
      .filter(Boolean)
      .join(' · ');
    if (JSON.stringify([...tags]) !== JSON.stringify([...entry.tags])) {
      entry.tags = tags;
      face.querySelector('.bench-tags').innerHTML = tagButtons(tags);
      options();
    }
    filter();
  }
  async function drain() {
    workers++;
    try {
      while (current() && queue.length) {
        const el = queue.shift(),
          entry = entries.get(el.dataset.repo);
        try {
          const latest = await api('/api/repositories/' + entry.repo.id + '/updates', 'POST', {});
          if (!current()) return;
          updateRow(el, entry, latest);
        } catch (error) {
          if (current()) {
            el.textContent = error.message;
            entry.repo.error = true;
            showBrief(el.closest('[data-pick]'));
          }
        }
      }
    } finally {
      workers--;
    }
  }
  const observer = new IntersectionObserver(
    (items) => {
      for (const { target, isIntersecting } of items)
        if (isIntersecting) {
          observer.unobserve(target);
          queue.push(target);
        }
      if (current()) while (workers < 2 && queue.length) void drain();
    },
    { rootMargin: '100px' },
  );
  for (const el of root.querySelectorAll('[data-repo]')) observer.observe(el);
  addEventListener('hashchange', () => observer.disconnect(), { once: true });
}
