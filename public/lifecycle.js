import { api, esc, when } from './common.js';
import { currentAssessment, watches } from './need-options.js';
import { signalText } from './needs.js';
import { number, bytes, localStatus } from './language.js';
import { breakdown, rulesLabel } from './scoring.js';
import { reviewHistory } from './reevaluation.js';
import { latestVM, runLimit, runResult, runTask, shortQuestion, vmFinding, vmLimit } from './trial-evidence.js';
const main = document.querySelector('#main');
const name = (r) => r.url.replace('https://github.com/', '');
const link = (r) => `<a href="#repo/${r.id}">${esc(name(r))}</a>`;
const tested = (run) =>
  [
    run?.test && 'Software test' + ' ' + localStatus(run.test),
    run?.scenario && 'Functional trial' + ' ' + localStatus(run.scenario),
    localStatus(run?.verdict),
  ]
    .filter(Boolean)
    .join(' · ');
const url = (id, action) => '/api/repositories/' + id + '/' + action;
export function scoreInfo(assessment, run, vm) {
  const rating = assessment?.rating;
  const { criteria, total } = breakdown(assessment);
  const complete = total !== null;
  const example = run?.example || assessment?.example;
  let label, reason;
  if (complete) {
    label = (example ? 'Example score' : 'Score') + ' ' + total + '/100';
    reason = rating.evidence;
  } else if (vm && !assessment && !run) {
    label = 'Why no personal score?';
    reason = 'VM trials record findings separately. A personal score requires a standard trial with a confirmed task and evidence for each criterion.';
  } else if (example) {
    label = 'Unscored example';
    reason = 'This imported example has no score. Run your own trial to assess the tool for your profile.';
  } else if (!assessment) {
    label = 'Not scored yet';
    reason = !run
      ? 'This tool has no trials yet.'
      : 'No trial report has provided a personal assessment yet.';
  } else {
    label = assessment.technicalRating ? 'Technical findings' : 'Missing scores';
    const tested = [run?.test ?? run?.trial?.state, run?.scenario ?? run?.trial?.scenario?.state].some(
      (state) => ['bestanden', 'fehlgeschlagen'].includes(state),
    );
    reason = !tested
      ? 'This report records no completed software test or functional trial with a result.'
      : assessment.ratingGap ||
        'The report does not include all three evidence-backed scores. The missing observation was not recorded.';
  }
  const parts = complete
    ? `<dl class="score-parts">${criteria.map(({ key, label, weight }) => `<div><dt>${label} · Weight ${weight} %</dt><dd>${rating[key]}/5 · ${(rating[key] * weight) / 5} points</dd></div>`).join('')}</dl>`
    : `<p class="score-weights"><b>Weights</b> · ${criteria.map(({ label, weight }) => label + ' ' + weight + ' %').join(' · ')}</p>`;
  return {
    label,
    complete,
    body: (assessment ? `<small>${esc(rulesLabel(assessment.scoring))}</small>` : '') + `<p>${esc(reason)}</p>`+(assessment?.technicalRating ?
      `<p>Reliability · ${esc(assessment.technicalRating.reliability)}/5 · Ease of setup · ${esc(assessment.technicalRating.setup)}/5</p><p>${esc(assessment.technicalRating.evidence)}</p>` :
      `${parts}<small>Each criterion is rated from 0 to 5. The weighted total is worth up to 100 points.</small>`),
  };
}
// A later follow-up can verify a different question without replacing the scored trial.
export function assessmentFor(repo) {
  const source = repo.history.find((run) => run.id === repo.insight?.runId);
  const personal = currentAssessment(repo);
  const score = scoreInfo(repo.insight, source || repo.history[0], repo.vmTrial);
  const scope = source?.seasonOutcome || source?.followupKind === 'neon-season' || source?.practiceReference
    ? 'Neon Coil · Practice'
    : source?.example ? 'Example profile'
      : personal ? repo.need.project || 'Personal score' : 'Trial evidence';
  const heading = !personal && score.complete && !source?.example
    ? (scope === 'Trial evidence' ? 'Past trial' : 'Past trial · ' + scope)
    : scope;
  const league = repo.leagueFinding;
  const leagueLink = league
    ? `<a href="#probe/${esc(league.runId)}">City League · ${league.outcome === 'match' ? 'Verified' : 'Unverified'}</a>`
    : '';
  return { source, personal, score, scope, heading, leagueLink };
}

export function assessmentLinks(repo) {
  const { score, heading, leagueLink } = assessmentFor(repo);
  const rating = score.complete && !repo.archived
    ? `<a href="#repos/${repo.id}/score">${esc(heading)} · ${esc(score.label)} →</a>`
    : '';
  return [rating, leagueLink].filter(Boolean).join('<br>');
}

export function ratingDetails(assessment, run, vm) {
  const score = scoreInfo(assessment, run, vm);
  return `<details class="score-details"><summary>${score.label}</summary>${score.body}</details>`;
}
function receipt(event) {
  if (event.result?.keptFiles) return 'Archived without deleting trial files.';
  if (['stay', 'restore'].includes(event.kind)) return '';
  if (event.kind === 'keep') return 'Kept in the collection.';
  if (event.busy) return 'Cleanup in progress.';
  if (!event.result?.complete) return 'Cleanup incomplete. Review the remaining files again.';
  if (!event.result.removed) return 'There were no local trial files to remove.';
  return 'Allocation of removed entries' + ' · ' + bytes(event.result.bytes);
}
function savedEvidence(repo) {
  const vm = latestVM(repo);
  const run = repo.history.find(r => !r.example);
  if (!vm && !runResult(run)) return '';
  const question = vm ? shortQuestion(vm.question) || vm.use : runTask(run);
  const result = vm ? vm.measured || vm.finding : runResult(run);
  const limit = vm ? vmLimit(vm) : runLimit(run);
  const href = vm ? '#vm/' + vm.id : '#probe/' + run.id;
  return `<div class="saved-evidence">
    <h3>${esc(vm ? vmFinding(vm) : run.measurements?.length ? 'Measured separately' : 'Trial finding')}</h3>
    ${question ? `<p>${esc(question)}</p>` : ''}
    ${result ? `<p><b>Result</b> ${esc(result)}</p>` : ''}
    ${limit ? `<p><b>Open</b> ${esc(limit)}</p>` : ''}
    <a href="${esc(href)}">${vm ? 'VM report' : 'Trial report'} →</a>
  </div>`;
}

function archivedEvidence(repo, run) {
  if (run) return `<a href="#probe/${run.id}">Trial report · ${esc(tested(run) || localStatus(run.status))}</a>`;
  const vm = repo.vmTrials?.find(job => job.created <= repo.archived.created);
  return vm ? `<a href="#vm/${esc(vm.id)}">VM report · ${esc(vmFinding(vm))}</a>` : 'Archived without a trial';
}

export function decisionPanel(repo) {
  const e = repo.archived,
    events = repo.decisions || [],
    active = repo.history.some((r) => ['checkout', 'test', 'auswertung'].includes(r.status));
  const kept = ['keep', 'restore'].includes(
    events.find((v) => ['keep', 'archive', 'restore'].includes(v.kind))?.kind,
  );
  const run = e && repo.history.find((r) => r.id === e.runId);
  const { source, scope, leagueLink } = assessmentFor(repo);
  return `<section class="card decision section"><h2>${e ? 'Previously discarded' : 'Decision'}</h2>
 ${e ? `<small>Archived on ${esc(when(e.created))}</small><p class="archive-reason"><b>Reason · </b>${esc(e.reason)}</p><p>${archivedEvidence(repo, run)}</p><small>${esc(receipt(e))}</small>` : ''}
 ${savedEvidence(repo)}
 ${repo.archived?.result?.rule ? `<p>Reconsider · ${esc(watches[repo.need.condition])}</p>${signalText(repo)}` : ''}
 ${repo.insight?.rating && !currentAssessment(repo) ? '<small>Original trial score · Historical evidence only</small>' : ''}
 ${source ? `<small><a href="#probe/${source.id}">${esc(scope)} · Assessment report</a></small>` : ''}
 ${ratingDetails(repo.insight, source || repo.history[0], repo.vmTrial)}
 ${leagueLink}
 ${reviewHistory(repo)}
 <div class="decision-actions">${e ? `<button id="restore" class="subtle">Restore to collection</button>` : kept ? `<strong>Decision: keep</strong>` : `<button id="keep">Keep in collection</button>`}
 ${active ? 'A trial is running. File preview will be available when it finishes.' : `<a href="#${e ? 'aufraeumen' : 'verwerfen'}/${repo.id}">${e ? 'Review remaining trial files' : 'Preview files before discarding …'}</a>`}</div><p id="decision-error" role="alert" class="error"></p>
 ${events.length ? `<details><summary>Decision history</summary><ul>${events.map((v) => `<li><strong>${esc(when(v.created))}</strong> · ${v.kind === 'archive' ? esc(v.reason) : v.kind === 'keep' ? 'Kept' : v.kind === 'stay' ? 'Kept archived' : v.kind === 'restore' ? 'Restored to collection' : v.kind === 'trial-cleanup' ? 'Files from this trial' : 'Storage cleanup'}${receipt(v) ? ' · ' + esc(receipt(v)) : ''}${v.result?.volumeDelta != null ? ' · ' + 'Change in free space on the volume during cleanup' + ' ' + (v.result.volumeDelta < 0 ? '−' : '+') + bytes(Math.abs(v.result.volumeDelta)) : ''}${v.runId ? ` · <a href="#probe/${v.runId}">Trial report</a>` : ''}${v.restored ? ' · ' + 'Restored to collection' + ' ' + esc(when(v.restored)) : ''}</li>`).join('')}</ul></details>` : ''}</section>`;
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
  main.innerHTML = `<h1>Archive</h1><p class="lede">Discarded tools with your decision and the original trial result.</p>${
    list
      .map((r) => {
        const run = r.history.find((j) => j.id === r.archived.runId);
        return `<article class="card archive-card"><small>Archived on ${esc(when(r.archived.created))}</small><h2>${link(r)}</h2><p class="archive-reason"><b>Reason · </b>${esc(r.archived.reason)}</p><p>${archivedEvidence(r, run)}</p><small>${esc(receipt(r.archived))}</small></article>`;
      })
      .join('') ||
    `<p class="card">Your archive is empty. Open a repository to review its files and record a reason for discarding it. The workbench will flag relevant changes.</p><a href="#repos">Go to workbench →</a>`
  }`;
}
export async function storageView(repos, current) {
  main.innerHTML = `<h1>Lab storage</h1><p class="lede">Review local trial files and choose what to clean up.</p><section class="card"><small>Total estimated reclaimable space</small><h2 id="storage-total">…</h2>${repos.length ? repos.map((r) => `<article class="storage-row"><div><h3>${link(r)}</h3><small>${r.archived ? 'Archived' : 'In collection'}</small></div><div data-space="${r.id}">Measuring …</div></article>`).join('') : 'No saved tools yet.'}</section>`;
  let total = 0,
    unreadable = 0;
  try {
    const vms = await api('/api/vms/storage');
    if (!current()) return;
    if (vms.length) {
      main.querySelector('.card').insertAdjacentHTML('beforeend', vms.map(vm =>
        `<article class="storage-row"><div><h3>${esc(vm.url.slice('https://github.com/'.length))}</h3><small>VM disk and instance files</small></div><div>${bytes(vm.bytes)} · <a href="#vm/${vm.id}">Review VM cleanup →</a></div></article>`).join(''));
      total += vms.reduce((sum, vm) => sum + vm.bytes, 0);
    }
  } catch (error) {
    if (!current()) return;
    unreadable++;
    main.querySelector('.card').insertAdjacentHTML('beforeend', `<p>VM storage unavailable · ${esc(error.message)}</p>`);
  }
  for (const r of repos) {
    if (!current()) return;
    const el = main.querySelector('[data-space="' + r.id + '"]');
    try {
      const p = await api(url(r.id, 'storage'), 'POST', {});
      total += p.bytes;
      el.innerHTML = p.count
        ? `<span>${bytes(p.bytes)} · ${number(p.count)} files and folders</span> <a href="#aufraeumen/${r.id}">Preview cleanup →</a>`
        : '0 B · No local trial files';
    } catch (e) {
      unreadable++;
      el.textContent = e.message;
    }
  }
  if (current()) q('storage-total').textContent = bytes(total) + (unreadable ? ' · ' + 'Partial total' : '');
}
export async function cleanupView(repo, kind, current, runId) {
  const archive = kind === 'archive',
    target = runId ? 'probe/' + runId : 'repo/' + repo.id,
    backLabel = runId ? 'Back to trial report' : 'Back to tool',
    back = `<a class="back" href="#${target}">← ${runId ? backLabel : esc(name(repo))}</a>`,
    action = (verb) =>
      runId ? '/api/runs/' + runId + '/' + verb : url(repo.id, verb === 'cleanup' ? 'discard' : verb);
  main.innerHTML =
    back +
    `<h1>File preview</h1><p aria-live="polite">Reading trial files and measuring allocated blocks …</p>`;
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
  const vm = !runId && repo.vmTrials?.find(job => !job.deleted);
  main.innerHTML =
    back +
    `<h1>${archive ? 'Discard tool' : runId ? 'Clean up this trial' : 'Clean up trial files'}</h1>
 <p class="lede">Trial files for <strong>${esc(name(repo))}</strong>${runId ? ' · ' + esc(when(repo.history.find((r) => r.id === runId).created)) : ''}</p>${runId ? `<p class="scope-hint">The repository stays archived. Only files from this retest are listed.</p>` : ''}<div class="grid cleanup-grid"><section class="card"><p class="metadata">Estimated reclaimable lab storage</p><h2 class="storage-total">${bytes(scan.bytes)}</h2>
 <p>${number(files)} files or links · ${number(rows.length - files)} folders</p><small>The estimate counts allocated blocks. Snapshots and filesystem clones can reduce actual free space.</small>
 ${rows.length ? `<button id="to-confirm" type="button" class="subtle jump-confirm">${runId ? 'Review deletion ↓' : 'Jump to decision ↓'}</button><label class="section">Search file list<input type="search" id="file-search"></label><p class="metadata" id="file-count"></p><ul class="file-list" id="file-list"></ul><button class="subtle" id="more-files">Show more</button>` : `<p class="section">${runId ? 'This trial has no remaining local files.' : 'There are no local trial files for this repository.'}</p>`}
 </section><aside id="confirm-panel" class="card aside"><h2>${archive ? 'Move to archive' : 'Confirm cleanup'}</h2><p>Trial reports, project links and decisions stay saved. Shared caches, Docker images and other projects are excluded.</p>
 ${vm ? `<p>This keeps the local VM. <a href="#vm/${esc(vm.id)}">Review VM cleanup separately →</a></p>` : ''}
 <form id="discard" class="section">${archive ? `<label>Why are you discarding this tool? (required)<textarea name="reason" required maxlength="800"></textarea></label>` : ''}
 ${rows.length ? `<p class="cleanup-scope">To be deleted · <strong>${number(rows.length)} entries in total</strong></p>` : ''}
 ${archive || rows.length ? `<button class="confirm-cleanup">${archive ? (rows.length ? 'Archive and delete trial files' : 'Archive with reason') : 'Delete trial files'}</button>` : ''}
 <a href="#${target}">${backLabel}</a><p role="alert" class="error"></p><button hidden id="repreview" type="button" class="subtle">Refresh file preview</button></form></aside></div>`;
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
        'of' +
        ' ' +
        number(rows.length) +
        ' ' +
        'entries shown · file sizes';
      const page = list.slice(0, limit);
      let last = '';
      q('file-list').innerHTML = page
        .map((f) => {
          const [, run, ...parts] = f.path.split('/');
          const root = 'proben/' + run,
            folderLabel =
              run !== last
                ? `<li class="file-root"><strong>Base folder</strong><code>${esc(root)}/</code></li>`
                : '';
          last = run;
          const path = parts.join('/') || 'Base folder';
          return (
            folderLabel +
            `<li><code>${esc(path)}${f.type === 'directory' ? '/' : ''}</code><small>${f.type === 'directory' ? 'Folder' : (f.type === 'link' ? 'Link · ' : '') + bytes(f.bytes)}</small></li>`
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
        'Partially cleaned. Review the remaining files.' + ' ' + (r.failed || '');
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
