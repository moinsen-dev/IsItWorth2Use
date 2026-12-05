const main = document.querySelector('#main');
const notice = document.querySelector('#notice');
const esc = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const when = (iso) => new Date(iso).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' });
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
async function api(path, method = 'GET', data) {
  const response = await fetch(path, {
    method,
    headers: data ? { 'Content-Type': 'application/json' } : {},
    body: data ? JSON.stringify(data) : undefined,
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Anfrage fehlgeschlagen.');
  return result;
}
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
  div.innerHTML = `<label>Projektname<input class="pname" required maxlength="100" value="${esc(project.name)}" placeholder="z. B. Podcast-Werkstatt"></label>
    <label>Wofür suchst du Werkzeuge?<input class="pdesc" required maxlength="600" value="${esc(project.description)}" placeholder="z. B. deutsche Hörproben produzieren"></label>
    <button class="subtle remove" type="button">Projekt entfernen</button>`;
  div.querySelector('.remove').onclick = () => div.remove();
  return div;
}
function profileView() {
  const first = !profile;
  main.innerHTML = `<h1>${first ? 'Was interessiert dich?' : 'Dein Prüfprofil'}</h1>
    <p class="lede">Deine Interessen bestimmen, worauf die KI in einem GitHub-Projekt achtet. Ergänze eigene Projekte, wenn du konkrete Einsatzideen suchst.</p>
    <div class="grid"><section class="card"><form id="profile"><label>Deine Interessen<textarea name="interests" maxlength="2000" required placeholder="z. B. lokale Spracherzeugung, deutschsprachige Inhalte, einfache Installation">${esc(profile?.interests)}</textarea></label>
    <fieldset><legend>Deine Projekte <span class="muted">(optional)</span></legend><div id="projects"></div><button id="add" type="button" class="subtle">+ Projekt hinzufügen</button></fieldset>
    <label>KI für die Auswertung<select name="provider">${Object.entries(system.providers)
      .map(
        ([id, p]) =>
          `<option value="${esc(id)}" ${id === (profile?.provider || Object.keys(system.providers).find((k) => system.providers[k].installed)) ? 'selected' : ''}>${esc(p.label)}${p.installed ? '' : ' · CLI fehlt'}</option>`,
      )
      .join('')}</select>
    <small>Die gewählte CLI erhält Interessen, Projektbeschreibungen, Repository-Auszüge und Testprotokoll.</small></label>
    <p class="error" role="alert"></p><button>${first ? 'Profil speichern und Labor öffnen' : 'Änderungen speichern'}</button></form></section>
    <aside class="card aside"><h2>So läuft eine Probe</h2><ol><li>GitHub-Link einfügen.</li><li>Den Projektstand in einem eigenen Prüfbereich auschecken und testen lassen.</li><li>Urteil, Projektbezug und offene Fragen lesen.</li></ol><a class="textlink" href="#beispiel">Beispielbericht MimVox ansehen →</a>
    <div class="divider"></div><details><summary>Technische Einstellungen</summary><div class="keyvalue hint"><div><b>Prüfbereich</b><code>${esc(system.workspace)}</code></div><div><b>Docker-Kontext</b>${esc(system.docker)}</div><div><b>MCP über stdio</b><code>node ${esc(system.mcp)}</code></div></div></details></aside></div>`;
  const projects = main.querySelector('#projects');
  for (const p of profile?.projects || []) projects.append(row(p));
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
        projects: [...projects.children].map((r) => ({
          name: r.querySelector('.pname').value,
          description: r.querySelector('.pdesc').value,
        })),
      });
      say('Prüfprofil gespeichert.');
      if (location.hash === '#labor') void render();
      else location.hash = 'labor';
    } catch (e) {
      f.querySelector('[role=alert]').textContent = e.message;
    } finally {
      btn.disabled = false;
    }
  };
}
function labView(runs) {
  const running = runs.find((r) => active(r.status));
  main.innerHTML = `<h1>Prüflabor</h1><p class="lede">Finde heraus, ob ein GitHub-Projekt zu deinen Vorhaben passt.</p>
    <div class="grid"><section class="card"><h2>Neue Probe</h2><form id="start" class="newrun"><label>GitHub-Repository<input name="url" required type="url" maxlength="250" placeholder="https://github.com/organisation/projekt"></label><button ${running ? 'disabled' : ''}>Probe starten</button></form>
    <p class="error hint" role="alert"></p>${running ? `<a href="#probe/${esc(running.id)}">Laufende Probe öffnen →</a>` : '<button type="button" id="example-url" class="subtle">MimVox als Testprojekt einsetzen</button>'}</section>
    <aside class="card aside"><h2>Dein Prüfprofil</h2><p>${esc(profile.interests)}</p><p class="metadata">${esc(system.providers[profile.provider].label)} · ${profile.projects.length} Vergleichsprojekte</p><p><a class="textlink" href="#profil">Profil bearbeiten →</a></p></aside></div>
    <section class="card section"><h2>Bisherige Proben</h2>${runs.length ? `<ul class="archive">${runs.map((r) => `<li><a href="#probe/${esc(r.id)}"><span><strong>${esc(nameOf(r.url))}</strong><small>${esc(when(r.created))}</small></span><span class="pill">${esc(r.verdict || words[r.status])}</span></a></li>`).join('')}</ul>` : '<p class="muted">Dein erster Prüfbericht erscheint hier.</p>'}
    <p class="hint"><a class="textlink" href="#beispiel">Beispielbericht MimVox ansehen →</a></p></section>`;
  document.querySelector('#example-url')?.addEventListener('click', () => {
    const field = main.querySelector('[name=url]');
    field.value = 'https://github.com/tarpetos/mimvox';
    field.focus();
  });
  main.querySelector('form').onsubmit = async (ev) => {
    ev.preventDefault();
    const f = ev.currentTarget,
      button = f.querySelector('button');
    button.disabled = true;
    try {
      const r = await api('/api/runs', 'POST', { url: f.elements.url.value });
      location.hash = 'probe/' + r.id;
    } catch (e) {
      main.querySelector('[role=alert]').textContent = e.message;
      button.disabled = false;
    }
  };
}
function report(job, example) {
  const a = job.assessment,
    t = job.trial,
    inProgress = active(job.status);
  const phases = ['checkout', 'test', 'auswertung'];
  main.innerHTML = `<a class="back" href="#${profile ? 'labor' : 'profil'}">← ${profile ? 'Zum Prüflabor' : 'Zum Prüfprofil'}</a><div class="report-head">
    <p class="metadata">${example ? 'BEISPIELBERICHT · FIKTIVES PROFIL' : 'PRÜFBERICHT'} · ${esc(when(job.created))}</p><h1>${esc(nameOf(job.url).split('/')[1])}</h1>
    <a href="${esc(job.url)}" rel="noreferrer" target="_blank">${esc(nameOf(job.url))}</a></div>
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
  const route = location.hash.slice(1) || 'labor';
  try {
    if (!system) [system, profile] = await Promise.all([api('/api/system'), api('/api/profile')]);
    if (token !== requestNumber) return;
    const editing = route === 'profil' || (!profile && !route.startsWith('probe/') && route !== 'beispiel');
    document.querySelectorAll('nav a').forEach((a) => {
      if (a.hash === (editing ? '#profil' : '#labor')) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
    if (editing) return profileView();
    if (route === 'beispiel' || route.startsWith('probe/')) {
      const job = await api(
        route === 'beispiel' ? '/mimvox.json' : '/api/runs/' + encodeURIComponent(route.slice(6)),
      );
      if (token !== requestNumber) return;
      report(job, route === 'beispiel');
      if (active(job.status)) timer = setTimeout(render, 1800);
    } else {
      const runs = await api('/api/runs');
      if (token !== requestNumber) return;
      labView(runs);
      if (runs.some((r) => active(r.status))) timer = setTimeout(render, 2500);
    }
  } catch (e) {
    if (token === requestNumber)
      main.innerHTML = `<section class="card"><h2>Ansicht nicht verfügbar</h2><p>${esc(e.message)}</p><p><a href="#labor">Zum Labor</a></p></section>`;
  }
}
addEventListener('hashchange', () => {
  scrollTo(0, 0);
  void render();
});
void render();
