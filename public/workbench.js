import { api, esc, when } from './common.js';
import { t, tr, locale, localStatus } from './language.js';
import { scoreInfo } from './lifecycle.js';
import { leagueVerdict, practiceVerdict } from './followup.js';

const key = (text) => text.trim().toLocaleLowerCase(locale);
const filters = { term: '', tag: '' };

function tagsFor(repo) {
  const tags = new Map();
  for (const tag of [...(repo.insight?.tags || []), ...(repo.snapshot?.topics || [])]) {
    const value = key(tag);
    if (value && !tags.has(value)) tags.set(value, tag.trim());
  }
  return tags;
}
function tagButtons(tags) {
  const buttons = [...tags].map(
    ([value, name]) =>
      `<button type="button" class="bench-tag" data-tag="${esc(value)}" aria-pressed="false" aria-label="${esc(t('Nach Tag filtern', 'Filter by tag') + ' · ' + name)}">${esc(name)}</button>`,
  );
  if (buttons.length <= 3) return buttons.join('');
  return (
    buttons.slice(0, 3).join('') +
    `<details class="other-tags"><summary aria-label="${t('Weitere Tags', 'More tags')} · ${buttons.length - 3}">+${buttons.length - 3} Tags</summary><div>${buttons.slice(3).join('')}</div></details>`
  );
}
function finding(run) {
  if (!run) return t('Bisher ohne Probe', 'No trial yet');
  if (run.officialOutcome) return leagueVerdict(run.officialOutcome);
  if (run.seasonOutcome) return practiceVerdict(run.seasonOutcome);
  if (run.followupFinding) return run.followupFinding;
  if (run.verdict) return localStatus(run.verdict);
  if (run.test) return t('Softwaretest', 'Software test') + ' · ' + localStatus(run.test);
  return t('Prüflauf', 'Trial') + ' · ' + localStatus(run.status);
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
  const verdict = finding(latest);
  const context = latest?.officialOutcome || latest?.seasonOutcome ? 'Neon Coil' : latest?.followupProject;
  const count =
    history.length + ' ' + (history.length === 1 ? t('Bericht', 'report') : t('Berichte', 'reports'));
  const scoreHeading = source?.example
    ? t('Beispielbewertung', 'Example assessment')
    : t('Persönlicher Score', 'Personal score');
  const bibliography = source
    ? reportLink(source, t('Bewertungsbericht öffnen', 'Open assessment report')) +
      ' <small class="bench-date">' +
      esc(when(source.created)) +
      '</small>'
    : '';
  const since =
    repo.baseline && new Date(repo.baseline.created).toLocaleDateString(locale, { dateStyle: 'medium' });
  const summary = insight?.summary?.replace(/^[^·\n]{1,90} · (?:Fertig|Läuft|Braucht dich|Blockiert) · /, '');
  return `<article class="bench-row" data-pick="${esc(id)}"><div class="bench-face">
    <div class="bench-tool"><small>${esc(owner)}</small><h2><button class="bench-open" type="button" data-open="info" aria-expanded="false" aria-controls="info-${id}">${esc(name)} <span class="bench-chevron" aria-hidden="true">⌄</span></button></h2>
    <small data-kind>${esc([insight?.category, snapshot?.language].filter(Boolean).join(' · '))}</small><div class="bench-tags">${tagButtons(tags)}</div></div>
    <div class="bench-result"><small>${latest?.example ? tr('Beispielprofil') : t('Letzter Befund', 'Latest finding')}${context ? ' · ' + esc(context) : ''}</small>
    <strong>${esc(verdict)}</strong><span class="bench-delta"><span data-repo="${id}">${esc(changeSummary(repo))}</span>${since ? ` <small>${t('Seit der Probe vom', 'Since the trial on')} ${esc(since)}</small>` : ''}</span></div>
    <div class="bench-rating"><small>${scoreHeading}</small><button type="button" data-open="score" aria-expanded="false" aria-controls="score-${id}" aria-label="${esc(t('Score erklären für', 'Explain score for') + ' ' + name + ' · ' + score.label)}">${esc(score.label)} <span class="bench-chevron" aria-hidden="true">⌄</span></button><small>${count}</small></div>
    </div>
    <section class="bench-panel" id="info-${id}" hidden><h3>${t('Prüfbeleg', 'Evidence')} · ${esc(name)}</h3>
    ${latest?.followupQuestion || snapshot?.description ? `<p>${esc(latest?.followupQuestion || snapshot.description)}</p>` : ''}
    ${latest ? `<p><b>${esc(verdict)}</b> · ${esc(when(latest.created))}</p><p>${reportLink(latest, t('Letzten Prüfbericht lesen', 'Read latest report'))}</p>` : ''}
    ${summary ? `<p><b>${source?.example ? t('Urteil im Beispielprofil', 'Example profile assessment') : t('Allgemeiner Prüfbericht', 'General assessment')}${source ? ' · ' + esc(when(source.created)) : ''}</b><br>${esc(summary)}</p>` : ''}
    ${source && source.id !== latest?.id ? `<p>${reportLink(source, t('Bewertungsbericht öffnen', 'Open assessment report'))}</p>` : ''}
    ${repo.baseline ? `<p class="metadata">${t('GitHub-Vergleich seit der Probe vom', 'GitHub changes since the trial on')} ${esc(when(repo.baseline.created))}</p>` : ''}
    <p><a href="#repo/${id}">${t('Werkzeugdetails öffnen', 'Open tool details')} →</a></p></section>
    <section class="bench-panel" id="score-${id}" hidden><h3>${scoreHeading} · ${esc(name)}</h3>${score.body}
    <p>${bibliography || `<a href="#repo/${id}">${t('Zum Werkzeug', 'Go to tool')} →</a>`}</p></section></article>`;
}

export function mountWorkbench(root, list, current, changeSummary) {
  if (!list.length) {
    filters.tag = '';
    filters.term = '';
    root.innerHTML = `<p>${tr('Deine Sammlung ist noch leer.')}</p>`;
    return;
  }
  const entries = new Map(list.map((repo) => [repo.id, { repo, tags: tagsFor(repo) }]));
  root.innerHTML = `<div class="bench-toolbar"><label>${t('Werkzeuge suchen', 'Search tools')}<input type="search" id="filter-tools" value="${esc(filters.term)}" placeholder="${t('Name, Kategorie oder Tag', 'Name, category or tag')}"></label>
    <label>${t('Nach Tag filtern', 'Filter by tag')}<select id="bench-filter"></select></label>
    <span role="status" id="bench-count"></span></div><div class="bench-rows">${list.map((repo) => row(repo, entries.get(repo.id).tags, changeSummary)).join('')}</div>
    <div class="bench-empty" hidden><p>${t('Keine passenden Werkzeuge.', 'No matching tools.')}</p><button class="subtle" type="button" data-reset>${t('Filter zurücksetzen', 'Reset filters')}</button></div>`;
  const search = root.querySelector('#filter-tools'),
    select = root.querySelector('#bench-filter');
  const rows = [...root.querySelectorAll('[data-pick]')];
  function options() {
    const tags = new Map();
    for (const entry of entries.values())
      for (const [value, name] of entry.tags) {
        if (!tags.has(value)) tags.set(value, name);
      }
    if (!tags.has(filters.tag)) filters.tag = '';
    select.innerHTML =
      `<option value="">${t('Alle Tags', 'All tags')}</option>` +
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
        repo.insight?.category,
        repo.insight?.summary,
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
      (shown === list.length ? shown : shown + t(' von ', ' of ') + list.length) +
      ' ' +
      (list.length === 1 ? t('Werkzeug', 'tool') : t('Werkzeuge', 'tools'));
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
    }
  });

  // Refresh only visible tools. Keep their expanded panels and the active search intact.
  const queue = [];
  let workers = 0;
  async function drain() {
    workers++;
    try {
      while (current() && queue.length) {
        const el = queue.shift(),
          entry = entries.get(el.dataset.repo);
        try {
          const latest = await api('/api/repositories/' + entry.repo.id + '/updates', 'POST', {});
          if (!current()) return;
          el.textContent =
            changeSummary(latest) +
            (latest.error && latest.snapshot ? tr(' · Letzter Abruf fehlgeschlagen') : '');
          entry.repo = latest;
          const tags = tagsFor(latest);
          const face = el.closest('.bench-face');
          face.querySelector('[data-kind]').textContent = [
            latest.insight?.category,
            latest.snapshot?.language,
          ]
            .filter(Boolean)
            .join(' · ');
          if (JSON.stringify([...tags]) !== JSON.stringify([...entry.tags])) {
            entry.tags = tags;
            face.querySelector('.bench-tags').innerHTML = tagButtons(tags);
            options();
          }
          filter();
        } catch (error) {
          if (current()) el.textContent = error.message;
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
