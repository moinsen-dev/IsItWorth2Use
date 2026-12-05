import { nextStep, bindFollowup, followupHeading, seasonReport } from './followup.js';
import { maintenance, engineeringReport, reviewHighlights, technicalText } from './engineering.js';
import { revisitReport, bindReportDecision } from './revisit.js';
import { api, esc, when } from './common.js';
import { archiveView, storageView, cleanupView, ratingDetails } from './lifecycle.js';
import { locale, t, tr, localStatus } from './language.js';
import { projectsView, projectView, repositoriesView, repositoryView } from './workspace.js';
const main = document.querySelector('#main');
const notice = document.querySelector('#notice');
const nameOf = (url) => url.replace('https://github.com/', '');
const words = {
  checkout: 'Checkout',
  test: tr('Test läuft'),
  auswertung: tr('KI wertet aus'),
  fertig: tr('Abgeschlossen'),
  teilweise: tr('Ohne KI-Urteil'),
  abgebrochen: tr('Abgebrochen'),
  fehlgeschlagen: tr('Probe fehlgeschlagen'),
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
  div.innerHTML = `<label>${tr('Projektname')}<input class="pname" required maxlength="100" value="${esc(project.name)}" placeholder="${tr('z. B. Podcast-Werkstatt')}"></label>
    <label>${tr('Wofür suchst du Werkzeuge?')}<input class="pdesc" maxlength="600" value="${esc(project.description)}" placeholder="${tr('z. B. deutsche Hörproben produzieren')}"></label>
    <button class="subtle remove" type="button">${tr('Projekt entfernen')}</button>`;
  div.querySelector('.remove').onclick = () => div.remove();
  return div;
}
function profileView(projectList, returnRepoId, returnDashboard) {
  const first = !profile;
  main.innerHTML = `<h1>${first ? tr('Was interessiert dich?') : tr('Dein Prüfprofil')}</h1>
    <p class="lede">${tr('Deine Interessen bestimmen, worauf die KI in einem GitHub-Projekt achtet. Ergänze eigene Projekte, wenn du konkrete Einsatzideen suchst.')}</p>
    <div class="grid"><section class="card"><form id="profile"><label>${tr('Deine Interessen')}<textarea name="interests" maxlength="2000" required placeholder="${tr('z. B. lokale Spracherzeugung, deutschsprachige Inhalte, einfache Installation')}">${esc(profile?.interests)}</textarea></label>
    <fieldset><legend>${tr('Deine Projekte')} <span class="muted">(optional)</span></legend><div id="projects"></div><button id="add" type="button" class="subtle">${tr('+ Projekt hinzufügen')}</button></fieldset>
    <label class="check-line"><input type="checkbox" name="includeKajuto" ${profile?.includeKajuto ? 'checked' : ''}> ${tr('Das gesamte Kajuto-Portfolio bei einer Probe berücksichtigen')}</label>
    <small>${tr('Die KI erhält dafür Namen, Kurzbeschreibungen, Projektstatus und offene Fragen. Bei ausgeschalteter Option erhält sie deine manuell angelegten und die diesem Repository zugeordneten Projekte.')}</small>
    <p><a href="#projekte">${tr('Kajuto-Projekte ansehen oder übernehmen →')}</a></p>
    <label>${tr('KI für die Auswertung')}<select name="provider">${Object.entries(system.providers)
      .map(
        ([id, p]) =>
          `<option value="${esc(id)}" ${id === (profile?.provider || Object.keys(system.providers).find((k) => system.providers[k].installed)) ? 'selected' : ''}>${esc(p.label)}${p.installed ? '' : tr(' · CLI fehlt')}</option>`,
      )
      .join('')}</select>
    <small>${tr('Die gewählte CLI erhält Interessen, Projektbeschreibungen, Repository-Auszüge und Testprotokoll.')}</small></label>
    <p class="error" role="alert"></p><button>${first ? tr('Profil speichern') : tr('Änderungen speichern')}</button></form></section>
    <aside class="card aside"><h2>${tr('So läuft eine Probe')}</h2><ol><li>${tr('GitHub-Link einfügen.')}</li><li>${tr('Den Projektstand in einem eigenen Prüfbereich auschecken und testen lassen.')}</li><li>${tr('Urteil, Projektbezug und offene Fragen lesen.')}</li></ol><a class="textlink" href="#beispiel">${tr('Beispielbericht MimVox ansehen →')}</a>
    <div class="divider"></div><details><summary>${tr('Technische Einstellungen')}</summary><div class="keyvalue hint"><div><b>${tr('Prüfbereich')}</b><code>${esc(system.workspace)}</code></div><div><b>${tr('Docker-Kontext')}</b>${esc(system.docker)}</div><div><b>${tr('MCP über stdio')}</b><code>node ${esc(system.mcp)}</code></div></div></details></aside></div>`;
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
      say(tr('Prüfprofil gespeichert.'));
      location.hash = returnRepoId && !returnDashboard ? 'repo/' + returnRepoId : 'projekte';
    } catch (e) {
      f.querySelector('[role=alert]').textContent = e.message;
    } finally {
      btn.disabled = false;
    }
  };
}
function report(job, example, repo) {
  const a = job.assessment,
    t = job.trial,
    inProgress = active(job.status);
  if (['neon-season', 'neon-official'].includes(job.followup?.kind)) {
    main.innerHTML = seasonReport(job) + nextStep(job, repo, example) + revisitReport(job, inProgress, repo);
    return;
  }
  const phases = ['checkout', 'test', 'auswertung'];
  const summary = a?.summary?.replace(/^[^·\n]{1,90} · (?:Fertig|Läuft|Braucht dich|Blockiert) · /, '');
  main.innerHTML = `<a class="back" href="#${job.repositoryId ? 'repo/' + job.repositoryId : 'repos'}">← ${job.repositoryId ? tr('Zum Repository') : tr('Gespeicherte Repos')}</a><div class="report-head">
    <p class="metadata">${example || job.example ? tr('BEISPIELBERICHT · FIKTIVES PROFIL') : tr('PRÜFBERICHT')} · ${esc(when(job.created))}</p><h1>${esc(nameOf(job.url).split('/')[1])}</h1>
    <a href="${esc(job.url)}" rel="noreferrer" target="_blank">${esc(nameOf(job.url))}</a> ${job.nextTrialKind && repo && !example ? `<a href="#next-trial" id="next-jump">${tr('Zur nächsten Probe')} ↓</a>` : ''} ${example ? `<button class="subtle" id="keep-example">${tr('Mit Beispielbericht merken')}</button>` : ''}</div>
    ${followupHeading(job)}
    ${revisitReport(job, inProgress, repo)}
    ${inProgress ? `<section class="card"><h2>${esc(words[job.status])}</h2><ol class="stage">${phases.map((p, i) => `<li class="${p === job.status ? 'current' : ''}">${i + 1}. ${[tr('Auschecken'), tr('Testen'), tr('Auswerten')][i]}</li>`).join('')}</ol><small>${tr('Dieser Bericht aktualisiert sich automatisch.')}</small></section>` : ''}
    <div class="grid section"><section class="card verdict"><h3>${tr('KI-Einschätzung')}</h3><h2>${esc(localStatus(a?.verdict) || (inProgress ? tr('In Arbeit') : tr('Urteil offen')))}</h2>
    ${
      a
        ? `<p>${esc(summary)}</p>${reviewHighlights(job)}${ratingDetails(a, example ? { ...job, example: true } : job)}<div class="divider"></div><h3>${tr('Passt zu diesen Projekten')}</h3>
    ${a.projects.length ? a.projects.map((p) => `<p><b>${esc(p.name)}</b><br>${technicalText(p.reason)}</p>`).join('') : `<p>${tr('Kein konkreter Projekttreffer im hinterlegten Profil.')}</p>`}
    <div class="divider"></div><h3>${tr('Was offen bleibt')}</h3><ul>${a.limits.map((l) => `<li>${technicalText(l)}</li>`).join('')}</ul>${nextStep(job, repo, example)}`
        : `<p>${esc(job.error || tr('Die KI wertet nach dem Test die Belege und dein Profil aus.'))}</p>`
    }</section>
    <aside class="card aside"><h2>${tr('Prüfbelege')}</h2><div class="keyvalue">
    ${t?.scenario ? `<div><b>${tr('Funktionsprobe')}</b><a class="pill ${t.scenario.state === 'bestanden' ? '' : t.scenario.state === 'fehlgeschlagen' ? 'failed' : 'pending'}" href="#scenario-detail" id="scenario-jump">${esc(localStatus(t.scenario.state))}</a><p>${esc(tr(t.scenario.scope))}</p></div>` : ''}
    <div><b>${tr('Softwaretest')}</b>${t ? `<span class="pill ${t.state === 'fehlgeschlagen' ? 'failed' : t.state === 'bestanden' ? '' : 'pending'}">${esc(localStatus(t.state))}</span><p>${esc(tr(t.scope))}</p>` : tr('Steht aus')}</div>
    ${t?.command ? `<div><b>${tr('Testbefehl')}</b><code>${esc(t.command)}</code></div>` : ''}
    ${t?.image ? `<div><b>${tr('Laufumgebung')}</b><code>${esc(t.image)}</code>${t.imageId ? `<br><code>${esc(t.imageId.slice(0, 19))}…</code>` : ''}</div>` : ''}
    ${t?.seconds != null ? `<div><b>${tr('Testdauer / Exit-Code')}</b>${t.seconds} s · Exit ${esc(t.code ?? '—')}</div>` : ''}
    ${job.commit ? `<div><b>${tr('Geprüfter Stand')}</b><a href="${esc(job.url)}/tree/${esc(job.commit)}" target="_blank" rel="noreferrer"><code>${esc(job.commit.slice(0, 12))}</code></a> · ${esc(job.files)} ${tr('Dateien im Checkout')}</div>` : ''}
    <div><b>${tr('KI-Anbieter')}</b>${esc(system.providers[job.profile.provider].label)}</div></div></aside></div>
    ${maintenance(job.maturity, job.url)}
    ${t?.scenario ? `<section class="card section" id="scenario-detail"><h2>${tr('Funktionsprobe')}</h2><h3>${esc(tr(t.scenario.scope))} · ${esc(localStatus(t.scenario.state))}</h3><p>${esc(tr(t.scenario.command))}</p>${t.scenario.image ? `<code>${esc(t.scenario.image)}</code>` : ''}<pre>${esc(t.scenario.log)}</pre></section>` : ''}
    ${engineeringReport(job)}
    ${t?.log ? `<details class="card section"><summary>${tr('Testprotokoll (Auszug) anzeigen')}</summary><pre>${esc(t.log)}</pre></details>` : ''}
    <details class="card section"><summary>${tr('Verwendetes Profil und Quellen')}</summary><p class="hint">${esc(job.profile.interests)}</p>${job.profile.projects.map((p) => `<p><b>${esc(p.name)}</b> · ${esc(p.description)}</p>`).join('')}<p class="metadata">${esc(job.documents?.join(' · '))}</p></details>`;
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
  const [route, id, question] = (location.hash.slice(1) || 'projekte').split('/');
  try {
    const [available, settings, space] = await Promise.all([
      system || api('/api/system'),
      api('/api/profile'),
      api('/api/workspace'),
    ]);
    if (!current()) return;
    system = available;
    profile = settings;
    const repoId = ['probe', 'pruefdateien'].includes(route)
      ? space.repositories.find((r) => r.history.some((run) => run.id === id))?.id
      : id;
    const archived = space.repositories.find((r) => r.id === repoId)?.archived;
    const nav = ['archiv', 'speicher', 'profil'].includes(route)
      ? route
      : route === 'aufraeumen'
        ? 'speicher'
        : ['repo', 'repos', 'verwerfen', 'labor', 'probe', 'beispiel', 'pruefdateien'].includes(route)
          ? archived
            ? 'archiv'
            : 'repos'
          : 'projekte';
    document.querySelectorAll('nav a').forEach((a) => {
      if (a.hash === '#' + nav) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
    if (route === 'archiv') return archiveView(space.repositories);
    if (route === 'speicher') return storageView(space.repositories, current);
    if (route === 'pruefdateien') {
      const repo = space.repositories.find((r) => r.id === repoId);
      if (!repo) throw new Error(t('Probe nicht gefunden.', 'Trial not found.'));
      return cleanupView(repo, 'cleanup', current, id);
    }
    if (route === 'verwerfen' || route === 'aufraeumen') {
      const repo = space.repositories.find((r) => r.id === id);
      if (!repo) throw new Error(t('Repository nicht gefunden.', 'Repository not found.'));
      if (route === 'verwerfen' && repo.archived) {
        location.hash = 'repo/' + id;
        return;
      }
      return cleanupView(repo, route === 'verwerfen' ? 'archive' : 'cleanup', current);
    }
    if (route === 'profil')
      return profileView(
        space.projects,
        space.repositories.find((r) => r.id === id)?.id,
        question === 'wiedervorlage',
      );
    if (route === 'projekt') return projectView(space, id, question, render);
    if (route === 'repos' || route === 'labor') return repositoriesView(space, current);
    if (route === 'repo') {
      const repo = await api('/api/repositories/' + encodeURIComponent(id));
      if (!current()) return;
      return repositoryView(space, repo, profile, current, render);
    }
    if (route === 'beispiel' || route === 'probe') {
      const job = await api(route === 'beispiel' ? '/mimvox.json' : '/api/runs/' + encodeURIComponent(id));
      if (!current()) return;
      report(
        job,
        route === 'beispiel',
        space.repositories.find((r) => r.id === job.repositoryId),
      );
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
      if (active(job.status)) timer = setTimeout(render, 1800);
    } else projectsView(space, current, render, say, !!profile);
  } catch (e) {
    if (token === requestNumber)
      main.innerHTML = `<section class="card"><h2>${tr('Ansicht nicht verfügbar')}</h2><p>${esc(e.message)}</p><p><a href="#projekte">${tr('Zu den Projekten')}</a></p></section>`;
  }
}
addEventListener('hashchange', () => {
  scrollTo(0, 0);
  void render();
});
document.documentElement.lang = locale;
const bar = document.querySelector('nav');
const navNames = {
  projekte: t('Meine Projekte', 'My projects'),
  repos: t('Gespeicherte Repos', 'Saved repositories'),
  archiv: t('Archiv', 'Archive'),
  speicher: t('Speicher', 'Storage'),
  profil: t('Prüfprofil', 'Trial profile'),
};
bar.setAttribute('aria-label', t('Hauptnavigation', 'Main navigation'));
for (const [route, name] of Object.entries(navNames)) {
  const a = document.createElement('a');
  a.href = '#' + route;
  a.textContent = name;
  bar.append(a);
}
document.querySelector('#language').textContent = locale === 'en' ? 'Deutsch' : 'English';
document.querySelector('#language').onclick = () => {
  localStorage.setItem('lab-language', locale === 'de' ? 'en' : 'de');
  location.reload();
};
document.querySelector('footer span:last-child').textContent = t('Lokales Prüflabor', 'Local trial lab');
document.title = t('ItIsWorth2Use · Prüflabor', 'ItIsWorth2Use · Trial lab');
void render();
