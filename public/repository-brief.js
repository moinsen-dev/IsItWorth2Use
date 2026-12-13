import { esc, when } from './common.js';
import { locale, localStatus, number, tr } from './language.js';
import { leagueVerdict, practiceVerdict } from './followup.js';
import { projectIndex } from './project-matches.js';
import { caseStatus, latestVM, shortQuestion, vmFinding, vmLimit } from './trial-evidence.js';
import { useCaseView } from './use-case.js';

const labels = { documented: 'Documented', tested: 'Tested here', open: 'Open', proposed: 'Proposed check', recorded: 'Measured separately' };
const date = (iso) => new Date(iso).toLocaleDateString(locale, { dateStyle: 'medium' });

function answer(kind, text, href, label) {
  const source = href
    ? ` <a href="${esc(href)}"${href.startsWith('#') ? '' : ' target="_blank" rel="noopener noreferrer"'}>${esc(label)}</a>`
    : '';
  return `<p data-evidence="${kind}"><span>${labels[kind]}</span> ${esc(text)}${source}</p>`;
}
const open = (text) => answer('open', text);
const question = (title, body) => `<div><dt>${title}</dt><dd>${body}</dd></div>`;

function benefitEvidence(job, example) {
  const plan = job.assessment?.benefitPlan;
  const proposed = plan && answer('proposed', plan.task + ' ' + plan.criterion);
  if (!example && job.benefitChecks?.length) {
    return job.benefitChecks.map(check =>
      answer('recorded', check.result) +
      `<p class="benefit-limit">${esc(check.limit)}</p>
        <details><summary>Check evidence</summary><p>${esc(check.subject)} · ${esc(when(check.testedAt))}</p>
        <p>${esc(check.method)} ${esc(check.criterion)}</p>
        <code>${esc(check.command)}</code><pre>${esc(check.output)}</pre></details>`
    ).join('') + (proposed ? `<details><summary>Another way to measure it</summary>${proposed}</details>` : '');
  }
  if (job.useCase?.task)
    return answer('proposed', 'To measure time saved, repeat the same task with your current workflow. Compare correct results, hands-on time and corrections.');
  const observed = job.assessment?.benefitObservation;
  if (!example && observed?.quote) return answer('tested', observed.explanation) +
    `<blockquote>${esc(observed.quote)}</blockquote>` + (proposed || '');
  const demo = job.trial?.scenario;
  const target = demo?.scope && demo.state !== 'ungeprüft'
    ? 'Repeat “' + tr(demo.scope) + '” on one known input. Compare its output with the expected result and time the same task by hand.'
    : 'Choose one typical task and write down the expected output. Do it once manually and once with the tool. Compare correct results and hands-on time, including corrections.';
  return (proposed || answer('proposed', target)) +
    open(example ? 'Example report. A local benefit measurement is still needed.' : 'No benefit measurement recorded for this trial.');
}

export function projectHints(projects) {
  const active = projects.filter(
    (p) => !p.kajutoStatus || (p.kajutoPresent && !['Stopped', 'Frozen'].includes(p.kajutoStatus)),
  );
  const byId = new Map(active.map((p) => [p.id, p]));
  const matches = projectIndex(active);
  return (repo) => {
    const match = matches(repo).find(
      (m) =>
        m.matched.length >= 2 &&
        byId.get(m.id).name.toLowerCase() !== repo.url.split('/').pop().toLowerCase(),
    );
    if (match) return { project: byId.get(match.id), terms: match.matched.slice(0, 3) };
  };
}

function seasonFit({ practice, official }) {
  if (official?.officialOutcome === 'match')
    return answer(
      'tested',
      'Neon Coil · Ranked match and official standings',
      '#probe/' + official.id,
      'League report',
    );
  if (practice?.seasonOutcome === 'match')
    return (
      answer('tested', 'Neon Coil · Practice leaderboard', '#probe/' + practice.id, 'Practice report') +
      open('Matching official standings after a bot-free ranked match remain unverified.')
    );
  return '';
}

function projectFit(repo, hint, checks) {
  const season = seasonFit(checks);
  if (repo.report) {
    if (season) return season;
    const uses = repo.report.assessment?.projects || [];
    return uses.map((p) => open(p.name + (p.reason ? ' · ' + p.reason : ''))).join('') ||
      open('This trial established no fit with a specific project.');
  }
  if (repo.inboxMatches) {
    const matches = repo.inboxMatches.filter((m) => !(season && /^neon[ _-]?coil$/i.test(m.name)));
    return (
      season +
        matches
          .map((m) => {
            const kind = m.source === 'Linked project' ? 'documented' : 'open';
            const reason =
              m.reason?.length > 180 ? m.reason.slice(0, 180).replace(/\s+\S*$/, '') + '…' : m.reason;
            const why = m.run ? reason || 'Suggested in a report' : m.explanation;
            const report = m.run ? ` <a href="#probe/${esc(m.run)}">Read report</a>` : '';
            return `<p data-evidence="${kind}"><span>${labels[kind]}</span> <a href="#projekt/${esc(m.id)}">${esc(m.name)}</a> · ${esc(why)}${report}</p>`;
          })
          .join('') || open('No project match yet.')
    );
  }
  if (season) return season;
  const linked = repo.links?.[0];
  if (linked)
    return answer(
      'documented',
      'Linked project' + (linked.question ? ' · ' + linked.question : ''),
      '#projekt/' + linked.projectId,
      linked.name,
    );
  const suggested = repo.suggestions?.find((s) => !repo.history.some((r) => r.id === s.runId && r.example));
  if (suggested)
    return answer(
      'open',
      'Suggested in a report · ' + suggested.name,
      '#probe/' + suggested.runId,
      'See why',
    );
  const candidate = hint?.(repo);
  if (candidate)
    return answer(
      'open',
      'Shared topics · ' + candidate.terms.join(', '),
      '#projekt/' + candidate.project.id,
      candidate.project.name,
    );
  return open('No project match yet.');
}

function completedChecks(repo) {
  const runs = repo.history.filter((r) => !r.example);
  const finished = runs.filter((r) => !['checkout', 'test', 'auswertung', 'abgebrochen'].includes(r.status));
  const official = finished.find((r) =>
    ['match', 'different', 'missing', 'bots', 'unrated'].includes(r.officialOutcome),
  );
  const practice = finished.find((r) => ['match', 'different', 'missing'].includes(r.seasonOutcome));
  const checked = (state) => ['bestanden', 'fehlgeschlagen'].includes(state);
  const software = finished.find((r) => !r.officialOutcome && !r.seasonOutcome && !r.collectionBlocked && checked(r.test));
  const scenario = finished.find((r) => checked(r.scenario));
  return { runs, official, practice, software, scenario };
}

function tests(repo, { runs, official, practice, software, scenario }) {
  const result = (run, text) => repo.report ? answer('tested', text)
    : answer('tested', text, '#probe/' + run.id, 'Report · ' + date(run.created));
  const lines = [];
  const vm = repo.vmTrial;
  if (vm) {
    const tested = ['Check failed', 'HTTP demo responded', 'Use case verified', 'Output mismatch'].includes(vm.outcome) || !!vm.measured;
    const evidence = [shortQuestion(vm.question) || vm.useCase?.task, vm.measured || vm.finding || vmFinding(vm)].filter(Boolean).join(' · ');
    lines.push(answer(tested ? 'tested' : 'open', evidence, '#vm/' + vm.id, 'VM report · ' + date(vm.testedAt)));
    if (vmLimit(vm)) lines.push(open(vmLimit(vm)));
  }
  const automatic = runs.find(r => r.useCase?.task);
  if (automatic && !repo.report) {
    const check = automatic.useCase;
    lines.push(answer(['verified', 'mismatch'].includes(check.state) ? 'tested' : 'open',
      caseStatus(check) + ' · ' + check.task, '#probe/' + automatic.id, 'Report · ' + date(automatic.created)));
    lines.push(open(check.limit));
  }
  const measured = runs.find(r => r.measurements?.length);
  if (measured) {
    const check = measured.measurements[0];
    lines.push(answer('recorded', check.subject + ' · ' + check.result, '#probe/' + measured.id,
      'Report · ' + date(check.testedAt || measured.created)));
    if (check.limitation) lines.push(open(check.limitation));
  }
  if (official)
    lines.push(result(official, 'Neon Coil · City League · ' + leagueVerdict(official.officialOutcome)));
  if (practice) lines.push(result(practice, 'Neon Coil · ' + practiceVerdict(practice.seasonOutcome)));
  if (software) {
    let finding = software.practiceReference ? 'Neon Coil · Separate practice test · Points match'
      : 'Software test ' + localStatus(software.test).toLowerCase();
    if (software.command) finding += ' · ' + software.command;
    lines.push(result(software, finding));
  }
  if (scenario)
    lines.push(
      result(
        scenario,
        'Functional scenario ' +
          localStatus(scenario.scenario).toLowerCase() +
          (scenario.scenarioScope ? ' · ' + tr(scenario.scenarioScope) : ''),
      ),
    );
  if (!runs.length && !vm)
    return open(
      repo.history.length
        ? 'Example report only. No local trial yet.'
        : 'No trial yet. Setup and behavior remain unverified.',
    );
  if (runs[0]?.collectionBlocked) {
    lines.push(answer('open', 'Python imports blocked test collection. The software tests did not run.',
      repo.report ? null : '#probe/' + runs[0].id, 'Trial report'));
  } else if (repo.report?.environment?.state === 'sources') {
    lines.push(open('Source analysis only. No installation, software test or demo was run.'));
  } else if (repo.report?.trial?.state === 'ungeprüft') {
    const trial = repo.report.trial;
    const reason = trial.log?.trim().split('\n').find(Boolean)?.slice(0, 250);
    const missingImage = trial.image && reason?.includes('No such image: ' + trial.image);
    lines.push(open(missingImage
      ? 'The lab’s Docker test image was missing, so ' + (trial.command || 'the software test') + ' could not start.'
      : (trial.command ? 'Planned check: ' + trial.command + '. ' : '') +
        'No software test result.' + (reason ? ' ' + tr(reason) : '')));
  }
  if (!lines.length) lines.push(open('No completed software test or functional check recorded.'));
  if (official && official.officialOutcome !== 'match') {
    lines.push(
      open('Can two clients play a ranked match without bots and see the same official season standings?'),
    );
  } else if (!official && repo.insight?.next && !repo.insight.example) {
    lines.push(open(tr(repo.insight.next)));
  }
  return lines.join('');
}

export function inboxBrief(row, matches, synced) {
  const sample = row.content;
  const path = sample?.paths.find((p) => /(^|\/)readme(?:\.|$)/i.test(p));
  const snapshot = row.brief || row.repo?.snapshot;
  const fromSample = path && sample.intro && !snapshot?.readme;
  let readme = fromSample ? { path, intro: sample.intro } : snapshot?.readme;
  if (readme && !readme.intro && sample?.sha === snapshot?.head && sample?.intro)
    readme = { ...readme, intro: sample.intro };
  return repositoryBrief({
    ...row.repo,
    url: row.url,
    history: row.repo?.history || [],
    inboxMatches: matches,
    sample,
    loading: !!row.reading,
    error: row.briefError,
    snapshot: {
      description: row.description || snapshot?.description,
      archived: row.archived,
      stars: row.stars,
      pushed: row.pushed,
      created: snapshot?.created || row.created,
      license: row.license || snapshot?.license,
      latestRelease: snapshot?.latestRelease,
      checkedAt: synced,
      head: fromSample ? sample.sha : snapshot?.head,
      readme,
    },
  });
}

export function reportBrief(job, repo, example = false) {
  const recorded = job.maturity?.unavailable ? {} : job.maturity;
  const readme = job.readme || (job.commit && repo?.snapshot?.head === job.commit ? repo.snapshot.readme : null);
  const history = [{
    id: job.id, created: job.created, status: job.status, example: example || job.example,
    test: job.trial?.state, collectionBlocked: job.trial?.collectionBlocked, command: job.trial?.command, scenario: job.trial?.scenario?.state,
    scenarioScope: job.trial?.scenario?.scope, officialOutcome: job.trial?.official?.outcome,
    seasonOutcome: job.trial?.season?.outcome, practiceReference: job.trial?.practice?.referenceId,
  }];
  return repositoryBrief({
    url: job.url, history, report: job,
    snapshot: { ...recorded, latestRelease: recorded?.release, head: job.commit, readme },
  });
}

export function repositoryBrief(repo, hint) {
  const checks = completedChecks(repo);
  const previous = !repo.insight?.example && repo.insight?.maturity;
  const s = repo.snapshot || (previous && !previous.unavailable ? previous : {});
  const readme = s.readme;
  const owner = new URL(repo.url).pathname.split('/')[1];
  const github = (text) => answer('documented', text, repo.url, 'GitHub ↗');
  const excerpt = (text, gap) =>
    text && readme?.path && s.head
      ? answer(
          'documented',
          text,
          repo.url + '/blob/' + s.head + '/' + readme.path.split('/').map(encodeURIComponent).join('/'),
          'README ↗',
        )
      : open(gap);
  const stats = [
    s.archived && 'Archived on GitHub',
    s.created && 'Created ' + date(s.created),
    Number.isFinite(s.stars) && number(s.stars) + ' stars',
    s.pushed && 'Last push ' + date(s.pushed),
    s.latestRelease && (s.latestRelease.preview ? 'Pre-release ' : 'Release ') + s.latestRelease.tag,
  ].filter(Boolean);
  const license =
    s.license && !['NOASSERTION', 'OTHER', 'NONE'].includes(s.license)
      ? github('License · ' + s.license)
      : '';
  const costMentionsLicense = license && readme?.cost?.toLowerCase().replace(/[- ]/g, '')
    .includes(s.license.toLowerCase().replace(/[- ]/g, ''));
  const cost = (costMentionsLicense ? '' : license) +
    excerpt(readme?.cost, (license ? '' : 'License unknown. ') + 'Pricing and operating costs unverified.') +
    (repo.report?.trial?.state === 'ungeprüft' && readme?.cost ? open('Operating costs were not measured in this trial.') : '');
  const status = [
    repo.error && 'GitHub refresh failed',
    s.checkedAt &&
      (repo.inboxMatches ? 'Stars synced ' : repo.snapshot ? 'GitHub data from ' : 'Report data from ') +
        when(s.checkedAt),
    repo.loading && 'Reading README…',
    !repo.snapshot && !repo.error && 'Checking GitHub…',
    repo.snapshot && s.readme === null && 'README unavailable',
  ]
    .filter(Boolean)
    .join(' · ');
  const possibleUse =
    repo.sample?.hints?.length && repo.sample.sha
      ? answer(
          'open',
          'Possible use · ' + repo.sample.hints.join(', '),
          repo.url + '/tree/' + repo.sample.sha,
          'Sampled revision ↗',
        )
      : '';
  const description = s.description
    ? github(s.description)
    : readme?.intro
      ? excerpt(readme.intro, 'No description available.')
      : possibleUse || open('No description available.');
  const audience = s.description?.match(
    /\b(?:built|designed|intended|made) for (?:[\w-]+ ){0,4}(?:developers|engineers|agents|teams|designers|artists|creators|students|researchers|companies|studios|professionals|users)\b/i,
  )?.[0];
  const purpose = readme?.purpose || (s.description && readme?.intro !== s.description ? readme?.intro : '');
  const sourceAnswer = (item) => {
    if (!item || !s.head) return '';
    const url = repo.url + '/blob/' + s.head + '/' + item.path.split('/').map(encodeURIComponent).join('/');
    return answer('documented', item.text, url, item.path + ' ↗') +
      `<details class="brief-quote"><summary>Source excerpt</summary><blockquote>${esc(item.quote)}</blockquote></details>`;
  };
  const sourced = (key) => sourceAnswer(repo.report?.assessment?.keyQuestions?.[key]);
  const what = question('What is it?', description);
  const vm = latestVM(repo);
  const run = checks.runs.find(r => r.problem);
  const use = vm?.use && (vm.outcome === 'Use case verified' ||
    (vm.measured && vm.decision === 'Try for this use'))
    ? answer('tested', vm.use, '#vm/' + vm.id, 'VM report')
    : run ? answer('documented', run.problem, '#probe/' + run.id, 'Trial report') : '';
  const problem = question('What problem does it solve?', use || sourced('problem') ||
    (!purpose && possibleUse && description !== possibleUse ? possibleUse : excerpt(purpose, 'No clear use case found in the saved README evidence.')));
  const evidence = question('What have we actually tested?', tests(repo, checks));
  const rest = [
    question('Who’s behind it?', answer('documented', 'Repository owner · ' + owner, 'https://github.com/' + owner, 'GitHub ↗')),
    question('Who is it for?', sourced('audience') || (!readme?.audience && audience ? github(audience.trim()) : excerpt(readme?.audience, 'Intended users still need to be confirmed.'))),
    question('How does it work?', sourced('usage') || excerpt(readme?.usage, 'Setup and usage still need to be checked.')),
    question('What does it cost?', cost),
    question('How mature is it?', stats.length ? github(stats.join(' · ')) : open('Project history and activity unavailable.')),
    question('Where could we use it?', projectFit(repo, hint, checks)),
  ].join('');
  if (repo.report) {
    const install = readme?.installation;
    const doc = s.head && readme?.path && repo.url + '/blob/' + s.head + '/' + readme.path.split('/').map(encodeURIComponent).join('/');
    let setup = sourceAnswer(repo.report.assessment?.installation);
    if (doc && install) {
      const brew = install.commands?.find(command => command.startsWith('brew install '));
      if (!setup || install.instruction || brew)
        setup += answer('documented', install.instruction || (brew ? 'With Homebrew installed, run the command below.' : install.heading), doc + '#L' + install.line, 'README ↗');
      if (install.commands?.length) {
        const commands = install.commands.map(command => command.replace(/^([\w./:@= \t-]+?)\s+#\s*or:.*$/i, '$1'));
        setup += `<pre class="install-command"><code>${esc(commands.join('\n'))}</code></pre><button type="button" class="subtle copy-install" data-copy-install>Copy command${commands.length > 1 ? 's' : ''}</button><span class="copy-status" role="status"></span>`;
      }
    }
    if (!setup) setup = answer('open', 'No supported installation steps found in the saved evidence.', doc || (s.head && repo.url + '/tree/' + s.head), 'Inspect source ↗');
    const benefit = sourced('problem') || (purpose ? excerpt(purpose, '') : description);
    return `<section class="card report-brief" aria-labelledby="report-questions">
      <h2 id="report-questions">Using this tool</h2>
      ${useCaseView(repo.report.useCase, repo.report.commit)}
      <dl class="brief-questions tool-questions">
      ${question('What can I use it for?', benefit)}
      ${question('How do I install it?', setup)}
      ${question('How do we measure its value?', benefitEvidence(repo.report, repo.history[0]?.example))}
      </dl>
      <details class="other-questions"><summary>More about this repository and its tests</summary>
      <dl class="brief-questions">${what}${rest}${evidence}</dl></details></section>`;
  }
  return `<div class="brief-heading"><h3>Key questions</h3><small role="status">${esc(status)}</small></div>
    <dl class="brief-questions">${what}${problem}${evidence}${rest}</dl>`;
}
