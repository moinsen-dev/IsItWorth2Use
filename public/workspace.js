import { projectMatches } from './project-matches.js';
import { maintenance } from './engineering.js';
import { api, esc, when } from './common.js';
import { archiveDashboard } from './revisit.js';
import { decisionPanel, bindRestore, toolCard } from './lifecycle.js';
import { locale, t, tr, localStatus } from './language.js';
const main = document.querySelector('#main');
const repoName = (url) => url.replace('https://github.com/', '');
const count = (n, one, many) => n + ' ' + (n === 1 ? one : many);
const reportText = (r) =>
  [
    r.parentId ? t('Folgeprobe', 'Follow-up') : null,
    r.example ? tr('Beispielprofil') : null,
    r.test
      ? 'Test ' + localStatus(r.test)
      : {
          checkout: tr('Checkout läuft'),
          test: tr('Test läuft'),
          auswertung: tr('Auswertung läuft'),
          fehlgeschlagen: tr('Probe fehlgeschlagen'),
          abgebrochen: tr('Abgebrochen'),
        }[r.status] || tr('Ohne Testergebnis'),
    r.scenario ? tr('Funktionsprobe ') + localStatus(r.scenario) : null,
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
  return `<form id="bookmark"><label>${tr('GitHub-Repository')}<input name="url" type="url" required maxlength="250" list="known-repos" placeholder="https://github.com/organisation/projekt"></label>
  <datalist id="known-repos">${repos.map((r) => `<option value="${esc(r.url)}"></option>`).join('')}</datalist>
  ${options.length ? `<label>${tr('Zuordnung')}<select name="questionId"><option value="">${tr('Zum Projekt insgesamt')}</option>${options.map((q) => `<option value="${q.id}">${esc(q.text)}</option>`).join('')}</select></label>` : ''}
  <button>${project ? tr('Mit Projekt verknüpfen') : tr('Repository merken')}</button>${formError}</form>`;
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
  return `<form id="new-project"><label>${tr('Projektname')}<input name="name" required maxlength="100" placeholder="${tr('Wie heißt dein Projekt?')}"></label>
    <label>${tr('Erste offene Frage')} <span class="optional">(optional)</span><textarea name="question" maxlength="600" placeholder="${tr('Was möchtest du für dieses Projekt herausfinden?')}"></textarea></label>
    <button>${tr('Projekt anlegen')}</button>${formError}</form>`;
}

function kajutoStatus(p) {
  if (!p.kajutoStatus) return '';
  if (!p.kajutoPresent) return tr('Zuletzt außerhalb des Kajuto-Portfolios');
  const labels = {
    Continue: tr('Weiterführen'),
    Undecided: tr('Unentschieden'),
    Stopped: tr('Beendet'),
    Frozen: tr('Eingefroren'),
    Parked: tr('Geparkt'),
  };
  const date = /^Parked until (.+)$/.exec(p.kajutoStatus);
  if (date && Number.isFinite(Date.parse(date[1])))
    return tr('Geparkt bis ') + new Date(date[1]).toLocaleDateString(locale);
  return labels[p.kajutoStatus] || p.kajutoStatus;
}
export function projectsView(space, current, render, say, hasProfile) {
  const { projects } = space;
  const repositories = space.repositories.filter((r) => !r.archived);
  const questions = projects.flatMap((p) =>
    p.questions.filter((q) => q.answer === null).map((q) => ({ ...q, project: p })),
  );
  main.innerHTML = `<h1>${tr('Meine Projekte')}</h1><p class="lede">${tr('Welche Frage möchtest du mit einem Werkzeug lösen?')}</p>
  <div class="grid"><div><section class="card"><h2>${projects.length ? tr('Offene Fragen') : tr('Dein erstes Projekt')}</h2>
  ${!projects.length ? projectForm() : questions.length ? `<ul class="rows">${questions.map((q) => `<li><a href="#projekt/${q.project.id}/${q.id}"><small>${esc(q.project.name)}</small><strong>${esc(q.text)}</strong></a></li>`).join('')}</ul>` : `<p>${tr('Aktuell ist keine Frage offen. Wähle ein Projekt, um eine Frage festzuhalten.')}</p>`}</section>
  <section id="revisits" class="card section"></section></div>
  <aside class="card aside"><h2>${tr('Projekte aus Kajuto')}</h2><p>${projects.some((p) => p.kajutoStatus) ? count(projects.filter((p) => p.kajutoPresent).length, tr('Projekt im letzten Abgleich'), tr('Projekte im letzten Abgleich')) : tr('Übernimm Projektnamen, Kurzbeschreibungen und Status aus deinem lokalen Portfolio.')}</p>
  <form id="import-kajuto"><button class="subtle">${projects.some((p) => p.kajutoStatus) ? tr('Mit Kajuto abgleichen') : tr('Aus Kajuto übernehmen')}</button>${formError}</form>
  <div class="divider"></div><h2>${tr('Meine Repositories')}</h2><p>${repositories.length ? count(repositories.length, tr('gespeichertes Repository'), tr('gespeicherte Repositories')) : tr('Hier kannst du GitHub-Funde für später merken.')}</p>
  ${repositories
    .slice(0, 3)
    .map((r) => `<p>${repoLink(r)}</p>`)
    .join('')}<p><a class="textlink" href="#repos">${tr('Zur Sammlung →')}</a></p></aside></div>
  ${repositories.length ? `<section class="section"><h2>${t('Meine Werkzeuge', 'My tools')}</h2><div class="tool-grid">${repositories.slice(0, 6).map(toolCard).join('')}</div></section>` : ''}
  ${
    projects.length
      ? `<section class="card section"><h2>${tr('Projekte')}</h2><label>${tr('Projekte durchsuchen')}<input type="search" id="project-search" placeholder="${tr('Name oder Kurzbeschreibung')}"></label>
  <p id="project-count" class="metadata" aria-live="polite"></p><ul class="rows" id="project-results"></ul><button class="subtle" id="more-projects" hidden>${tr('Weitere Projekte anzeigen')}</button><details class="section"><summary>${tr('Weiteres Projekt anlegen')}</summary>${projectForm()}</details></section>`
      : ''
  }`;
  archiveDashboard(space.repositories, hasProfile, current);
  onForm('import-kajuto', async (_, form) => {
    const button = form.querySelector('button'),
      title = button.textContent;
    button.textContent = tr('Kajuto wird gelesen …');
    try {
      const result = await api('/api/kajuto/import', 'POST', {});
      if (current()) {
        await render();
        say(
          `${tr('Kajuto abgeglichen.')} ${result.total} ${tr('Projekte,')} ${result.added} ${tr('neu,')} ${result.updated} ${tr('aktualisiert,')} ${result.missing} ${tr('aus dem Portfolio ausgeschieden.')}`,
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
        ? Math.min(limit, matches.length) +
          tr(' von ') +
          count(matches.length, tr('Projekt'), tr('Projekten'))
        : tr('Kein passendes Projekt gefunden.');
      document.getElementById('project-results').innerHTML = matches
        .slice(0, limit)
        .map((p) => {
          const info = [
            p.kajutoStatus ? 'Kajuto · ' + kajutoStatus(p) : '',
            count(
              p.questions.filter((q) => q.answer === null).length,
              tr('offene Frage'),
              tr('offene Fragen'),
            ),
            count(
              repositories.filter((r) => r.links.some((l) => l.projectId === p.id)).length,
              'Repository',
              'Repositories',
            ),
            p.suggestions.length
              ? count(p.suggestions.length, tr('Werkzeugvorschlag'), tr('Werkzeugvorschläge'))
              : '',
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
  if (!p) throw new Error(tr('Das Projekt ist nicht mehr in deinem Profil.'));
  const assigned = space.repositories.filter((r) => !r.archived && r.links.some((l) => l.projectId === id));
  const open = p.questions.filter((q) => q.answer === null),
    closed = p.questions.filter((q) => q.answer !== null);
  function question(q) {
    const linked = assigned.filter((r) => r.links.some((a) => a.questionId === q.id));
    return `<article class="question" id="q-${q.id}"><h3>${esc(q.text)}</h3>
      ${linked.length ? `<p class="question-links">${linked.map(repoLink).join(' · ')}</p>` : ''}
      ${
        q.answer !== null
          ? `<p>${esc(q.answer)}</p><form id="answer-${q.id}"><button class="subtle">${tr('Wieder öffnen')}</button>${formError}</form>`
          : `<details ${q.id === selected ? 'open' : ''}><summary>${tr('Antwort festhalten')}</summary><form id="answer-${q.id}"><label>${tr('Antwort')}<textarea name="answer" required maxlength="2000"></textarea></label><button>${tr('Frage abschließen')}</button>${formError}</form></details>`
      }</article>`;
  }
  const suggestions = p.suggestions.filter(
    (s) =>
      space.repositories.some((r) => r.id === s.repoId && !r.archived) &&
      !assigned.some((r) => r.id === s.repoId),
  );
  main.innerHTML = `<a class="back" href="#projekte">${tr('← Meine Projekte')}</a><h1 class="detail-title">${esc(p.name)}</h1>${p.kajutoStatus ? `<p class="metadata">Kajuto · ${esc(kajutoStatus(p))}</p>` : ''}${p.description ? `<p class="lede">${esc(p.description)}</p>` : ''}
    <div class="grid"><section class="card"><h2>${tr('Offene Fragen')}</h2>${open.map(question).join('') || `<p>${tr('Für dieses Projekt ist noch keine Frage offen.')}</p>`}
    <form class="section" id="new-question"><label>${tr('Neue Frage')}<input name="text" required maxlength="600"></label><button>${tr('Frage hinzufügen')}</button>${formError}</form>
    ${closed.length ? `<details class="section"><summary>${tr('Beantwortete Fragen (')}${closed.length})</summary>${closed.map(question).join('')}</details>` : ''}</section>
    <aside class="card aside"><h2>${tr('Werkzeuge fürs Projekt')}</h2>${assigned.length ? `<ul>${assigned.map((r) => `<li>${repoLink(r)}<small>${r.history[0] ? esc(reportText(r.history[0])) : tr('Bisher ohne Probe')}</small></li>`).join('')}</ul>` : `<p>${tr('Merke einen Fund für dieses Projekt oder für eine konkrete Frage.')}</p>`}
    <div class="divider"></div>${bookmarkForm(p, space.repositories)}</aside></div>
    ${
      suggestions.length
        ? `<section class="card section"><h2>${tr('Einsatzvorschläge')}</h2>${suggestions
            .map((s) => {
              const r = space.repositories.find((r) => r.id === s.repoId);
              return `<article class="question"><h3>${repoLink(r)}</h3><p>${esc(s.reason)}</p>${s.nextTest ? `<p><b>${tr('Nächste Probe')}</b><br>${esc(s.nextTest)}</p>` : ''}<a href="#probe/${s.runId}">${tr('Prüfbeleg lesen')}</a></article>`;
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
  const s = repo.snapshot,
    c = s?.comparison;
  if (!s)
    return repo.error
      ? tr('Abruf fehlgeschlagen')
      : repo.baseline
        ? tr('Änderungen werden abgerufen …')
        : tr('Noch kein geprüfter Vergleichsstand');
  if (!repo.baseline)
    return s.latestRelease
      ? tr('Letzte Veröffentlichung · ') + s.latestRelease.tag
      : tr('Noch kein geprüfter Vergleichsstand');
  if (!c || c.status === 'unavailable') return tr('Commit-Vergleich nicht verfügbar');
  if (c.status === 'diverged' || c.status === 'behind') return tr('Abweichender Zweigverlauf');
  const releases =
    s.releasesPartial && !s.releaseCount
      ? tr('keine Veröffentlichung im abgerufenen Ausschnitt')
      : (s.releasesPartial ? tr('mindestens ') : '') +
        count(s.releaseCount, tr('Veröffentlichung'), tr('Veröffentlichungen'));
  if (c.ahead === 0 && s.releaseCount === 0 && !s.releasesPartial)
    return tr('Keine Änderungen seit der Probe');
  return count(c.ahead, tr('neuer Commit'), tr('neue Commits')) + ' · ' + releases;
}
function libraryRow(repo) {
  return `<div class="repo-row" data-pick="${repo.id}">${toolCard(repo)}<div data-repo="${repo.id}" class="delta">${esc(changeSummary(repo))}</div></div>`;
}
export function repositoriesView(space, current) {
  const list = space.repositories.filter((r) => !r.archived);
  main.innerHTML = `<h1>${tr('Gespeicherte Repos')}</h1><p class="lede">${tr('Deine GitHub-Funde mit Testergebnissen und Änderungen seit der letzten Probe.')}</p>
    <div class="grid"><section class="card"><h2>${tr('Sammlung')}</h2>${list.length ? `<label>${t('Werkzeuge filtern', 'Filter tools')}<input type="search" id="filter-tools" placeholder="${t('Name, Kategorie oder Tag', 'Name, category or tag')}"></label><p hidden id="no-tools">${t('Keine passenden Werkzeuge.', 'No matching tools.')}</p>` : ''}${list.map(libraryRow).join('') || `<p>${tr('Deine Sammlung ist noch leer.')}</p>`}</section>
    <aside class="card aside"><h2>${tr('Fund merken')}</h2>${bookmarkForm(null, list)}
    <div class="divider"></div><a href="#beispiel">${tr('Beispielbericht MimVox ansehen →')}</a></aside></div>`;
  bindBookmark(undefined, (r) => {
    location.hash = 'repo/' + r.id;
  });
  const filter = document.getElementById('filter-tools');
  if (filter)
    filter.oninput = () => {
      const term = filter.value.trim().toLocaleLowerCase(locale);
      let shown = false;
      for (const r of list) {
        const matches = [
          r.url,
          r.insight?.category,
          r.insight?.summary,
          r.snapshot?.description,
          r.snapshot?.language,
          ...(r.insight?.tags || []),
          ...(r.snapshot?.topics || []),
        ]
          .filter(Boolean)
          .join(' ')
          .toLocaleLowerCase(locale)
          .includes(term);
        main.querySelector('[data-pick="' + r.id + '"]').hidden = !matches;
        shown ||= matches;
      }
      document.getElementById('no-tools').hidden = shown;
    };
  // Read only visible rows, with at most two GitHub requests in flight. Preserve the active form.
  const queue = [];
  let workers = 0;
  async function drain() {
    workers++;
    try {
      while (current() && queue.length) {
        const element = queue.shift(),
          id = element.dataset.repo;
        try {
          const latest = await api('/api/repositories/' + id + '/updates', 'POST', {});
          if (current())
            element.textContent =
              changeSummary(latest) +
              (latest.error && latest.snapshot ? tr(' · Letzter Abruf fehlgeschlagen') : '');
        } catch (e) {
          if (current()) element.textContent = e.message;
        }
      }
    } finally {
      workers--;
    }
  }
  const observer = new IntersectionObserver(
    (items) => {
      for (const entry of items.filter((item) => item.isIntersecting)) {
        observer.unobserve(entry.target);
        queue.push(entry.target);
      }
      if (current()) while (workers < 2 && queue.length) void drain();
    },
    { rootMargin: '100px' },
  );
  for (const element of main.querySelectorAll('[data-repo]')) observer.observe(element);
  addEventListener('hashchange', () => observer.disconnect(), { once: true });
}

function archiveComparison(repo) {
  const decision = repo.archived;
  if (!decision) return '';
  const then = repo.history.find((run) => run.id === decision.runId);
  const newer = repo.history.find((run) => run.created > decision.created && (run.test || run.scenario));
  if (newer)
    return `<p><a href="#probe/${newer.id}">${t('Probe nach dem Verwerfen', 'Trial after you discarded this tool')} · ${esc(reportText(newer))}</a></p>`;
  const head = repo.snapshot?.head;
  if (!then?.sha || !head || repo.error) return '';
  if (head === then.sha)
    return `<p>${t('Der Hauptzweig steht noch auf dem damals geprüften Commit.', 'The default branch is still at the revision you tested then.')}</p>`;
  return `<p>${t('Der Hauptzweig hat sich seit dem Verwerfen verändert. Eine erneute Probe kann klären, ob dein Grund noch zutrifft.', 'The default branch has changed since you discarded this tool. Run another trial to see whether your reason still applies.')} <a href="${esc(repo.url)}/compare/${esc(then.sha)}...${esc(head)}" target="_blank" rel="noreferrer">${t('Änderungen seit dem archivierten Bericht ↗', 'Changes since the archived report ↗')}</a></p>`;
}
function changes(repo) {
  const s = repo.snapshot,
    b = repo.baseline,
    c = s?.comparison;
  const error = repo.error
    ? `<p class="error">${esc(tr(repo.error.message))}${s ? tr(' Der letzte erfolgreiche Stand bleibt sichtbar.') : ''}</p>`
    : '';
  const releases = s && b ? s.releases : s?.latestRelease ? [s.latestRelease] : [];
  return `<h2>${tr('Seit der letzten Probe')}</h2>${b ? `<p class="metadata">${tr('Vergleichsbasis ·')} <a href="#probe/${b.id}">${esc(b.sha.slice(0, 10))}</a> · ${esc(when(b.finished || b.created))}${b.example ? tr(' · Beispielprofil') : ''}</p>` : `<p>${tr('Für einen Vergleich fehlt eine ausgeführte Probe.')}</p>`}
    ${archiveComparison(repo)}${error}${
      s
        ? `<p class="hint"><strong>${esc(changeSummary(repo))}</strong></p><small>${tr('Abruf am')} ${esc(when(s.checkedAt))} ${tr('· Zweig')} ${esc(s.branch)}</small>
    ${c?.status === 'unavailable' ? `<p>${tr('GitHub kann den geprüften Commit nicht mit dem Hauptzweig vergleichen. Veröffentlichungen werden nach Datum angezeigt.')}</p>` : ''}
    ${
      c && c.status !== 'unavailable'
        ? `<p class="hint"><a href="${esc(c.url)}" target="_blank" rel="noreferrer">${tr('Commit-Vergleich auf GitHub ↗')}</a></p>
    ${['behind', 'diverged'].includes(c.status) ? `<p>${tr('Der Hauptzweig liegt')} ${c.behind} ${tr('Commits hinter dem Prüfstand und enthält')} ${c.ahead} ${tr('zusätzliche Commits.')}</p>` : ''}
    ${c.commits.length ? `<h3 class="section">${tr('Commits im Hauptzweig')}</h3><ul>${c.commits.map((x) => `<li><a href="${esc(x.url)}" rel="noreferrer" target="_blank">${esc(x.title)}</a></li>`).join('')}</ul>${c.ahead > c.commits.length ? `<small>${tr('Auszug. Der vollständige Verlauf steht im GitHub-Vergleich.')}</small>` : ''}` : ''}`
        : ''
    }
    ${releases.length ? `<h3 class="section">${b ? tr('Seit der Probe veröffentlicht') : tr('Letzte Veröffentlichung')}</h3>${releases.map((r) => `<article class="release"><a href="${esc(r.url)}" target="_blank" rel="noreferrer"><strong>${esc(r.title)}</strong></a><small>${esc(r.tag)} · ${esc(when(r.published))}${r.preview ? tr(' · Vorabversion') : ''}</small>${r.notes ? `<p class="release-notes">${esc(r.notes)}</p>` : ''}</article>`).join('')}` : ''}
    ${s.releasesPartial || s.releaseCount > releases.length ? `<small>${tr('Die Release-Liste ist ein Auszug.')} <a href="${esc(repo.url)}/releases">${tr('Alle Veröffentlichungen auf GitHub')}</a></small>` : ''}`
        : !repo.error
          ? `<small>${tr('GitHub-Stand wird abgerufen …')}</small>`
          : ''
    }`;
}
function trialProjectPicker(space, repo, profile) {
  if (!profile || profile.includeKajuto) return '';
  const available = space.projects.filter(
    (p) => p.kajutoStatus && !repo.links.some((l) => l.projectId === p.id),
  );
  if (!available.length) return '';
  return `<details class="trial-projects"><summary>${t('Projekte für diese Probe wählen', 'Choose projects for this trial')}</summary>
  <p>${t('Wähle bis zu acht zusätzliche Kajuto-Projekte. Die KI erhält ihre Beschreibungen und offenen Fragen für die nächste Probe.', 'Choose up to eight additional Kajuto projects. The AI receives their descriptions and open questions for the next trial.')}</p>
  <label>${t('Projekte suchen', 'Search projects')}<input type="search" id="trial-project-search" autocomplete="off"></label>
  <div class="project-choices">${available.map((p) => `<label class="trial-project"><input type="checkbox" name="projectId" value="${p.id}"><span>${esc(p.name)}</span></label>`).join('')}</div><p id="selected-projects" aria-live="polite"></p></details>`;
}
export function repositoryView(space, repo, profile, current, render) {
  const insight = repo.insight;
  const activeRun = repo.history.find((r) => ['checkout', 'test', 'auswertung'].includes(r.status));
  main.innerHTML = `<a class="back" href="#${repo.archived ? 'archiv' : 'repos'}">${repo.archived ? t('← Archiv', '← Archive') : tr('← Gespeicherte Repos')}</a><div class="report-head"><p class="metadata">${esc(repoName(repo.url).split('/')[0])}</p><h1>${esc(repoName(repo.url).split('/')[1])}</h1>
  <p id="repo-description">${esc(repo.snapshot?.description)}</p><a href="${esc(repo.url)}" rel="noreferrer" target="_blank">${tr('Repository auf GitHub ↗')}</a></div>
  ${decisionPanel(repo)}
  ${maintenance(repo.insight?.maturity, repo.url)}
  ${
    repo.suggestions.length
      ? `<section class="card fit-section"><h2>${tr('Für deine Projekte')}</h2>
  <p>${tr('Diese Vorschläge verbinden die Prüfbelege mit einem konkreten Einsatz in deinem Portfolio.')}</p>
  <div class="fits">${repo.suggestions
    .map((s, i) => {
      const p = space.projects.find((item) => item.id === s.projectId);
      return `<article><h3><a href="#projekt/${s.projectId}">${esc(s.name)}</a></h3>${p?.kajutoStatus ? `<small>Kajuto · ${esc(kajutoStatus(p))}</small>` : ''}
      <p>${esc(s.reason)}</p>${s.nextTest ? `<p><strong>${tr('Nächste Probe')}</strong><br>${esc(s.nextTest)}</p>` : ''}
      <small>${s.projectSource ? esc(s.projectSource) + ' · ' : ''}<a href="#probe/${s.runId}">${tr('Prüfbeleg')}</a></small>
      ${repo.links.some((l) => l.projectId === s.projectId) ? `<small>${tr('Bereits zugeordnet')}</small>` : `<form id="accept-fit-${i}"><button class="subtle">${tr('Diesem Projekt zuordnen')}</button>${formError}</form>`}</article>`;
    })
    .join('')}</div></section>`
      : ''
  }
  <div class="grid"><section class="card"><div id="changes">${changes(repo)}</div><button id="refresh" class="subtle section">${tr('GitHub-Stand aktualisieren')}</button></section>
  <aside class="card aside"><h2>${tr('Bisherige Proben')}</h2>${repo.history.length ? `<ul class="rows">${repo.history.map((r) => `<li><a href="#probe/${r.id}"><strong>${esc(reportText(r))}</strong><small>${esc(when(r.created))}${r.sha ? ' · ' + esc(r.sha.slice(0, 10)) : ''}</small></a></li>`).join('')}</ul>` : `<p>${tr('Dieses Repository wurde noch nicht ausprobiert.')}</p>`}
  ${insight ? `<details class="hint"><summary>${tr('Letzte KI-Einschätzung')}${insight.example ? tr(' (Beispielprofil)') : ''}</summary><p class="hint">${esc(insight.summary)}</p><p><strong>${tr('Nächste sinnvolle Probe')}</strong><br>${esc(insight.next)}</p></details>` : ''}
  ${activeRun ? `<a href="#probe/${activeRun.id}">${tr('Laufende Probe öffnen')}</a>` : profile ? `<form class="hint" id="start">${trialProjectPicker(space, repo, profile)}<button>${repo.history.length ? tr('Erneut prüfen') : tr('Probe starten')}</button>${formError}</form>` : `<p><a href="#profil/${repo.id}">${tr('Für eine eigene Probe das Prüfprofil einrichten →')}</a></p>`}
  <div class="divider"></div><h3>${tr('Projektbezug')}</h3>${repo.links.length ? `<ul>${repo.links.map((l, i) => `<li><a href="#projekt/${l.projectId}/${l.questionId}">${esc(l.name)}${l.question ? ' · ' + esc(l.question) : ''}</a><form id="unlink-${i}"><button class="subtle">${tr('Zuordnung lösen')}</button>${formError}</form></li>`).join('')}</ul>` : ''}
  ${
    space.projects.length
      ? `<form id="attach"><label>${tr('Projekt oder offene Frage')}<select name="link" required><option value="">${tr('Bitte auswählen')}</option>${space.projects
          .map(
            (p) =>
              `<optgroup label="${esc(p.name)}"><option value="${p.id}">${esc(p.name)} ${tr('insgesamt')}</option>${p.questions
                .filter((q) => q.answer === null)
                .map((q) => `<option value="${p.id}/${q.id}">${esc(q.text)}</option>`)
                .join('')}</optgroup>`,
          )
          .join('')}</select></label><button>${tr('Zuordnen')}</button>${formError}</form>`
      : `<p><a href="#projekte">${tr('Erstes Projekt anlegen →')}</a></p>`
  }</aside></div>`;
  bindRestore(repo, render);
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
      note.textContent = t('Themenbezug', 'Related topics') + ' · ' + match.matched.slice(0, 3).join(', ');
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
        t('Zusätzlich ausgewählt', 'Additional selection') +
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
    const j = await api('/api/runs', 'POST', { url: repo.url, locale, projectIds });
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
      document.getElementById('changes').innerHTML = changes(latest);
      document.getElementById('repo-description').textContent = latest.snapshot?.description || '';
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
