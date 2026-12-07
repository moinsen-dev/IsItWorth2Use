import { api, esc, when } from './common.js';
import { localStatus } from './language.js';
import { breakdown, rulesLabel } from './scoring.js';
import { decisionLabel } from './need-options.js';
import { leagueVerdict } from './followup.js';

const repoName = (item) => item.url.replace('https://github.com/', '');

export function reviewBadge(repo) {
  const status = repo.reviewStatus;
  if (status === 'rules') return '<small class="review-due">New scoring rules</small>';
  if (status === 'decision') return '<small class="review-due">Decision changed</small>';
  if (status === 'current') return `<small>${esc(rulesLabel(repo.insight.scoring))} · Current</small>`;
  return '';
}

function result(assessment, title) {
  const { total } = breakdown(assessment);
  const need = assessment.scoring?.need;
  const label =
    total !== null
      ? total + '/100'
      : need && need.mode !== 'confirmed'
        ? decisionLabel({ need })
        : 'No personal score';
  const detail =
    total !== null
      ? `Task fit ${assessment.rating.task}/5`
      : label === 'No personal score'
        ? ''
        : 'No personal score';
  return `<div><small>${title} · ${esc(rulesLabel(assessment.scoring))}</small>
    <strong>${esc(label)}</strong>${esc([localStatus(assessment.verdict), detail].filter(Boolean).join(' · '))}</div>`;
}

export function leagueContext(league) {
  if (!league) return '';
  const roster = league.humans === 2 && Number.isInteger(league.bots);
  const detail = [
    league.comparison ? 'Two-seat lab comparison' : '',
    roster && `${league.humans} players and ${league.bots} bots`,
    league.bots > 0 ? league.rated === false && 'No rating recorded' : leagueVerdict(league.outcome),
    league.empty && 'Both tables were empty',
  ].filter(Boolean);
  return `<p class="league-context"><b>Official City League · ${league.outcome === 'match' ? 'Verified' : 'Unverified'}</b><br>
    ${esc(detail.join(' · '))} · <a href="#probe/${esc(league.runId)}" target="_blank" rel="noopener">League report ↗</a></p>`;
}

function comparison(item, applied = false) {
  const { before, after, previousReview, sourceDate, runId, scope, reason } = item;
  const prior = breakdown(before),
    proposed = breakdown(after);
  const tech = after.technicalRating || after.rating;
  const weights = prior.criteria.map(({ label, weight }, i) => {
    const next = proposed.criteria[i].weight;
    return label + ' ' + weight + '%' + (weight === next ? '' : ' → ' + next + '%');
  });
  const same = prior.total === proposed.total && before.verdict === after.verdict;
  const changedWeights = weights.filter((value) => value.includes('→'));
  const ruleChange = changedWeights.length
    ? 'Weights changed · ' + changedWeights.join(' · ')
    : !before.scoring && prior.total !== null && proposed.total === null
      ? 'A personal score now requires a confirmed need and a test finding for that need.'
      : '';
  return `<div class="review-pair">
      ${result(before, previousReview ? 'Previous review' : 'Original report')}
      ${result(after, applied ? 'Applied' : 'Proposed')}
    </div>
    <p><b>${same ? 'Score and verdict unchanged' : 'Why it changed'}</b> · ${esc(reason)}</p>
    ${ruleChange ? `<p>${esc(ruleChange)}</p>` : ''}
    ${leagueContext(item.related)}
    <div class="review-evidence"><b>Same trial evidence</b>${tech ? ` · Reliability ${esc(tech.reliability)}/5 · Ease of setup ${esc(tech.setup)}/5` : ''}
      <div>${scope ? esc(scope) + ' · ' : ''}<a href="#probe/${esc(runId)}" target="_blank" rel="noopener">Report · ${esc(when(sourceDate))} ↗</a></div>
      <details><summary>Scoring and evidence</summary>
        <p>${esc(weights.join(' · '))}</p>
        ${after.findingQuote ? `<p><b>Trial log</b> · “${esc(after.findingQuote)}”</p>` : ''}
        ${tech?.evidence ? `<p>${esc(tech.evidence)}</p>` : ''}
      </details>
    </div>`;
}

export function reviewHistory(repo) {
  if (!repo.reviews?.length) return '';
  return `<details class="review-history"><summary>Re-evaluation history (${repo.reviews.length})</summary>
    ${repo.reviews.map((item) => `<section><strong>${esc(when(item.created))}</strong>${comparison(item, true)}</section>`).join('')}
  </details>`;
}

function card(item) {
  const name = esc(repoName(item));
  if (item.skip) return `<section class="review-skip"><b>${name}</b><p>${esc(item.skip)}</p></section>`;
  return `<section class="review-card">
    <label><input type="checkbox" checked data-select-review="${esc(item.id)}">${name}</label>
    ${comparison(item)}
  </section>`;
}

function groupedSkips(skipped, repositories) {
  const groups = new Map();
  for (const item of skipped) {
    const repo = repositories.get(item.id);
    const label = repo?.reviewStatus === 'current' ? 'Up to date'
      : repo?.insight?.example ? 'Example reports' : 'Needs evidence';
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label).push(item);
  }
  return [...groups].map(([label, group]) =>
    `<div class="review-skips"><b>${label} (${group.length})</b>${group.map(card).join('')}</div>`
  ).join('');
}

export function bindReevaluation(workbench, render, say, repositories) {
  workbench.addEventListener('click', (event) => {
    const opener = event.target.closest('[data-reevaluate]');
    if (!opener) return;
    const repositoryId = opener.dataset.reevaluate || undefined;
    const dialog = document.createElement('dialog');
    dialog.className = 'review-dialog';
    dialog.setAttribute('aria-labelledby', 'review-title');
    workbench.append(dialog);
    dialog.innerHTML = `<div class="review-heading">
      <small>Workbench · Preview</small>
      <h2 id="review-title">${repositoryId ? 'Re-evaluate' : 'Re-evaluate all'}</h2>
      <div>${repositoryId ? '' : 'All active repositories, including filtered rows. '}Original reports stay intact. No installation or retest.</div>
    </div>
    <div class="review-list" tabindex="0"></div>
    <div class="review-actions">
      <div role="alert" class="error"></div>
      <button type="button" class="subtle" data-cancel>Cancel</button>
      <button type="button" data-refresh hidden>Refresh preview</button>
      <button type="button" data-apply disabled>Apply selected</button>
    </div>`;
    const list = dialog.querySelector('.review-list');
    const apply = dialog.querySelector('[data-apply]');
    const cancel = dialog.querySelector('[data-cancel]');
    const refresh = dialog.querySelector('[data-refresh]');
    const error = dialog.querySelector('[role=alert]');
    let items = [],
      saving = false;
    dialog.oncancel = (e) => {
      if (saving) e.preventDefault();
    };
    dialog.onclose = () => dialog.remove();
    cancel.onclick = () => dialog.close();
    dialog.showModal();

    function selected() {
      const ids = new Set(
        [...list.querySelectorAll('[data-select-review]:checked')].map((el) => el.dataset.selectReview),
      );
      return items.filter((item) => ids.has(item.id)).map(({ id, token }) => ({ id, token }));
    }
    function update() {
      const count = selected().length;
      const all = list.querySelector('[data-all]');
      if (all) {
        all.checked = count === items.length;
        all.indeterminate = count > 0 && count < items.length;
      }
      apply.disabled = !count || saving || !refresh.hidden;
      apply.textContent = repositoryId ? 'Apply' : `Apply selected (${count})`;
    }
    list.onchange = (e) => {
      if (e.target.hasAttribute('data-all'))
        for (const box of list.querySelectorAll('[data-select-review]')) box.checked = e.target.checked;
      update();
    };
    function failed(e) {
      error.textContent = e.message;
      refresh.hidden = false;
      apply.hidden = true;
      refresh.focus();
    }
    async function preview() {
      list.innerHTML = '<p role="status">Comparing saved assessments…</p>';
      error.textContent = '';
      refresh.hidden = apply.hidden = true;
      cancel.textContent = 'Cancel';
      try {
        const results = await api('/api/reevaluations/preview', 'POST', { repositoryId });
        if (!dialog.open) return;
        items = results.filter((item) => item.token);
        const skipped = results.filter((item) => item.skip);
        const selectAll =
          !repositoryId && items.length
            ? `<label class="review-all"><input type="checkbox" data-all checked>Select all eligible (${items.length} of ${results.length})</label>`
            : '';
        list.innerHTML =
          selectAll +
          items.map(card).join('') +
          (repositoryId ? skipped.map(card).join('') : groupedSkips(skipped, repositories));
        list.scrollTop = 0;
        apply.hidden = !items.length;
        if (!items.length) cancel.textContent = 'Close';
        update();
        list.focus();
      } catch (e) {
        list.replaceChildren();
        failed(e);
      }
    }
    refresh.onclick = preview;
    apply.onclick = async () => {
      const selections = selected();
      if (!selections.length || saving) return;
      saving = cancel.disabled = apply.disabled = true;
      for (const box of list.querySelectorAll('input')) box.disabled = true;
      apply.textContent = 'Applying…';
      try {
        const { applied } = await api('/api/reevaluations/apply', 'POST', { selections });
        if (!workbench.isConnected) return;
        dialog.close();
        await render();
        say(
          `${applied} ${applied === 1 ? 'assessment updated' : 'assessments updated'}. Original reports kept.`,
        );
        const trigger = document.querySelector(`[data-reevaluate="${repositoryId || ''}"]`);
        (trigger?.closest('[data-pick]')?.querySelector('[data-more]') || trigger)?.focus({ preventScroll: true });
      } catch (e) {
        saving = cancel.disabled = false;
        failed(e);
      }
    };
    void preview();
  });
}
