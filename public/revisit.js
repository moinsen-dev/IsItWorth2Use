import { api, esc, when } from './common.js';
import { locale, t, tr, bytes } from './language.js';

const outcome = (value) =>
  ({
    persists: t('Grund trifft weiterhin zu', 'Reason still applies'),
    resolved: t('Im getesteten Fall behoben', 'Resolved in the tested case'),
    inconclusive: t('Mit dieser Probe offen', 'Inconclusive in this trial'),
  })[value] || t('Mit dieser Probe offen', 'Inconclusive in this trial');

function measurement(quote, explanation) {
  // Pytest prints simple numeric expected/actual comparisons in the assertion excerpt.
  const match =
    /(?:^|\s)assert (?:\((?:True|False), )?(-?\d+(?:\.\d+)?)\)? == (?:\((?:True|False), )?(-?\d+(?:\.\d+)?) ± (\d+(?:\.\d+)?)(?:\)|$)/m.exec(
      quote || '',
    );
  if (!match) return '';
  const value = (n) => new Intl.NumberFormat(locale, { maximumSignificantDigits: 16 }).format(Number(n));
  const seconds =
    /\b(?:sekunden|seconds)\b/i.test(explanation || '') &&
    /(?:sekunden|seconds| s\b)/i.test(
      (explanation || '').replace(/[,]/g, '.').split(match[1]).slice(1).join(''),
    );
  const unit = seconds ? ' s' : '';
  return `<p><b>${t('Gemessen', 'Measured')}</b> ${value(match[1])}${unit} · <b>${t('Erwartet im Test', 'Expected by the test')}</b> ${value(match[2])} ± ${value(match[3])}${unit}</p>`;
}
function decisionControls(job, repo) {
  if (!repo || job.example) return '';
  const archive = repo.archived,
    prior = job.revisit;
  const current =
    archive && (prior.decisionId ? archive.id === prior.decisionId : archive.created === prior.date);
  const choice = repo.decisions.find(
    (event) => event.runId === job.id && ['stay', 'restore'].includes(event.kind),
  )?.kind;
  const cleanup = repo.decisions.find((event) => event.runId === job.id && event.kind === 'trial-cleanup');
  const restore = t('In die Sammlung aufnehmen', 'Restore to collection'),
    stay = t('Im Archiv lassen', 'Keep archived');
  const outcome = job.assessment?.reasonCheck?.outcome;
  const restoreButton = `<button class="${outcome === 'resolved' ? '' : 'subtle'}" data-choice="restore">${restore}</button>`;
  let content;
  if (!current) {
    content = repo.archived
      ? t('Das Repo wurde inzwischen erneut archiviert.', 'This repository has since been archived again.')
      : t('Das Repo ist in deiner Sammlung.', 'The repository is in your collection.');
    content += ` <a href="#repo/${repo.id}">${t('Repository öffnen', 'Open repository')}</a>`;
  } else if (choice === 'stay') {
    content = `<p>${t('Du hast das Repo im Archiv gelassen.', 'You kept the repository archived.')}</p>
    ${cleanup?.result?.complete ? `<p role="status">${t('Prüfdateien dieser Probe abgeräumt', 'Trial files cleaned up')} · ${bytes(cleanup.result.bytes)}</p>` : `<p><a href="#pruefdateien/${job.id}">${t('Prüfdateien dieser Probe ansehen und aufräumen', 'Review and clean up this trial’s files')}</a></p>`}
    <button class="subtle" data-choice="restore" data-previous="stay">${restore}</button>`;
  } else {
    content = `<p>${t('Wenn das Repo im Archiv bleibt, kannst du anschließend die Dateien dieser Probe aufräumen.', 'If you keep it archived, you can review and clean up this trial’s files next.')}</p><div class="report-choices">${restoreButton}<button class="${outcome === 'persists' ? '' : 'subtle'}" data-choice="stay">${stay}</button></div>`;
  }
  return `<div id="report-decision" class="section"><h3>${t('Deine Entscheidung', 'Your decision')}</h3>${content}<p role="alert" class="error"></p></div>`;
}
export function bindReportDecision(job, render, current) {
  const panel = document.querySelector('#report-decision');
  if (!panel) return;
  panel.onclick = async (ev) => {
    const button = ev.target.closest('button[data-choice]');
    if (!button || button.disabled) return;
    const buttons = panel.querySelectorAll('button');
    buttons.forEach((b) => (b.disabled = true));
    try {
      await api('/api/runs/' + job.id + '/decision', 'POST', {
        choice: button.dataset.choice,
        previous: button.dataset.previous,
      });
      if (!current()) return;
      if (button.dataset.choice === 'stay') location.hash = 'pruefdateien/' + job.id;
      else await render();
    } catch (error) {
      if (current()) panel.querySelector('[role=alert]').textContent = error.message;
    } finally {
      buttons.forEach((b) => (b.disabled = false));
    }
  };
}
export function revisitReport(job, running, repo) {
  if (!job.revisit) return '';
  const prior = job.revisit,
    check = job.assessment?.reasonCheck,
    repeat = job.trial?.repeated;
  return `<section class="card section revisit-result"><h2>${t('Gilt mein damaliger Grund noch?', 'Does my original reason still apply?')}</h2>
  <blockquote>${esc(prior.reason)}</blockquote>
  <p>${t('Damals verworfen am', 'Originally discarded on')} ${esc(when(prior.date))}${prior.runId ? ` · <a href="#probe/${prior.runId}">${t('Damaliger Prüfbericht', 'Original trial report')}</a>` : ''}</p>
  <h3>${running ? t('Wiederholungsprobe läuft', 'Retest in progress') : outcome(check?.outcome)}</h3>
  ${running ? '' : `<p>${esc(check?.explanation || t('Es fehlt ein Prüfergebnis, das diesen Grund direkt beantwortet.', 'No test result directly answers this reason.'))}</p>`}
  ${check?.quote ? `${measurement(check.quote, check.explanation)}<details class="hint"><summary>${t('Beleg aus dem neuen Testprotokoll', 'Evidence from the new test log')}</summary><pre>${esc(check.quote)}</pre></details>` : ''}
  ${repeat ? `<details><summary>${t('Wiederholte Testfälle ansehen', 'View repeated test cases')}</summary><code>${esc(repeat.command)}</code><pre>${esc(repeat.log)}</pre></details>` : ''}${running ? '' : decisionControls(job, repo)}</section>`;
}
const running = (run) => ['checkout', 'test', 'auswertung'].includes(run.status);
function recentTrial(repo) {
  return repo.history.find(
    (r) => r.revisitDecisionId === repo.archived.id || r.revisitDate === repo.archived.created,
  );
}
function classify(repo) {
  const scan = repo.archiveScan?.snapshot,
    last = recentTrial(repo);
  if (last && running(last)) return 'running';
  if (!scan) return 'unknown';
  if (last?.sha === scan.head && last.reasonOutcome) return 'tested';
  const since = last?.reasonOutcome && last.reasonOutcome !== 'inconclusive' ? Date.parse(last.created) : 0;
  if (scan.evidence.some((e) => e.relevant && Date.parse(e.date) > since)) return 'recommend';
  if (scan.evidence.length) return 'changed';
  return scan.partial ? 'unknown' : 'quiet';
}
function renderCard(repo, hasProfile) {
  const decision = repo.archived,
    snapshot = repo.archiveScan?.snapshot,
    error = repo.archiveScan?.error,
    last = recentTrial(repo);
  const state = classify(repo);
  const items = snapshot?.evidence || [];
  const cutoff = last?.reasonOutcome && last.reasonOutcome !== 'inconclusive' ? Date.parse(last.created) : 0;
  const first =
    state === 'recommend' ? items.find((e) => e.relevant && Date.parse(e.date) > cutoff) : items[0];
  const active = repo.history.find(running);
  const evidence = (e) =>
    `<div class="change-source"><small>${e.kind === 'release' ? t('Veröffentlichung', 'Release') : 'Commit'} · ${esc(when(e.date))}</small><a target="_blank" rel="noreferrer" href="${esc(e.url)}">${esc(e.title)}&nbsp;↗</a>${e.excerpt ? `<p>${esc(e.excerpt)}</p>` : ''}</div>`;
  return `<article class="revisit-card"><h3><a href="#repo/${repo.id}">${esc(repo.url.slice('https://github.com/'.length))}</a></h3>
   <small>${t('Verworfen am', 'Discarded on')} ${esc(when(decision.created))}</small><blockquote>${esc(decision.reason)}</blockquote>
   ${first ? evidence(first) : ''}
   ${state === 'recommend' ? `<p>${t('Passende Begriffe aus deinem Grund', 'Related terms from your reason')} · ${esc(first.matched.join(', '))}</p>` : ''}
   ${
     items.length > 1
       ? `<details data-group="sources-${repo.id}"><summary>${t('Weitere Änderungen', 'More changes')} (${items.length - 1})</summary>${items
           .filter((e) => e !== first)
           .map(evidence)
           .join('')}</details>`
       : ''
   }
   ${snapshot?.partial ? `<small>${t('Auszug aus der GitHub-Historie.', 'Showing part of the GitHub history.')}</small>` : ''}
   ${error ? `<p class="error">${esc(tr(error.message))}${snapshot ? ' · ' + t('Letzter erfolgreicher Abruf', 'Last successful check') + ' ' + esc(when(snapshot.checkedAt)) : ''}</p>` : ''}
   ${last && !running(last) ? `<p><a href="#probe/${last.id}">${t('Letzte Wiederholungsprobe', 'Latest retest')} · ${outcome(last.reasonOutcome)}</a></p>` : ''}
   <div class="revisit-actions">${active ? `<a href="#probe/${active.id}">${t('Laufende Probe öffnen', 'Open running trial')}</a>` : hasProfile ? `<button data-retest="${decision.id}" class="${state === 'recommend' ? '' : 'subtle'}">${t('Grund erneut testen', 'Retest reason')}</button>` : `<a href="#profil/${repo.id}/wiedervorlage">${t('Prüfprofil für die Probe einrichten', 'Set up a profile to run the trial')}</a>`}</div><p role="alert" class="error"></p>
   </article>`;
}
export function archiveDashboard(repositories, hasProfile, current) {
  const panel = document.querySelector('#revisits');
  const repos = new Map(repositories.filter((r) => r.archived).map((r) => [r.id, r]));
  panel.innerHTML = `<div class="revisit-header"><h2>${t('Verworfene Repos erneut prüfen', 'Revisit discarded repositories')}</h2>${repos.size ? `<button id="review-refresh" class="subtle">${t('Änderungen abrufen', 'Check for changes')}</button>` : ''}</div>`;
  if (!repos.size) {
    panel.insertAdjacentHTML(
      'beforeend',
      `<p>${t('Dein Archiv ist leer. Sobald du ein Werkzeug verwirfst, kannst du hier Änderungen seit deiner Entscheidung sehen.', 'Your archive is empty. Once you discard a tool, changes since that decision appear here.')}</p>`,
    );
    return;
  }
  panel.insertAdjacentHTML('beforeend', '<small role="status"></small><div class="revisit-list"></div>');
  const list = panel.querySelector('.revisit-list'),
    status = panel.querySelector('[role=status]'),
    refresh = panel.querySelector('button');
  function show() {
    // Leave open disclosures and keyboard focus intact while other repositories finish loading.
    const expanded = new Set([...list.querySelectorAll('details[open]')].map((el) => el.dataset.group));
    const active = document.activeElement;
    const target = active?.dataset?.retest || active?.closest('details')?.dataset.group;
    const href = active?.getAttribute('href');
    const groups = Map.groupBy([...repos.values()], classify);
    const labels = {
      recommend: t('Diese Änderungen könnten deinen Grund betreffen', 'Changes that may address your reason'),
      changed: t('Weitere Änderungen ohne erkannten Bezug', 'Other changes with no identified link'),
      running: t('Laufende Wiederholungsproben', 'Retests in progress'),
      tested: t('Diesen Stand bereits geprüft', 'Already retested at this revision'),
      quiet: t('Keine neueren Änderungen im Abruf', 'No newer changes found'),
      unknown: t('Vergleich noch offen', 'Comparison pending'),
    };
    list.innerHTML = Object.entries(labels)
      .map(([key, label]) => {
        const group = groups.get(key);
        if (!group?.length) return '';
        group.sort((a, b) => {
          const aTime = a.archiveScan?.snapshot?.evidence[0]?.date || a.archived.created;
          const bTime = b.archiveScan?.snapshot?.evidence[0]?.date || b.archived.created;
          return bTime.localeCompare(aTime);
        });
        const cards = group.map((r) => renderCard(r, hasProfile)).join('');
        return key === 'recommend'
          ? `<h3 class="revisit-group">${label}</h3>${cards}`
          : `<details class="revisit-group" data-group="${key}"><summary>${label}&nbsp;(${group.length})</summary>${cards}</details>`;
      })
      .join('');
    for (const el of list.querySelectorAll('details')) el.open = expanded.has(el.dataset.group);
    if (target || href) {
      const match = [...list.querySelectorAll('button,a,summary')].find((el) =>
        href
          ? el.getAttribute('href') === href
          : el.dataset.retest === target || el.parentElement?.dataset.group === target,
      );
      if (!active?.isConnected) match?.focus({ preventScroll: true });
    }
  }
  let starting = false;
  list.onclick = async (ev) => {
    const button = ev.target.closest('button[data-retest]');
    if (!button || starting) return;
    const repo = [...repos.values()].find((r) => r.archived.id === button.dataset.retest);
    starting = true;
    button.disabled = true;
    try {
      const job = await api('/api/runs', 'POST', { url: repo.url, locale, decisionId: repo.archived.id });
      if (current()) location.hash = 'probe/' + job.id;
    } catch (e) {
      if (current()) button.closest('article').querySelector('[role=alert]').textContent = e.message;
    } finally {
      button.disabled = false;
      starting = false;
    }
  };
  async function load(force) {
    refresh.disabled = true;
    status.textContent = t('GitHub-Änderungen werden abgerufen …', 'Checking GitHub for changes …');
    const queue = [...repos.values()]
      .filter((r) => {
        if (force) return true;
        const cached = r.archiveScan;
        const stamp = cached?.error?.at || cached?.snapshot?.checkedAt;
        return !stamp || Date.now() - Date.parse(stamp) >= (cached?.error ? 60_000 : 15 * 60_000);
      })
      .map((r) => r.id);
    async function worker() {
      while (queue.length && current()) {
        const id = queue.shift(),
          old = repos.get(id);
        try {
          const updated = await api('/api/repositories/' + id + '/archive-updates', 'POST', { force });
          if (updated.archived) repos.set(id, updated);
          else repos.delete(id);
        } catch (e) {
          old.archiveScan = { ...old.archiveScan, error: { message: e.message } };
        }
        if (current() && !starting) show();
      }
    }
    await Promise.all([worker(), worker()]);
    if (!current()) return;
    const failed = [...repos.values()].filter((r) => r.archiveScan?.error).length;
    const newest = [...repos.values()]
      .map((r) => r.archiveScan?.snapshot?.checkedAt)
      .filter(Boolean)
      .sort()
      .at(-1);
    status.textContent = failed
      ? t(
          'Abruf fehlgeschlagen bei ' + failed + ' von ' + repos.size + ' Repos.',
          'Unable to refresh ' + failed + ' of ' + repos.size + ' repositories.',
        )
      : newest
        ? t('GitHub-Stand vom ', 'GitHub data as of ') + when(newest)
        : t('Kein archiviertes Werkzeug.', 'No archived tools.');
    refresh.disabled = false;
  }
  refresh.onclick = () => load(true);
  show();
  void load(false);
}
