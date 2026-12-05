const main = document.querySelector('#main');
export const esc = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
export const when = (iso) =>
  new Date(iso).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' });
const repoName = (url) => url.replace('https://github.com/', '');
export async function api(path, method = 'GET', data) {
  const r = await fetch(path, {
    method,
    headers: data ? { 'Content-Type': 'application/json' } : {},
    body: data ? JSON.stringify(data) : undefined,
  });
  const result = await r.json();
  if (!r.ok) throw new Error(result.error || 'Anfrage fehlgeschlagen.');
  return result;
}
const count = (n, one, many) => n + ' ' + (n === 1 ? one : many);
const reportText = (r) =>
  [
    r.example ? 'Beispielprofil' : null,
    r.test
      ? 'Test ' + r.test
      : {
          checkout: 'Checkout läuft',
          test: 'Test läuft',
          auswertung: 'Auswertung läuft',
          fehlgeschlagen: 'Probe fehlgeschlagen',
          abgebrochen: 'Abgebrochen',
        }[r.status] || 'Ohne Testergebnis',
    r.scenario ? 'Funktionsprobe ' + r.scenario : null,
    r.verdict,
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
  return `<form id="bookmark"><label>GitHub-Repository<input name="url" type="url" required maxlength="250" list="known-repos" placeholder="https://github.com/organisation/projekt"></label>
  <datalist id="known-repos">${repos.map((r) => `<option value="${esc(r.url)}"></option>`).join('')}</datalist>
  ${options.length ? `<label>Zuordnung<select name="questionId"><option value="">Zum Projekt insgesamt</option>${options.map((q) => `<option value="${q.id}">${esc(q.text)}</option>`).join('')}</select></label>` : ''}
  <button>${project ? 'Mit Projekt verknüpfen' : 'Repository merken'}</button>${formError}</form>`;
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
  return `<form id="new-project"><label>Projektname<input name="name" required maxlength="100" placeholder="Wie heißt dein Projekt?"></label>
    <label>Erste offene Frage <span class="optional">(optional)</span><textarea name="question" maxlength="600" placeholder="Was möchtest du für dieses Projekt herausfinden?"></textarea></label>
    <button>Projekt anlegen</button>${formError}</form>`;
}

function kajutoStatus(p) {
  if (!p.kajutoStatus) return '';
  if (!p.kajutoPresent) return 'Zuletzt außerhalb des Kajuto-Portfolios';
  const labels = {
    Continue: 'Weiterführen',
    Undecided: 'Unentschieden',
    Stopped: 'Beendet',
    Frozen: 'Eingefroren',
    Parked: 'Geparkt',
  };
  const date = /^Parked until (.+)$/.exec(p.kajutoStatus);
  if (date && Number.isFinite(Date.parse(date[1])))
    return 'Geparkt bis ' + new Date(date[1]).toLocaleDateString('de-DE');
  return labels[p.kajutoStatus] || p.kajutoStatus;
}
export function projectsView(space, current, render, say) {
  const { projects, repositories } = space;
  const questions = projects.flatMap((p) =>
    p.questions.filter((q) => q.answer === null).map((q) => ({ ...q, project: p })),
  );
  main.innerHTML = `<h1>Meine Projekte</h1><p class="lede">Welche Frage möchtest du mit einem Werkzeug lösen?</p>
  <div class="grid"><section class="card"><h2>${projects.length ? 'Offene Fragen' : 'Dein erstes Projekt'}</h2>
  ${!projects.length ? projectForm() : questions.length ? `<ul class="rows">${questions.map((q) => `<li><a href="#projekt/${q.project.id}/${q.id}"><small>${esc(q.project.name)}</small><strong>${esc(q.text)}</strong></a></li>`).join('')}</ul>` : '<p>Aktuell ist keine Frage offen. Wähle ein Projekt, um eine Frage festzuhalten.</p>'}</section>
  <aside class="card aside"><h2>Projekte aus Kajuto</h2><p>${projects.some((p) => p.kajutoStatus) ? count(projects.filter((p) => p.kajutoPresent).length, 'Projekt im letzten Abgleich', 'Projekte im letzten Abgleich') : 'Übernimm Projektnamen, Kurzbeschreibungen und Status aus deinem lokalen Portfolio.'}</p>
  <form id="import-kajuto"><button class="subtle">${projects.some((p) => p.kajutoStatus) ? 'Mit Kajuto abgleichen' : 'Aus Kajuto übernehmen'}</button>${formError}</form>
  <div class="divider"></div><h2>Meine Repositories</h2><p>${repositories.length ? count(repositories.length, 'gespeichertes Repository', 'gespeicherte Repositories') : 'Hier kannst du GitHub-Funde für später merken.'}</p>
  ${repositories
    .slice(0, 3)
    .map((r) => `<p>${repoLink(r)}</p>`)
    .join('')}<p><a class="textlink" href="#repos">Zur Sammlung →</a></p></aside></div>
  ${
    projects.length
      ? `<section class="card section"><h2>Projekte</h2><label>Projekte durchsuchen<input type="search" id="project-search" placeholder="Name oder Kurzbeschreibung"></label>
  <p id="project-count" class="metadata" aria-live="polite"></p><ul class="rows" id="project-results"></ul><button class="subtle" id="more-projects" hidden>Weitere Projekte anzeigen</button><details class="section"><summary>Weiteres Projekt anlegen</summary>${projectForm()}</details></section>`
      : ''
  }`;
  onForm('import-kajuto', async (_, form) => {
    const button = form.querySelector('button'),
      title = button.textContent;
    button.textContent = 'Kajuto wird gelesen …';
    try {
      const result = await api('/api/kajuto/import', 'POST', {});
      if (current()) {
        await render();
        say(
          `Kajuto abgeglichen. ${result.total} Projekte, ${result.added} neu, ${result.updated} aktualisiert, ${result.missing} aus dem Portfolio ausgeschieden.`,
        );
      }
    } finally {
      button.textContent = title;
    }
  });
  if (projects.length) {
    const search = document.getElementById('project-search'),
      more = document.getElementById('more-projects');
    const sorted = [...projects].sort(
      (a, b) => b.suggestions.length - a.suggestions.length || a.name.localeCompare(b.name, 'de'),
    );
    let limit = 20;
    function projectList() {
      const term = search.value.trim().toLocaleLowerCase('de');
      const matches = sorted.filter((p) =>
        (p.name + ' ' + p.description).toLocaleLowerCase('de').includes(term),
      );
      document.getElementById('project-count').textContent = matches.length
        ? Math.min(limit, matches.length) + ' von ' + count(matches.length, 'Projekt', 'Projekten')
        : 'Kein passendes Projekt gefunden.';
      document.getElementById('project-results').innerHTML = matches
        .slice(0, limit)
        .map((p) => {
          const info = [
            p.kajutoStatus ? 'Kajuto · ' + kajutoStatus(p) : '',
            count(p.questions.filter((q) => q.answer === null).length, 'offene Frage', 'offene Fragen'),
            count(
              repositories.filter((r) => r.links.some((l) => l.projectId === p.id)).length,
              'Repository',
              'Repositories',
            ),
            p.suggestions.length
              ? count(p.suggestions.length, 'Werkzeugvorschlag', 'Werkzeugvorschläge')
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
  if (!p) throw new Error('Das Projekt ist nicht mehr in deinem Profil.');
  const assigned = space.repositories.filter((r) => r.links.some((l) => l.projectId === id));
  const open = p.questions.filter((q) => q.answer === null),
    closed = p.questions.filter((q) => q.answer !== null);
  function question(q) {
    const linked = assigned.filter((r) => r.links.some((a) => a.questionId === q.id));
    return `<article class="question" id="q-${q.id}"><h3>${esc(q.text)}</h3>
      ${linked.length ? `<p class="question-links">${linked.map(repoLink).join(' · ')}</p>` : ''}
      ${
        q.answer !== null
          ? `<p>${esc(q.answer)}</p><form id="answer-${q.id}"><button class="subtle">Wieder öffnen</button>${formError}</form>`
          : `<details ${q.id === selected ? 'open' : ''}><summary>Antwort festhalten</summary><form id="answer-${q.id}"><label>Antwort<textarea name="answer" required maxlength="2000"></textarea></label><button>Frage abschließen</button>${formError}</form></details>`
      }</article>`;
  }
  const suggestions = p.suggestions.filter((s) => !assigned.some((r) => r.id === s.repoId));
  main.innerHTML = `<a class="back" href="#projekte">← Meine Projekte</a><h1 class="detail-title">${esc(p.name)}</h1>${p.kajutoStatus ? `<p class="metadata">Kajuto · ${esc(kajutoStatus(p))}</p>` : ''}${p.description ? `<p class="lede">${esc(p.description)}</p>` : ''}
    <div class="grid"><section class="card"><h2>Offene Fragen</h2>${open.map(question).join('') || '<p>Für dieses Projekt ist noch keine Frage offen.</p>'}
    <form class="section" id="new-question"><label>Neue Frage<input name="text" required maxlength="600"></label><button>Frage hinzufügen</button>${formError}</form>
    ${closed.length ? `<details class="section"><summary>Beantwortete Fragen (${closed.length})</summary>${closed.map(question).join('')}</details>` : ''}</section>
    <aside class="card aside"><h2>Werkzeuge fürs Projekt</h2>${assigned.length ? `<ul>${assigned.map((r) => `<li>${repoLink(r)}<small>${r.history[0] ? esc(reportText(r.history[0])) : 'Bisher ohne Probe'}</small></li>`).join('')}</ul>` : '<p>Merke einen Fund für dieses Projekt oder für eine konkrete Frage.</p>'}
    <div class="divider"></div>${bookmarkForm(p, space.repositories)}</aside></div>
    ${
      suggestions.length
        ? `<section class="card section"><h2>Einsatzvorschläge</h2>${suggestions
            .map((s) => {
              const r = space.repositories.find((r) => r.id === s.repoId);
              return `<article class="question"><h3>${repoLink(r)}</h3><p>${esc(s.reason)}</p>${s.nextTest ? `<p><b>Nächste Probe</b><br>${esc(s.nextTest)}</p>` : ''}<a href="#probe/${s.runId}">Prüfbeleg lesen</a></article>`;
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
      ? 'Abruf fehlgeschlagen'
      : repo.baseline
        ? 'Änderungen werden abgerufen …'
        : 'Noch kein geprüfter Vergleichsstand';
  if (!repo.baseline)
    return s.latestRelease
      ? 'Letzte Veröffentlichung · ' + s.latestRelease.tag
      : 'Noch kein geprüfter Vergleichsstand';
  if (!c || c.status === 'unavailable') return 'Commit-Vergleich nicht verfügbar';
  if (c.status === 'diverged' || c.status === 'behind') return 'Abweichender Zweigverlauf';
  const releases =
    s.releasesPartial && !s.releaseCount
      ? 'keine Veröffentlichung im abgerufenen Ausschnitt'
      : (s.releasesPartial ? 'mindestens ' : '') +
        count(s.releaseCount, 'Veröffentlichung', 'Veröffentlichungen');
  if (c.ahead === 0 && s.releaseCount === 0 && !s.releasesPartial) return 'Keine Änderungen seit der Probe';
  return count(c.ahead, 'neuer Commit', 'neue Commits') + ' · ' + releases;
}
function libraryRow(repo) {
  const run = repo.history[0];
  return `<article class="repo-row"><div><h3>${repoLink(repo)}</h3><p>${run ? esc(reportText(run)) : 'Bisher ohne Probe'}</p><small>${run ? esc(when(run.created)) + ' · ' : ''}${count(repo.history.length, 'Probe', 'Proben')}</small></div>
    <div data-repo="${repo.id}" class="delta">${esc(changeSummary(repo))}${repo.error && repo.snapshot ? ' · Letzter Abruf fehlgeschlagen' : ''}</div></article>`;
}
export function repositoriesView(space, current) {
  const list = space.repositories;
  main.innerHTML = `<h1>Gespeicherte Repos</h1><p class="lede">Deine GitHub-Funde mit Testergebnissen und Änderungen seit der letzten Probe.</p>
    <div class="grid"><section class="card"><h2>Sammlung</h2>${list.map(libraryRow).join('') || '<p>Deine Sammlung ist noch leer.</p>'}</section>
    <aside class="card aside"><h2>Fund merken</h2>${bookmarkForm(null, list)}
    <div class="divider"></div><a href="#beispiel">Beispielbericht MimVox ansehen →</a></aside></div>`;
  bindBookmark(undefined, (r) => {
    location.hash = 'repo/' + r.id;
  });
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
              (latest.error && latest.snapshot ? ' · Letzter Abruf fehlgeschlagen' : '');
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

function changes(repo) {
  const s = repo.snapshot,
    b = repo.baseline,
    c = s?.comparison;
  const error = repo.error
    ? `<p class="error">${esc(repo.error.message)}${s ? ' Der letzte erfolgreiche Stand bleibt sichtbar.' : ''}</p>`
    : '';
  const releases = s && b ? s.releases : s?.latestRelease ? [s.latestRelease] : [];
  return `<h2>Seit der letzten Probe</h2>${b ? `<p class="metadata">Vergleichsbasis · <a href="#probe/${b.id}">${esc(b.sha.slice(0, 10))}</a> · ${esc(when(b.finished || b.created))}${b.example ? ' · Beispielprofil' : ''}</p>` : '<p>Für einen Vergleich fehlt eine ausgeführte Probe.</p>'}
    ${error}${
      s
        ? `<p class="hint"><strong>${esc(changeSummary(repo))}</strong></p><small>Abruf am ${esc(when(s.checkedAt))} · Zweig ${esc(s.branch)}</small>
    ${c?.status === 'unavailable' ? '<p>GitHub kann den geprüften Commit nicht mit dem Hauptzweig vergleichen. Veröffentlichungen werden nach Datum angezeigt.</p>' : ''}
    ${
      c && c.status !== 'unavailable'
        ? `<p class="hint"><a href="${esc(c.url)}" target="_blank" rel="noreferrer">Commit-Vergleich auf GitHub ↗</a></p>
    ${['behind', 'diverged'].includes(c.status) ? `<p>Der Hauptzweig liegt ${c.behind} Commits hinter dem Prüfstand und enthält ${c.ahead} zusätzliche Commits.</p>` : ''}
    ${c.commits.length ? `<h3 class="section">Commits im Hauptzweig</h3><ul>${c.commits.map((x) => `<li><a href="${esc(x.url)}" rel="noreferrer" target="_blank">${esc(x.title)}</a></li>`).join('')}</ul>${c.ahead > c.commits.length ? '<small>Auszug. Der vollständige Verlauf steht im GitHub-Vergleich.</small>' : ''}` : ''}`
        : ''
    }
    ${releases.length ? `<h3 class="section">${b ? 'Seit der Probe veröffentlicht' : 'Letzte Veröffentlichung'}</h3>${releases.map((r) => `<article class="release"><a href="${esc(r.url)}" target="_blank" rel="noreferrer"><strong>${esc(r.title)}</strong></a><small>${esc(r.tag)} · ${esc(when(r.published))}${r.preview ? ' · Vorabversion' : ''}</small>${r.notes ? `<p class="release-notes">${esc(r.notes)}</p>` : ''}</article>`).join('')}` : ''}
    ${s.releasesPartial || s.releaseCount > releases.length ? `<small>Die Release-Liste ist ein Auszug. <a href="${esc(repo.url)}/releases">Alle Veröffentlichungen auf GitHub</a></small>` : ''}`
        : !repo.error
          ? '<small>GitHub-Stand wird abgerufen …</small>'
          : ''
    }`;
}
export function repositoryView(space, repo, profile, current, render) {
  const insight = repo.insight;
  const activeRun = repo.history.find((r) => ['checkout', 'test', 'auswertung'].includes(r.status));
  main.innerHTML = `<a class="back" href="#repos">← Gespeicherte Repos</a><div class="report-head"><p class="metadata">${esc(repoName(repo.url).split('/')[0])}</p><h1>${esc(repoName(repo.url).split('/')[1])}</h1>
  <p id="repo-description">${esc(repo.snapshot?.description)}</p><a href="${esc(repo.url)}" rel="noreferrer" target="_blank">Repository auf GitHub ↗</a></div>
  ${
    repo.suggestions.length
      ? `<section class="card fit-section"><h2>Für deine Projekte</h2>
  <p>Diese Vorschläge verbinden die Prüfbelege mit einem konkreten Einsatz in deinem Portfolio.</p>
  <div class="fits">${repo.suggestions
    .map((s, i) => {
      const p = space.projects.find((item) => item.id === s.projectId);
      return `<article><h3><a href="#projekt/${s.projectId}">${esc(s.name)}</a></h3>${p?.kajutoStatus ? `<small>Kajuto · ${esc(kajutoStatus(p))}</small>` : ''}
      <p>${esc(s.reason)}</p>${s.nextTest ? `<p><strong>Nächste Probe</strong><br>${esc(s.nextTest)}</p>` : ''}
      <small>${s.projectSource ? esc(s.projectSource) + ' · ' : ''}<a href="#probe/${s.runId}">Prüfbeleg</a></small>
      ${repo.links.some((l) => l.projectId === s.projectId) ? '<small>Bereits zugeordnet</small>' : `<form id="accept-fit-${i}"><button class="subtle">Diesem Projekt zuordnen</button>${formError}</form>`}</article>`;
    })
    .join('')}</div></section>`
      : ''
  }
  <div class="grid"><section class="card"><div id="changes">${changes(repo)}</div><button id="refresh" class="subtle section">GitHub-Stand aktualisieren</button></section>
  <aside class="card aside"><h2>Bisherige Proben</h2>${repo.history.length ? `<ul class="rows">${repo.history.map((r) => `<li><a href="#probe/${r.id}"><strong>${esc(reportText(r))}</strong><small>${esc(when(r.created))}${r.sha ? ' · ' + esc(r.sha.slice(0, 10)) : ''}</small></a></li>`).join('')}</ul>` : '<p>Dieses Repository wurde noch nicht ausprobiert.</p>'}
  ${insight ? `<details class="hint"><summary>Letzte KI-Einschätzung${insight.example ? ' (Beispielprofil)' : ''}</summary><p class="hint">${esc(insight.summary)}</p><p><strong>Nächste sinnvolle Probe</strong><br>${esc(insight.next)}</p></details>` : ''}
  ${activeRun ? `<a href="#probe/${activeRun.id}">Laufende Probe öffnen</a>` : profile ? `<form class="hint" id="start"><button>${repo.history.length ? 'Erneut prüfen' : 'Probe starten'}</button>${formError}</form>` : `<p><a href="#profil/${repo.id}">Für eine eigene Probe das Prüfprofil einrichten →</a></p>`}
  <div class="divider"></div><h3>Projektbezug</h3>${repo.links.length ? `<ul>${repo.links.map((l, i) => `<li><a href="#projekt/${l.projectId}/${l.questionId}">${esc(l.name)}${l.question ? ' · ' + esc(l.question) : ''}</a><form id="unlink-${i}"><button class="subtle">Zuordnung lösen</button>${formError}</form></li>`).join('')}</ul>` : ''}
  ${
    space.projects.length
      ? `<form id="attach"><label>Projekt oder offene Frage<select name="link" required><option value="">Bitte auswählen</option>${space.projects
          .map(
            (p) =>
              `<optgroup label="${esc(p.name)}"><option value="${p.id}">${esc(p.name)} insgesamt</option>${p.questions
                .filter((q) => q.answer === null)
                .map((q) => `<option value="${p.id}/${q.id}">${esc(q.text)}</option>`)
                .join('')}</optgroup>`,
          )
          .join('')}</select></label><button>Zuordnen</button>${formError}</form>`
      : '<p><a href="#projekte">Erstes Projekt anlegen →</a></p>'
  }</aside></div>`;
  repo.suggestions.forEach((s, i) =>
    onForm('accept-fit-' + i, async () => {
      await api('/api/repositories', 'POST', { url: repo.url, projectId: s.projectId });
      await render();
    }),
  );
  onForm('start', async () => {
    const j = await api('/api/runs', 'POST', { url: repo.url });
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
  void update(false);
}
