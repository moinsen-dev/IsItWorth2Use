import { api, esc, when, projectsView, projectView, repositoriesView, repositoryView } from './workspace.js';
const main = document.querySelector('#main');
const notice = document.querySelector('#notice');
const nameOf = (url) => url.replace('https://github.com/', '');
const words = {
  checkout: 'Checkout',
  test: 'Test läuft',
  auswertung: 'KI wertet aus',
  fertig: 'Abgeschlossen',
  teilweise: 'Ohne KI-Urteil',
  abgebrochen: 'Abgebrochen',
  fehlgeschlagen: 'Probe fehlgeschlagen',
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
  div.innerHTML = `<label>Projektname<input class="pname" required maxlength="100" value="${esc(project.name)}" placeholder="z. B. Podcast-Werkstatt"></label>
    <label>Wofür suchst du Werkzeuge?<input class="pdesc" maxlength="600" value="${esc(project.description)}" placeholder="z. B. deutsche Hörproben produzieren"></label>
    <button class="subtle remove" type="button">Projekt entfernen</button>`;
  div.querySelector('.remove').onclick = () => div.remove();
  return div;
}
function profileView(projectList, returnRepoId) {
  const first = !profile;
  main.innerHTML = `<h1>${first ? 'Was interessiert dich?' : 'Dein Prüfprofil'}</h1>
    <p class="lede">Deine Interessen bestimmen, worauf die KI in einem GitHub-Projekt achtet. Ergänze eigene Projekte, wenn du konkrete Einsatzideen suchst.</p>
    <div class="grid"><section class="card"><form id="profile"><label>Deine Interessen<textarea name="interests" maxlength="2000" required placeholder="z. B. lokale Spracherzeugung, deutschsprachige Inhalte, einfache Installation">${esc(profile?.interests)}</textarea></label>
    <fieldset><legend>Deine Projekte <span class="muted">(optional)</span></legend><div id="projects"></div><button id="add" type="button" class="subtle">+ Projekt hinzufügen</button></fieldset>
    <label class="check-line"><input type="checkbox" name="includeKajuto" ${profile?.includeKajuto ? 'checked' : ''}> Das gesamte Kajuto-Portfolio bei einer Probe berücksichtigen</label>
    <small>Die KI erhält dafür Namen, Kurzbeschreibungen, Projektstatus und offene Fragen. Bei ausgeschalteter Option erhält sie deine manuell angelegten und die diesem Repository zugeordneten Projekte.</small>
    <p><a href="#projekte">Kajuto-Projekte ansehen oder übernehmen →</a></p>
    <label>KI für die Auswertung<select name="provider">${Object.entries(system.providers)
      .map(
        ([id, p]) =>
          `<option value="${esc(id)}" ${id === (profile?.provider || Object.keys(system.providers).find((k) => system.providers[k].installed)) ? 'selected' : ''}>${esc(p.label)}${p.installed ? '' : ' · CLI fehlt'}</option>`,
      )
      .join('')}</select>
    <small>Die gewählte CLI erhält Interessen, Projektbeschreibungen, Repository-Auszüge und Testprotokoll.</small></label>
    <p class="error" role="alert"></p><button>${first ? 'Profil speichern' : 'Änderungen speichern'}</button></form></section>
    <aside class="card aside"><h2>So läuft eine Probe</h2><ol><li>GitHub-Link einfügen.</li><li>Den Projektstand in einem eigenen Prüfbereich auschecken und testen lassen.</li><li>Urteil, Projektbezug und offene Fragen lesen.</li></ol><a class="textlink" href="#beispiel">Beispielbericht MimVox ansehen →</a>
    <div class="divider"></div><details><summary>Technische Einstellungen</summary><div class="keyvalue hint"><div><b>Prüfbereich</b><code>${esc(system.workspace)}</code></div><div><b>Docker-Kontext</b>${esc(system.docker)}</div><div><b>MCP über stdio</b><code>node ${esc(system.mcp)}</code></div></div></details></aside></div>`;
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
        includeKajuto: f.elements.includeKajuto.checked,
        projects: [...projects.children].map((r) => ({
          id: r.dataset.id || undefined,
          name: r.querySelector('.pname').value,
          description: r.querySelector('.pdesc').value,
        })),
      });
      say('Prüfprofil gespeichert.');
      location.hash = returnRepoId ? 'repo/' + returnRepoId : 'projekte';
    } catch (e) {
      f.querySelector('[role=alert]').textContent = e.message;
    } finally {
      btn.disabled = false;
    }
  };
}
function report(job, example) {
  const a = job.assessment,
    t = job.trial,
    inProgress = active(job.status);
  const phases = ['checkout', 'test', 'auswertung'];
  main.innerHTML = `<a class="back" href="#${job.repositoryId ? 'repo/' + job.repositoryId : 'repos'}">← ${job.repositoryId ? 'Zum Repository' : 'Gespeicherte Repos'}</a><div class="report-head">
    <p class="metadata">${example || job.example ? 'BEISPIELBERICHT · FIKTIVES PROFIL' : 'PRÜFBERICHT'} · ${esc(when(job.created))}</p><h1>${esc(nameOf(job.url).split('/')[1])}</h1>
    <a href="${esc(job.url)}" rel="noreferrer" target="_blank">${esc(nameOf(job.url))}</a> ${example ? '<button class="subtle" id="keep-example">Mit Beispielbericht merken</button>' : ''}</div>
    ${inProgress ? `<section class="card"><h2>${esc(words[job.status])}</h2><ol class="stage">${phases.map((p, i) => `<li class="${p === job.status ? 'current' : ''}">${i + 1}. ${['Auschecken', 'Testen', 'Auswerten'][i]}</li>`).join('')}</ol><small>Dieser Bericht aktualisiert sich automatisch.</small></section>` : ''}
    <div class="grid section"><section class="card verdict"><h3>KI-Einschätzung</h3><h2>${esc(a?.verdict || (inProgress ? 'In Arbeit' : 'Urteil offen'))}</h2>
    ${
      a
        ? `<p>${esc(a.summary)}</p><div class="divider"></div><h3>Passt zu diesen Projekten</h3>
    ${a.projects.length ? a.projects.map((p) => `<p><b>${esc(p.name)}</b><br>${esc(p.reason)}</p>`).join('') : '<p>Kein konkreter Projekttreffer im hinterlegten Profil.</p>'}
    <div class="divider"></div><h3>Was offen bleibt</h3><ul>${a.limits.map((l) => `<li>${esc(l)}</li>`).join('')}</ul><h3>Nächste sinnvolle Probe</h3><p>${esc(a.next)}</p>`
        : `<p>${esc(job.error || 'Die KI wertet nach dem Test die Belege und dein Profil aus.')}</p>`
    }</section>
    <aside class="card aside"><h2>Prüfbelege</h2><div class="keyvalue">
    <div><b>Softwaretest</b>${t ? `<span class="pill">${esc(t.state)}</span><p>${esc(t.scope)}</p>` : 'Steht aus'}</div>
    ${t?.command ? `<div><b>Testbefehl</b><code>${esc(t.command)}</code></div>` : ''}
    ${t?.image ? `<div><b>Laufumgebung</b><code>${esc(t.image)}</code>${t.imageId ? `<br><code>${esc(t.imageId.slice(0, 19))}</code>` : ''}</div>` : ''}
    ${t?.seconds != null ? `<div><b>Testdauer / Exit-Code</b>${t.seconds} s · ${esc(t.code ?? '—')}</div>` : ''}
    ${job.commit ? `<div><b>Geprüfter Stand</b><a href="${esc(job.url)}/tree/${esc(job.commit)}" target="_blank" rel="noreferrer"><code>${esc(job.commit.slice(0, 12))}</code></a> · ${esc(job.files)} Dateien</div>` : ''}
    <div><b>KI-Anbieter</b>${esc(system.providers[job.profile.provider].label)}</div></div></aside></div>
    ${t?.scenario ? `<section class="card section"><h2>Funktionsprobe</h2><h3>${esc(t.scenario.scope)} · ${esc(t.scenario.state)}</h3><p>${esc(t.scenario.command)}</p><pre>${esc(t.scenario.log)}</pre></section>` : ''}
    ${t?.log ? `<details class="card section"><summary>Testprotokoll (Auszug) anzeigen</summary><pre>${esc(t.log)}</pre></details>` : ''}
    <details class="card section"><summary>Verwendetes Profil und Quellen</summary><p class="hint">${esc(job.profile.interests)}</p>${job.profile.projects.map((p) => `<p><b>${esc(p.name)}</b> · ${esc(p.description)}</p>`).join('')}<p class="metadata">${esc(job.documents?.join(' · '))}</p></details>`;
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
    const nav =
      route === 'profil'
        ? 'profil'
        : ['repo', 'repos', 'labor', 'probe', 'beispiel'].includes(route)
          ? 'repos'
          : 'projekte';
    document.querySelectorAll('nav a').forEach((a) => {
      if (a.hash === '#' + nav) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
    if (route === 'profil')
      return profileView(space.projects, space.repositories.find((r) => r.id === id)?.id);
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
      report(job, route === 'beispiel');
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
    } else projectsView(space, current, render, say);
  } catch (e) {
    if (token === requestNumber)
      main.innerHTML = `<section class="card"><h2>Ansicht nicht verfügbar</h2><p>${esc(e.message)}</p><p><a href="#projekte">Zu den Projekten</a></p></section>`;
  }
}
addEventListener('hashchange', () => {
  scrollTo(0, 0);
  void render();
});
void render();
