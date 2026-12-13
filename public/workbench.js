import { api, esc, when } from './common.js';
import { locale, localStatus, tr } from './language.js';
import { practiceComparison, rulesLabel } from './scoring.js';
import { assessmentFor } from './lifecycle.js';
import { finding } from './followup.js';
import { caseLimit, caseStatus, sampleResult } from './trial-evidence.js';
import { active, prepareTrial } from './shell.js';
import { projectHints, repositoryBrief } from './repository-brief.js';
import { decisionLabel, paused } from './need-options.js';
import { bindNeeds, needActions, needNote, signalText } from './needs.js';
import { leagueContext, reviewBadge, reviewHistory } from './reevaluation.js';
import { excerpt, latestVM, reportFields, runLimit, runResult, runTask, searchIndex, searchTerms, shortQuestion, vmFinding, vmLimit } from './trial-evidence.js';

const key = (text) => text.trim().toLocaleLowerCase(locale);
const filters = { term: '', tag: '' };

function tagsFor(repo) {
  const tags = new Map();
  for (const tag of [...(repo.insight?.tags || []), ...(repo.snapshot?.topics || [])]) {
    const label = tr(tag.trim());
    const value = key(label);
    if (value && !tags.has(value)) tags.set(value, label);
  }
  return tags;
}
function tagButtons(tags) {
  const buttons = [...tags].map(
    ([value, name]) =>
      `<button type="button" class="bench-tag" title="${esc(name)}" data-tag="${esc(value)}" aria-pressed="false" aria-label="${esc('Filter by tag' + ' · ' + name)}">${esc(name)}</button>`,
  );
  if (buttons.length <= 2) return buttons.join('');
  return (
    buttons.slice(0, 2).join('') +
    `<details class="other-tags"><summary aria-label="More tags · ${buttons.length - 2}">+${buttons.length - 2}</summary><div>${buttons.slice(2).join('')}</div></details>`
  );
}
function reportLink(run, text) {
  return `<a href="#probe/${esc(run.id)}">${text}</a>`;
}
function comparePractice(list, expanded) {
  const rows = practiceComparison(list);
  if (!rows.length) return '';
  const league = rows.find(({ repo }) => repo.leagueFinding)?.repo.leagueFinding;
  return `<details class="practice-compare" ${expanded ? 'open' : ''}>
    <summary><span>Compare · Neon Coil <small>Practice standings</small></span>
      ${rows.map((row) => `<span>${esc(row.repo.practice.name)} <b>${row.total}<small>/100</small></b></span>`).join('')}
    </summary>
    <div class="practice-body">
      <p>Both clients saw the same season points after a Dominion match.</p>
      <div class="practice-grid">${rows.map(({ repo, source, parts, total }) => `
        <section>
          <h3>${esc(repo.practice.name)} <a href="#repos/${esc(repo.id)}/score" aria-label="Explain ${esc(repo.practice.name)} score">${total}/100</a></h3>
          <small>${source.practiceReference ? 'Separate test · Points only' : 'Lab trial · Points, ranks and accounts'}</small>
          <dl>${parts.map(({ label, points, weight }) =>
            `<div><dt>${label}</dt><dd>${points} / ${weight}</dd></div>`).join('')}</dl>
          <p>${esc(repo.practice.finding)}</p>
          <details><summary>Why this score?</summary><p>${esc(repo.insight.rating.evidence)}</p></details>
          <a href="#probe/${esc(source.id)}">View ${esc(repo.practice.name)} evidence →</a>
        </section>`).join('')}</div>
      <small>${esc(rulesLabel(rows[0].repo.insight.scoring))} · Points = rating ÷ 5 × weight. Each backend was tested in one accelerated match. Load and reconnects remain open.
      Only practice results count. ${league ? `<a href="#probe/${esc(league.runId)}">Separate City League check →</a>` : ''}</small>
    </div>
  </details>`;
}

function toolPurpose(repo) {
  const vm = latestVM(repo);
  const previous = repo.history.find(run => !run.example && runTask(run));
  return (!vm?.question && (vm || previous)?.useCase?.task) || vm?.use || shortQuestion(vm?.question) || previous?.problem || runTask(previous) || repo.snapshot?.description || repo.snapshot?.readme?.purpose ||
    repo.insight?.maturity?.description || repo.snapshot?.readme?.intro || 'Purpose not documented yet';
}

function technicalFinding(history, vm) {
  const run = history.find(item => !item.example);
  if (vm) return vmFinding(vm);
  if (!run) return history.length ? 'Example only · No local trial' : 'No trial yet';
  if (active(run)) {
    if (run.environmentState === 'waiting') return run.environmentIssue === 'docker' ? 'Waiting for Docker' : 'Waiting for environment setup';
    if (run.environmentState === 'preparing') return 'Preparing test environment';
    if (run.environmentState === 'checking') return 'Checking test environment';
    return localStatus(run.status);
  }
  if (run.status === 'abgebrochen') return 'Trial interrupted';
  if (run.measurements?.length) return 'Measured separately';
  if (caseStatus(run.useCase)) return caseStatus(run.useCase);
  if (run.collectionBlocked) return 'Tests blocked · Python imports';
  if (run.environmentState === 'sources') return 'Sources reviewed · No runtime test';
  if (run.officialOutcome || run.seasonOutcome || run.practiceReference) return finding(run);
  const completed = state => ['bestanden', 'fehlgeschlagen'].includes(state);
  const checks = [];
  if (completed(run.test)) checks.push((tr(run.testScope) || 'Software test') + ' · ' + localStatus(run.test).toLowerCase());
  else if (run.environmentIssue === 'images') checks.push('Test blocked · Missing Docker image');
  else if (run.environmentIssue === 'docker') checks.push('Test blocked · Docker unavailable');
  else if (run.test) checks.push('No software test result');
  if (run.scenario) checks.push((tr(run.scenarioScope) || 'Demo') + ' · ' + (completed(run.scenario) ? localStatus(run.scenario).toLowerCase() : 'unverified'));
  return checks.join(' · ') || (run.status === 'fehlgeschlagen' ? 'Trial failed before a test result' : 'No runtime evidence');
}

function evidenceFor(repo) {
  const vm = latestVM(repo);
  const run = repo.history.find(r => !r.example);
  const status = technicalFinding(repo.history, vm);
  const check = vm ? !vm.question && vm.useCase : !run?.measurements?.length && run?.useCase;
  if (check?.task && !['planned', 'planning'].includes(check.state)) return {
    status, result:sampleResult(check) || 'See the input and output comparison.', open:caseLimit(check), automatic:true,
    tone:check.state === 'verified' ? 'positive' : 'attention',
  };
  if (vm) return {
    status, result: vm.measured || vm.finding, open: vm.next || vmLimit(vm), next: !!vm.next,
    tone: vm.decision === 'Try for this use' ? 'positive' : vm.decision === 'Avoid for this use' ? 'attention' : '',
  };
  if (!run) return { status, open: 'Setup and behavior are unverified.' };
  if (active(run)) return { status, tone:'attention', result: run.environmentState === 'waiting'
    ? 'Open the trial to resume testing.' : '' };
  if (run.collectionBlocked && !run.measurements?.length)
    return { status, tone:'attention', open:'Install the missing dependencies before testing the tool.' };
  return { status, result:runResult(run), open:runLimit(run) || repo.insight?.ratingGap,
    tone:!run.measurements?.length && (run.environmentIssue || run.test === 'fehlgeschlagen') ? 'attention' : '' };
}

function searchEntry(repo) {
  const text = searchIndex([
    repo.url, tr(repo.insight?.category), repo.insight?.summary, repo.need?.project, repo.testedNeed?.project,
    ...repo.links.flatMap(link => [link.name, link.question, link.answer]),
    repo.need?.text, repo.need?.note, repo.need?.keyword, decisionLabel(repo),
    toolPurpose(repo), evidenceFor(repo).status, repo.snapshot?.description, repo.snapshot?.language,
    repo.snapshot?.readme?.purpose, ...tagsFor(repo).keys(),
  ]);
  const reports = [
    ...repo.vmTrials.map(vm => ({href:'#vm/' + vm.id, date:vm.testedAt, text:searchIndex(reportFields(vm)), question:shortQuestion(vm.question)})),
    ...repo.history.map(run => ({href:'#probe/' + run.id, date:run.created, text:searchIndex(reportFields(run)), question:run.followupQuestion})),
  ].sort((a,b) => b.date.localeCompare(a.date));
  return {text, reports};
}

function row(repo, tags, changeSummary, hasProfile) {
  const { id, insight, history, snapshot } = repo;
  const [owner, name] = repo.url.replace('https://github.com/', '').split('/');
  const latest = history[0];
  const { source, score, scope, personal, heading: scoreHeading, leagueLink } = assessmentFor(repo);
  const running = history.find(active);
  const waiting = paused(repo);
  const vm = latestVM(repo);
  const first = !repo.vmTrial && !history.some((run) => !run.example);
  const evidence = evidenceFor(repo);
  const vmLink = vm && `<a class="bench-report" href="#vm/${esc(vm.id)}">VM report →</a>`;
  const rated = score.complete;
  const blocked = !first && !rated && !insight?.technicalRating;
  const scoreLabel = waiting && rated ? 'Past score · ' + score.label.replace('Score ', '') : score.label;
  const trialLabel = !hasProfile ? 'Set up trial' : vm ? 'Run standard trial' : first ? 'Run trial' : 'Run again';
  const trial = `<button type="button" data-trial>${trialLabel}</button>`;
  const scoreAction = (text, label = 'Explain score') =>
    `<button type="button" data-open="score" aria-expanded="false" aria-controls="score-${id}" aria-label="${esc(label + ' for ' + name + ' · ' + scoreLabel)}">${esc(text)} <span class="bench-chevron" aria-hidden="true">⌄</span></button>`;
  const primaryVM = vm && !running && !waiting;
  const primaryMeasurement = !vm && !running && !waiting && (latest?.measurements?.length || latest?.useCase?.task);
  const action = running ? reportLink(running, 'View trial →')
    : waiting ? scoreAction('Review reason', 'Review reason')
    : vm ? vmLink
    : first ? trial
    : primaryMeasurement ? reportLink(latest, 'Open report →')
    : scoreAction(rated ? score.label.replace(/^Score /, '') : blocked ? 'Why no score?' : score.label);
  const secondaryScore = running || (!waiting && (first || vm || primaryMeasurement));
  const showDecision = repo.need.mode !== 'unknown' || rated || repo.testedNeed;
  const subtitle = repo.need.mode === 'pass' ? esc(repo.need.note)
    : waiting || repo.need.mode === 'confirmed' || repo.testedNeed ? needNote(repo)
    : leagueLink || (first ? esc(repo.links[0]?.name) : '');
  const reportTitle = latest?.example ? 'Example report' : 'Latest report';
  const purpose = toolPurpose(repo);
  const bibliography = source
    ? reportLink(source, 'Open assessment report') +
      ' <small class="bench-date">' +
      esc(when(source.created)) +
      '</small>'
    : '';
  const since =
    repo.baseline && new Date(repo.baseline.created).toLocaleDateString(locale, { dateStyle: 'medium' });
  const summary = insight?.summary?.replace(/^[^·\n]{1,90} · (?:Fertig|Läuft|Braucht dich|Blockiert) · /, '');
  return `<article class="bench-row" data-pick="${esc(id)}"><div class="bench-face">
    <div class="bench-tool"><h2><button class="bench-open" type="button" data-open="info" aria-expanded="false" aria-controls="info-${id}" aria-label="${esc(name)}" aria-describedby="brief-label-${id}" title="${esc(owner + '/' + name)}"><span>${esc(name)}</span><span class="brief-label" id="brief-label-${id}">Key questions <span class="bench-chevron" aria-hidden="true">⌄</span></span></button></h2>
    <p class="bench-purpose" data-kind title="${esc(purpose)}">${esc(excerpt(purpose))}</p><div class="bench-tags">${tagButtons(tags)}</div></div>
    <div class="bench-result"><div class="bench-fact" data-tone="${evidence.tone || ''}"><strong data-technical>${esc(evidence.status)}</strong></div>
      ${evidence.result ? `<span class="bench-observed" title="${esc(evidence.result)}">${esc(excerpt(evidence.result))}</span>` : ''}
      ${evidence.open ? `<span class="bench-open-question" title="${esc(evidence.open)}"><b>${evidence.automatic ? 'Scope' : evidence.next ? 'Next check' : 'Still open'}</b> · ${esc(excerpt(evidence.open, !evidence.next && !evidence.automatic))}</span>` : ''}
      ${showDecision ? `<div class="bench-fact"><small>Decision</small> <strong data-decision>${esc(decisionLabel(repo))}</strong></div>` : ''}
      ${personal && rated && !waiting && scope ? `<span>${esc(scope)}</span>` : ''}
      ${subtitle ? `<span class="need-description">${subtitle}</span>` : ''}<div data-need-signal>${signalText(repo)}</div>
      <a class="matched-report" hidden></a>
      <span class="bench-delta" title="${since ? 'Compared with ' + esc(since) : ''}"><span data-repo="${id}">${esc(changeSummary(repo))}</span></span>
    </div>
    <div class="bench-rating${rated && personal && repo.reviewStatus === 'current' ? ' rated' : ''}">
      ${rated && !personal && !waiting ? `<small>${esc(scoreHeading)}</small>` : ''}
      ${action}${reviewBadge(repo)}
      ${repo.vmTrial && !primaryVM ? `<a class="finding-link" href="#vm/${esc(repo.vmTrial.id)}">VM report →</a>` : ''}
      ${primaryVM && !vm.checking && !vm.reviewing ? vm.deleted
        ? `<a class="finding-link" href="#vm-new/${id}">New VM trial</a>`
        : vm.state === 'ready' && vm.revision ? `<a class="finding-link" href="#vm/${esc(vm.id)}/followup">Follow up</a>` : '' : ''}
      ${secondaryScore ? `<div class="score-help">${scoreAction(rated ? score.label : evidence.automatic ? 'Personal fit' : 'Why no score?')}</div>` : ''}
      ${latest && !running && !primaryMeasurement && !(leagueLink && subtitle === leagueLink && latest.id === repo.leagueFinding.runId) ? `<a class="finding-link" href="#probe/${esc(latest.id)}">${vm ? 'Standard report' : reportTitle} →</a>` : ''}
    </div>
    <div class="bench-tools"><a href="#repo/${id}">Details</a>
      ${!running && !repo.vmTrial?.checking && !['running','deleting'].includes(repo.vmTrial?.state) ? `<a href="#verwerfen/${id}">Archive</a>` : ''}
      <button type="button" class="subtle" data-more data-open="actions" aria-expanded="false" aria-controls="actions-${id}" aria-label="Actions for ${esc(name)}">More <span class="bench-chevron" aria-hidden="true">⌄</span></button></div>
    </div>
    <p role="alert" class="error" data-trial-error hidden></p>
    <div class="bench-panel" id="actions-${id}" hidden>
      <div class="bench-extra"><a href="#vm-new/${id}">Try in a local VM</a><a href="${esc(repo.url)}" target="_blank" rel="noreferrer">${esc(owner + '/' + name)} ↗</a>
      ${!first && !waiting && !running ? trial : ''}</div>
      ${needActions(repo, true)}
    </div>
    <section class="bench-panel" id="info-${id}" hidden><div data-brief></div>
    ${
      summary
        ? `<details class="brief-assessment"><summary>${source?.example ? 'Example profile assessment' : 'Recorded assessment'}${source ? ' · ' + esc(when(source.created)) : ''}</summary><p>${esc(summary)}</p>
    ${source && source.id !== latest?.id ? reportLink(source, 'Open assessment report') : ''}</details>`
        : ''
    }
    <div class="brief-links">${latest ? reportLink(latest, 'Read latest report') : ''}<a href="#repo/${id}">Open tool details →</a></div></section>
    <section class="bench-panel" id="score-${id}" hidden><h3>${esc(vm && !rated ? 'Why no personal score?' : scoreHeading)} · ${esc(name)}</h3>
    ${waiting ? `<p><strong>${esc(decisionLabel(repo))}</strong> · ${needNote(repo)} No automatic retest.</p>` : ''}
    ${repo.need.mode === 'confirmed' ? `<p>${needNote(repo)}</p>` : ''}
    ${!personal && insight?.rating ? `<p class="need-caption">${repo.need.testedRunId === source?.id
      ? 'You confirmed the tested project need. Re-evaluate to compare it with the original score.'
      : 'This score describes the task tested in the original report. It does not establish a current need.'}</p>` : ''}${score.body}
    ${leagueContext(repo.leagueFinding)}
    ${vm && !latest ? '' : `<p>${bibliography || (latest ? reportLink(latest, 'Open trial report') : `<a href="#repo/${id}">Go to tool →</a>`)}</p>`}
    ${blocked && !waiting && !running ? trial : ''}${reviewHistory(repo)}</section></article>`;
}

export function mountWorkbench(
  root,
  list,
  current,
  changeSummary,
  projects,
  targetId,
  panel,
  render,
  changes,
  hasProfile,
) {
  if (!list.length) {
    filters.tag = '';
    filters.term = '';
    root.innerHTML = `<p>Your collection is empty.</p>`;
    return;
  }
  const back = history.state?.workbench;
  if (back) {
    filters.term = back.term;
    filters.tag = back.tag;
    history.replaceState({ ...history.state, workbench: null }, '');
  }
  const entries = new Map(list.map((repo) => [repo.id, { repo, tags: tagsFor(repo), index:searchEntry(repo) }]));
  const hint = projectHints(projects);
  function showBrief(item) {
    const brief = item.querySelector('[data-brief]');
    if (brief.parentElement.hidden) return;
    const entry = entries.get(item.dataset.pick);
    const html = repositoryBrief(entry.repo, hint);
    if (entry.brief !== html) {
      brief.innerHTML = html;
      entry.brief = html;
    }
  }
  root.innerHTML = `<div class="bench-toolbar"><input type="search" aria-label="Search tools" id="filter-tools" value="${esc(filters.term)}" placeholder="Tool or task">
    <select id="bench-filter" aria-label="Filter by tag"></select>
    <span role="status" id="bench-count"></span></div>
    ${comparePractice(list, back?.compare || location.hash === '#repos/compare')}<div class="bench-rows">${list.map((repo) => row(repo, entries.get(repo.id).tags, changeSummary, hasProfile)).join('')}</div>
    <div class="bench-empty" hidden><p>No matching tools.</p><button class="subtle" type="button" data-reset>Reset filters</button></div>`;
  root.querySelectorAll('.practice-grid details').forEach((detail, i) => { detail.open = !!back?.reasons?.[i]; });
  const search = root.querySelector('#filter-tools'),
    select = root.querySelector('#bench-filter');
  const rows = [...root.querySelectorAll('[data-pick]')];
  for (const row of rows) {
    const entry = entries.get(row.dataset.pick);
    bindNeeds(row.querySelector('[data-needs]'), entry.repo, render, async () => {
      const latest = await api('/api/repositories/' + entry.repo.id + '/updates', 'POST', { force: true });
      if (!current()) return '';
      updateRow(row.querySelector('[data-repo]'), entry, latest);
      return changes(latest);
    });
  }
  function options() {
    const tags = new Map();
    for (const entry of entries.values())
      for (const [value, name] of entry.tags) {
        if (!tags.has(value)) tags.set(value, name);
      }
    if (!tags.has(filters.tag)) filters.tag = '';
    select.innerHTML =
      `<option value="">All tags</option>` +
      [...tags]
        .sort((a, b) => a[1].localeCompare(b[1], locale))
        .map(([value, name]) => `<option value="${esc(value)}">${esc(name)}</option>`)
        .join('');
    select.value = filters.tag;
  }
  function filter() {
    const terms = searchTerms(filters.term);
    let shown = 0;
    for (const el of rows) {
      const { index, tags } = entries.get(el.dataset.pick);
      const remaining = terms.filter(term => !index.text.includes(term));
      const literal = filters.term.trim().toLowerCase();
      const match = remaining.length
        ? index.reports.find(report => remaining.every(term => report.text.includes(term)))
        : literal && index.reports.find(report => report.question?.toLowerCase().includes(literal));
      el.hidden = (filters.tag !== '' && !tags.has(filters.tag)) || (remaining.length > 0 && !match);
      const link = el.querySelector('.matched-report');
      link.hidden = !match;
      if (match) {
        link.href = match.href;
        link.textContent = 'Matched report · ' + (excerpt(match.question) || when(match.date)) + ' →';
      }
      if (!el.hidden) shown++;
      for (const button of el.querySelectorAll('[data-tag]'))
        button.setAttribute('aria-pressed', String(button.dataset.tag === filters.tag));
    }
    root.querySelector('#bench-count').textContent =
      (shown === list.length ? shown : shown + ' of ' + list.length) +
      ' ' +
      (list.length === 1 ? 'repository' : 'repositories');
    root.querySelector('#bench-count').hidden = !filters.term && !filters.tag;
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
  function remember(item, link) {
    const panels = rows.flatMap((row) => {
      const open = row.querySelector('[data-open][aria-expanded="true"]');
      const details = [...row.querySelectorAll('details')].flatMap((el, i) => el.open ? [i] : []);
      return open || details.length ? [{ id: row.dataset.pick, panel: open?.dataset.open, details }] : [];
    });
    const workbench = {
      ...filters, id: item?.dataset.pick, panels, top: scrollY,
      compare: root.querySelector('.practice-compare')?.open,
      reasons: [...root.querySelectorAll('.practice-grid details')].map((detail) => detail.open),
      href: link?.getAttribute('href'), text: link?.textContent,
    };
    history.replaceState({ ...history.state, workbench }, '');
  }
  root.addEventListener('keydown', (event) => {
    const item = event.target.closest('[data-pick]');
    if (event.key !== 'Escape' || !item) return;
    const open = item.querySelector('[data-open][aria-expanded="true"]');
    if (!open) return;
    open.click();
    open.focus();
  });
  root.addEventListener('click', async (event) => {
    const link = event.target.closest('a[href^="#"]');
    if (link && !event.metaKey && !event.ctrlKey && !event.shiftKey && !link.target)
      remember(link.closest('[data-pick]'), link);
    const button = event.target.closest('button');
    if (!button) return;
    if (button.hasAttribute('data-trial')) {
      const item = button.closest('[data-pick]');
      const { repo } = entries.get(item.dataset.pick);
      if (paused(repo)) return;
      if (!hasProfile) return prepareTrial(repo);
      const error = item.querySelector('[data-trial-error]');
      const triggers = item.querySelectorAll('[data-trial]');
      for (const trigger of triggers) trigger.disabled = true;
      error.hidden = true;
      try {
        const run = await api('/api/runs', 'POST', { interactiveEnvironment: true, url: repo.url, projectIds: [] });
        if (current()) {
          remember(item);
          location.hash = 'probe/' + run.id;
        }
      } catch (e) {
        error.textContent = e.message;
        error.hidden = false;
      } finally {
        for (const trigger of triggers) trigger.disabled = false;
      }
    } else if (button.hasAttribute('data-tag')) {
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
      showBrief(item);
      if (opening && event.isTrusted) {
        const panel = document.getElementById(button.getAttribute('aria-controls'));
        if (panel.getBoundingClientRect().top > innerHeight - 200)
          panel.scrollIntoView({ block: 'start' });
      }
    }
  });

  const previous = rows.find((row) => row.dataset.pick === back?.id && !row.hidden);
  const target = rows.find((row) => row.dataset.pick === targetId);
  if (back?.compare && !back.id) {
    const link = [...root.querySelectorAll('.practice-compare a')].find((a) => a.getAttribute('href') === back.href);
    link?.focus({ preventScroll: true });
    scrollTo(0, back.top);
  } else if (previous) {
    for (const { id, panel, details } of back.panels) {
      const row = rows.find((item) => item.dataset.pick === id);
      if (!row) continue;
      if (panel) row.querySelector(`[data-open="${panel}"]`)?.click();
      row.querySelectorAll('details').forEach((el, i) => { el.open = details.includes(i); });
    }
    const link = [...previous.querySelectorAll('a')].find((a) =>
      a.getAttribute('href') === back.href && a.textContent === back.text && a.checkVisibility());
    (link || previous.querySelector('.bench-open')).focus({ preventScroll: true });
    scrollTo(0, back.top);
  } else if (target) {
    if (target.hidden) {
      filters.tag = filters.term = select.value = search.value = '';
      filter();
    }
    const button = target.querySelector(panel === 'brief' ? '[data-open="info"]' : '[data-open="score"]');
    button.click();
    button.focus({ preventScroll: true });
    target.scrollIntoView({ block: panel === 'brief' ? 'start' : 'center' });
  }

  // Refresh only visible tools. Keep their expanded panels and the active search intact.
  const queue = [];
  let workers = 0;
  function updateRow(el, entry, latest) {
    el.closest('[data-pick]').querySelector('[data-need-signal]').innerHTML = signalText(latest);
    latest.vmTrials = entry.repo.vmTrials;
    latest.vmTrial = entry.repo.vmTrial;
    const saved = new Map(entry.repo.history.map(r => [r.id, r.measurements]));
    for (const run of latest.history) run.measurements = saved.get(run.id);
    entry.index = searchEntry(latest);
    el.textContent =
      changeSummary(latest) + (latest.error && latest.snapshot ? ' · Last refresh failed' : '');
    entry.repo = latest;
    showBrief(el.closest('[data-pick]'));
    const tags = tagsFor(latest);
    const face = el.closest('.bench-face');
    const purpose = face.querySelector('[data-kind]');
    purpose.title = toolPurpose(latest);
    purpose.textContent = excerpt(purpose.title);
    const decision = face.querySelector('[data-decision]');
    if (decision) decision.textContent = decisionLabel(latest);
    if (JSON.stringify([...tags]) !== JSON.stringify([...entry.tags])) {
      entry.tags = tags;
      face.querySelector('.bench-tags').innerHTML = tagButtons(tags);
      options();
    }
    filter();
  }
  async function drain() {
    workers++;
    try {
      while (current() && queue.length) {
        const el = queue.shift(),
          entry = entries.get(el.dataset.repo);
        try {
          const latest = await api('/api/repositories/' + entry.repo.id + '/updates', 'POST', {});
          if (!current()) return;
          updateRow(el, entry, latest);
        } catch (error) {
          if (current()) {
            el.textContent = error.message;
            entry.repo.error = true;
            showBrief(el.closest('[data-pick]'));
          }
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
