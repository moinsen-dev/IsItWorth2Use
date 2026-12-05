import { api, esc, when } from './common.js';
import { t, number, bytes, localStatus } from './language.js';
const main = document.querySelector('#main');
const name = (r) => r.url.replace('https://github.com/', '');
const link = (r) => `<a href="#repo/${r.id}">${esc(name(r))}</a>`;
const tested = (run) =>
  [
    run?.test && t('Softwaretest', 'Software test') + ' ' + localStatus(run.test),
    run?.scenario && t('Funktionsprobe', 'Functional trial') + ' ' + localStatus(run.scenario),
    localStatus(run?.verdict),
  ]
    .filter(Boolean)
    .join(' · ');
const url = (id, action) => '/api/repositories/' + id + '/' + action;
const criteria = [
  { key: 'task', label: t('Aufgabenerfüllung', 'Task fit'), weight: 50 },
  { key: 'reliability', label: t('Zuverlässigkeit', 'Reliability'), weight: 25 },
  { key: 'setup', label: t('Einfache Einrichtung', 'Ease of setup'), weight: 25 },
];
export function scoreInfo(assessment, run) {
  const rating = assessment?.rating;
  const complete = criteria.every(
    ({ key }) => Number.isInteger(rating?.[key]) && rating[key] >= 0 && rating[key] <= 5,
  );
  const example = run?.example || assessment?.example;
  let label, reason;
  if (complete) {
    const total = criteria.reduce((sum, { key, weight }) => sum + (rating[key] * weight) / 5, 0);
    label = (example ? t('Beispielscore', 'Example score') : 'Score') + ' ' + total + '/100';
    reason = rating.evidence;
  } else if (example) {
    label = t('Beispiel ohne Score', 'Unscored example');
    reason = t(
      'Dieser importierte Beispielbericht enthält keinen Score. Eine eigene Probe bewertet das Werkzeug für dein Profil.',
      'This imported example has no score. Run your own trial to assess the tool for your profile.',
    );
  } else if (!assessment) {
    label = t('Noch kein Score', 'Not scored yet');
    reason = !run
      ? t('Hier wurde noch keine Probe durchgeführt.', 'This tool has no trials yet.')
      : t(
          'Es liegt noch kein Prüfbericht mit einer persönlichen Bewertung vor.',
          'No trial report has provided a personal assessment yet.',
        );
  } else {
    label = t('Teilwerte fehlen', 'Missing scores');
    const tested = [run?.test ?? run?.trial?.state, run?.scenario ?? run?.trial?.scenario?.state].some(
      (state) => ['bestanden', 'fehlgeschlagen'].includes(state),
    );
    reason = !tested
      ? t(
          'Dieser Bericht enthält keinen abgeschlossenen Softwaretest oder Funktionsversuch mit Ergebnis.',
          'This report records no completed software test or functional trial with a result.',
        )
      : assessment.ratingGap ||
        t(
          'Der Prüfbericht enthält keine vollständige Bewertung der drei Kriterien. Welche Beobachtung damals fehlte, wurde nicht festgehalten.',
          'The report does not include all three evidence-backed scores. The missing observation was not recorded.',
        );
  }
  const parts = complete
    ? `<dl class="score-parts">${criteria.map(({ key, label, weight }) => `<div><dt>${label} · ${t('Gewicht', 'Weight')} ${weight} %</dt><dd>${rating[key]}/5 · ${(rating[key] * weight) / 5} ${t('Punkte', 'points')}</dd></div>`).join('')}</dl>`
    : `<p class="score-weights"><b>${t('Gewichtung', 'Weights')}</b> · ${criteria.map(({ label, weight }) => label + ' ' + weight + ' %').join(' · ')}</p>`;
  return {
    label,
    body: `<p>${esc(reason)}</p>${parts}<small>${t('Jeder Teilwert reicht von 0 bis 5. Die gewichtete Summe ergibt bis zu 100 Punkte.', 'Each criterion is rated from 0 to 5. The weighted total is worth up to 100 points.')}</small>`,
  };
}
export function ratingDetails(assessment, run) {
  const score = scoreInfo(assessment, run);
  return `<details class="score-details"><summary>${score.label}</summary>${score.body}</details>`;
}
function receipt(event) {
  if (['stay', 'restore'].includes(event.kind)) return '';
  if (event.kind === 'keep') return t('Für die Sammlung behalten.', 'Kept in the collection.');
  if (event.busy) return t('Abräumen läuft.', 'Cleanup in progress.');
  if (!event.result?.complete)
    return t(
      'Abräumen unvollständig. Bitte die verbliebenen Dateien erneut prüfen.',
      'Cleanup incomplete. Review the remaining files again.',
    );
  if (!event.result.removed)
    return t('Keine lokalen Prüfdateien zu entfernen.', 'There were no local trial files to remove.');
  return (
    t('Belegung der entfernten Dateien', 'Allocation of removed entries') + ' · ' + bytes(event.result.bytes)
  );
}
export function decisionPanel(repo) {
  const e = repo.archived,
    events = repo.decisions || [],
    active = repo.history.some((r) => ['checkout', 'test', 'auswertung'].includes(r.status));
  const kept = ['keep', 'restore'].includes(
    events.find((v) => ['keep', 'archive', 'restore'].includes(v.kind))?.kind,
  );
  const run = e && repo.history.find((r) => r.id === e.runId);
  return `<section class="card decision section"><h2>${e ? t('Schon einmal verworfen', 'Previously discarded') : t('Entscheidung', 'Decision')}</h2>
 ${e ? `<small>${t('Archiviert am', 'Archived on')} ${esc(when(e.created))}</small><p class="archive-reason"><b>${t('Grund', 'Reason')} · </b>${esc(e.reason)}</p><p>${run ? `<a href="#probe/${run.id}">${t('Prüfbericht', 'Trial report')} · ${esc(tested(run) || localStatus(run.status))}</a>` : t('Damals ohne Probe archiviert.', 'Archived before a trial was run.')}</p><small>${esc(receipt(e))}</small>` : ''}
 ${ratingDetails(repo.insight, repo.history.find(r => r.id === repo.insight?.runId) || repo.history[0])}
 <div class="decision-actions">${e ? `<button id="restore" class="subtle">${t('Wieder in die Sammlung aufnehmen', 'Restore to collection')}</button>` : kept ? `<strong>${t('Entscheidung: behalten', 'Decision: keep')}</strong>` : `<button id="keep">${t('Für die Sammlung behalten', 'Keep in collection')}</button>`}
 ${active ? t('Eine Probe läuft. Nach ihrem Abschluss ist die Dateivorschau verfügbar.', 'A trial is running. File preview will be available when it finishes.') : `<a href="#${e ? 'aufraeumen' : 'verwerfen'}/${repo.id}">${e ? t('Verbliebene Prüfdateien ansehen', 'Review remaining trial files') : t('Dateivorschau zum Verwerfen …', 'Preview files before discarding …')}</a>`}</div><p id="decision-error" role="alert" class="error"></p>
 ${events.length ? `<details><summary>${t('Entscheidungsverlauf', 'Decision history')}</summary><ul>${events.map((v) => `<li><strong>${esc(when(v.created))}</strong> · ${v.kind === 'archive' ? esc(v.reason) : v.kind === 'keep' ? t('Behalten', 'Kept') : v.kind === 'stay' ? t('Im Archiv gelassen', 'Kept archived') : v.kind === 'restore' ? t('Zurückgeholt', 'Restored to collection') : v.kind === 'trial-cleanup' ? t('Prüfdateien dieser Probe', 'Files from this trial') : t('Speicher abgeräumt', 'Storage cleanup')}${receipt(v) ? ' · ' + esc(receipt(v)) : ''}${v.result?.volumeDelta != null ? ' · ' + t('Änderung des freien Platzes auf dem Volume während des Abräumens', 'Change in free space on the volume during cleanup') + ' ' + (v.result.volumeDelta < 0 ? '−' : '+') + bytes(Math.abs(v.result.volumeDelta)) : ''}${v.runId ? ` · <a href="#probe/${v.runId}">${t('Prüfbericht', 'Trial report')}</a>` : ''}${v.restored ? ' · ' + t('Zurück in der Sammlung', 'Restored to collection') + ' ' + esc(when(v.restored)) : ''}</li>`).join('')}</ul></details>` : ''}</section>`;
}
export function bindRestore(repo, render) {
  const b = document.getElementById('restore') || document.getElementById('keep');
  if (!b) return;
  b.onclick = async () => {
    b.disabled = true;
    try {
      await api(url(repo.id, b.id), 'POST', {});
      await render();
    } catch (e) {
      document.getElementById('decision-error').textContent = e.message;
    } finally {
      b.disabled = false;
    }
  };
}
export function archiveView(repos) {
  const list = repos
    .filter((r) => r.archived)
    .sort((a, b) => b.archived.created.localeCompare(a.archived.created));
  main.innerHTML = `<h1>${t('Archiv', 'Archive')}</h1><p class="lede">${t('Verworfene Werkzeuge mit deiner Entscheidung und dem damaligen Prüfergebnis.', 'Discarded tools with your decision and the original trial result.')}</p>${
    list
      .map((r) => {
        const run = r.history.find((j) => j.id === r.archived.runId);
        return `<article class="card archive-card"><small>${t('Archiviert am', 'Archived on')} ${esc(when(r.archived.created))}</small><h2>${link(r)}</h2><p class="archive-reason"><b>${t('Grund', 'Reason')} · </b>${esc(r.archived.reason)}</p><p>${run ? `<a href="#probe/${run.id}">${t('Prüfbericht', 'Trial report')} · ${esc(tested(run) || localStatus(run.status))}</a>` : t('Ohne Probe archiviert', 'Archived without a trial')}</p><small>${esc(receipt(r.archived))}</small></article>`;
      })
      .join('') || `<p class="card">${t('Dein Archiv ist leer.', 'Your archive is empty.')}</p>`
  }`;
}
export async function storageView(repos, current) {
  main.innerHTML = `<h1>${t('Laborspeicher', 'Lab storage')}</h1><p class="lede">${t('Belegung der privaten Prüfdateien auf diesem Rechner.', 'Storage used by private trial files on this computer.')}</p><section class="card"><small>${t('Geschätzte Freigabe insgesamt', 'Total estimated reclaimable space')}</small><h2 id="storage-total">…</h2>${repos.length ? repos.map((r) => `<article class="storage-row"><div><h3>${link(r)}</h3><small>${r.archived ? t('Archiviert', 'Archived') : t('In der Sammlung', 'In collection')}</small></div><div data-space="${r.id}">${t('Wird ermittelt …', 'Measuring …')}</div></article>`).join('') : t('Noch keine gespeicherten Werkzeuge.', 'No saved tools yet.')}</section>`;
  let total = 0,
    unreadable = 0;
  for (const r of repos) {
    if (!current()) return;
    const el = main.querySelector('[data-space="' + r.id + '"]');
    try {
      const p = await api(url(r.id, 'storage'), 'POST', {});
      total += p.bytes;
      el.innerHTML = p.count
        ? `<span>${bytes(p.bytes)} · ${number(p.count)} ${t('Einträge', 'entries')}</span> <a href="#aufraeumen/${r.id}">${t('Dateivorschau', 'File preview')}</a>`
        : t('0 B · Keine lokalen Prüfdateien', '0 B · No local trial files');
    } catch (e) {
      unreadable++;
      el.textContent = e.message;
    }
  }
  if (current())
    q('storage-total').textContent =
      bytes(total) + (unreadable ? ' · ' + t('Teilsumme', 'Partial total') : '');
}
export async function cleanupView(repo, kind, current, runId) {
  const archive = kind === 'archive',
    target = runId ? 'probe/' + runId : 'repo/' + repo.id,
    backLabel = runId
      ? t('Zurück zum Prüfbericht', 'Back to trial report')
      : t('Zurück zum Werkzeug', 'Back to tool'),
    back = `<a class="back" href="#${target}">← ${runId ? backLabel : esc(name(repo))}</a>`,
    action = (verb) =>
      runId ? '/api/runs/' + runId + '/' + verb : url(repo.id, verb === 'cleanup' ? 'discard' : verb);
  main.innerHTML =
    back +
    `<h1>${t('Dateivorschau', 'File preview')}</h1><p aria-live="polite">${t('Prüfdateien und belegte Blöcke werden ermittelt …', 'Reading trial files and measuring allocated blocks …')}</p>`;
  let scan;
  try {
    scan = await api(action('cleanup-preview'), 'POST', {});
  } catch (e) {
    if (current()) main.innerHTML = back + '<p class="error" role="alert">' + esc(e.message) + '</p>';
    return;
  }
  if (!current()) return;
  const rows = scan.files,
    files = rows.filter((x) => x.type !== 'directory').length;
  main.innerHTML =
    back +
    `<h1>${archive ? t('Werkzeug verwerfen', 'Discard tool') : runId ? t('Diese Probe aufräumen', 'Clean up this trial') : t('Prüfdateien abräumen', 'Clean up trial files')}</h1>
 <p class="lede">${t('Prüfdateien von', 'Trial files for')} <strong>${esc(name(repo))}</strong>${runId ? ' · ' + esc(when(repo.history.find((r) => r.id === runId).created)) : ''}</p>${runId ? `<p class="scope-hint">${t('Das Repo bleibt im Archiv. Die Liste enthält nur Dateien dieser Wiederholungsprobe.', 'The repository stays archived. Only files from this retest are listed.')}</p>` : ''}<div class="grid cleanup-grid"><section class="card"><p class="metadata">${t('Geschätzte Freigabe im lokalen Prüflabor', 'Estimated reclaimable lab storage')}</p><h2 class="storage-total">${bytes(scan.bytes)}</h2>
 <p>${number(files)} ${t('Dateien oder Verweise', 'files or links')} · ${number(rows.length - files)} ${t('Ordner', 'folders')}</p><small>${t('Die Schätzung zählt belegte Blöcke. Snapshots und Dateisystem-Kopien können die tatsächliche Freigabe verringern.', 'The estimate counts allocated blocks. Snapshots and filesystem clones can reduce actual free space.')}</small>
 ${rows.length ? `<button id="to-confirm" type="button" class="subtle jump-confirm">${runId ? t('Zur Löschbestätigung ↓', 'Review deletion ↓') : t('Zur Entscheidung ↓', 'Jump to decision ↓')}</button><label class="section">${t('Dateiliste durchsuchen', 'Search file list')}<input type="search" id="file-search"></label><p class="metadata" id="file-count"></p><ul class="file-list" id="file-list"></ul><button class="subtle" id="more-files">${t('Weitere anzeigen', 'Show more')}</button>` : `<p class="section">${runId ? t('Diese Probe enthält keine lokalen Prüfdateien mehr.', 'This trial has no remaining local files.') : t('Zu diesem Fund sind keine lokalen Prüfdateien vorhanden.', 'There are no local trial files for this repository.')}</p>`}
 </section><aside id="confirm-panel" class="card aside"><h2>${archive ? t('Ins Archiv', 'Move to archive') : t('Freigabe bestätigen', 'Confirm cleanup')}</h2><p>${t('Prüfberichte, Projektbezüge und Entscheidungen bleiben gespeichert. Gemeinsame Caches, Docker-Images und andere Projekte sind ausgenommen.', 'Trial reports, project links and decisions stay saved. Shared caches, Docker images and other projects are excluded.')}</p>
 <form id="discard" class="section">${archive ? `<label>${t('Warum verwirfst du dieses Werkzeug? (Pflichtfeld)', 'Why are you discarding this tool? (required)')}<textarea name="reason" required maxlength="800"></textarea></label>` : ''}
 ${rows.length ? `<p class="cleanup-scope">${t('Wird gelöscht', 'To be deleted')} · <strong>${number(rows.length)} ${t('Einträge insgesamt', 'entries in total')}</strong></p>` : ''}
 ${archive || rows.length ? `<button class="confirm-cleanup">${archive ? (rows.length ? t('Archivieren und Prüfdateien löschen', 'Archive and delete trial files') : t('Mit Begründung archivieren', 'Archive with reason')) : t('Prüfdateien löschen', 'Delete trial files')}</button>` : ''}
 <a href="#${target}">${backLabel}</a><p role="alert" class="error"></p><button hidden id="repreview" type="button" class="subtle">${t('Dateivorschau aktualisieren', 'Refresh file preview')}</button></form></aside></div>`;
  if (rows.length) {
    const search = q('file-search'),
      more = q('more-files');
    let limit = 60;
    q('to-confirm').onclick = () => {
      q('confirm-panel').scrollIntoView({ block: 'start' });
      q('confirm-panel').querySelector('textarea,button')?.focus();
    };
    function show() {
      const txt = search.value.toLowerCase(),
        list = rows.filter((f) => f.path.toLowerCase().includes(txt));
      q('file-count').textContent =
        number(Math.min(limit, list.length)) +
        ' ' +
        t('von', 'of') +
        ' ' +
        number(rows.length) +
        ' ' +
        t('Einträgen angezeigt · Dateigrößen', 'entries shown · file sizes');
      const page = list.slice(0, limit);
      let last = '';
      q('file-list').innerHTML = page
        .map((f) => {
          const [, run, ...parts] = f.path.split('/');
          const root = 'proben/' + run,
            folderLabel =
              run !== last
                ? `<li class="file-root"><strong>${t('Basisordner', 'Base folder')}</strong><code>${esc(root)}/</code></li>`
                : '';
          last = run;
          const path = parts.join('/') || t('Basisordner', 'Base folder');
          return (
            folderLabel +
            `<li><code>${esc(path)}${f.type === 'directory' ? '/' : ''}</code><small>${f.type === 'directory' ? t('Ordner', 'Folder') : (f.type === 'link' ? t('Verweis · ', 'Link · ') : '') + bytes(f.bytes)}</small></li>`
          );
        })
        .join('');
      more.hidden = limit >= list.length;
    }
    search.oninput = () => {
      limit = 60;
      show();
    };
    more.onclick = () => {
      limit += 60;
      show();
    };
    show();
  }
  const form = q('discard'),
    refresh = q('repreview');
  refresh.onclick = async () => {
    const reason = form.elements.reason?.value;
    await cleanupView(repo, kind, current, runId);
    if (current() && reason && q('discard')?.elements.reason) q('discard').elements.reason.value = reason;
  };
  form.onsubmit = async (ev) => {
    ev.preventDefault();
    const button = form.querySelector('button.confirm-cleanup');
    if (!button || button.disabled) return;
    button.disabled = true;
    const reason = form.elements.reason?.value.trim() || '';
    try {
      const r = await api(action('cleanup'), 'POST', { kind, token: scan.token, reason });
      if (!current()) return;
      if (r.complete) {
        location.hash = target;
        return;
      }
      form.querySelector('[role=alert]').textContent =
        t(
          'Teilweise abgeräumt. Verbliebene Dateien erneut prüfen.',
          'Partially cleaned. Review the remaining files.',
        ) +
        ' ' +
        (r.failed || '');
      if (archive) {
        refresh.onclick = () => {
          location.hash = 'aufraeumen/' + repo.id;
        };
      }
    } catch (e) {
      if (!current()) return;
      form.querySelector('[role=alert]').textContent = e.message;
    }
    refresh.hidden = false;
  };
}
function q(id) {
  return document.getElementById(id);
}
