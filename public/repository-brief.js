import { esc, when } from './common.js';
import { locale, localStatus, number, tr } from './language.js';
import { leagueVerdict, practiceVerdict } from './followup.js';
import { projectIndex } from './project-matches.js';

const labels = { documented: 'Documented', tested: 'Tested here', open: 'Open' };
const date = (iso) => new Date(iso).toLocaleDateString(locale, { dateStyle: 'medium' });

function answer(kind, text, href, label) {
  const source = href
    ? ` <a href="${esc(href)}"${href.startsWith('#') ? '' : ' target="_blank" rel="noopener noreferrer"'}>${esc(label)}</a>`
    : '';
  return `<p data-evidence="${kind}"><span>${labels[kind]}</span> ${esc(text)}${source}</p>`;
}
const open = (text) => answer('open', text);
const question = (title, body) => `<div><dt>${title}</dt><dd>${body}</dd></div>`;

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

function projectFit(repo, hint, { practice, official }) {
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
  const software = finished.find((r) => !r.officialOutcome && !r.seasonOutcome && checked(r.test));
  const scenario = finished.find((r) => checked(r.scenario));
  return { runs, official, practice, software, scenario };
}

function tests(repo, { runs, official, practice, software, scenario }) {
  const result = (run, text) => answer('tested', text, '#probe/' + run.id, 'Report · ' + date(run.created));
  const lines = [];
  if (official)
    lines.push(result(official, 'Neon Coil · City League · ' + leagueVerdict(official.officialOutcome)));
  if (practice) lines.push(result(practice, 'Neon Coil · ' + practiceVerdict(practice.seasonOutcome)));
  if (software) {
    let finding = 'Software test ' + localStatus(software.test).toLowerCase();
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
  if (!runs.length)
    return open(
      repo.history.length
        ? 'Example report only. No local trial yet.'
        : 'No trial yet. Setup and behavior remain unverified.',
    );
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
  const cost =
    license +
    excerpt(readme?.cost, (license ? '' : 'License unknown. ') + 'Pricing and operating costs unverified.');
  const status = [
    repo.error && 'GitHub refresh failed',
    s.checkedAt && (repo.snapshot ? 'GitHub data from ' : 'Report data from ') + when(s.checkedAt),
    !repo.snapshot && !repo.error && 'Checking GitHub…',
    repo.snapshot && s.readme === null && 'README unavailable',
  ]
    .filter(Boolean)
    .join(' · ');
  return `<div class="brief-heading"><h3>Key questions</h3><small>${esc(status)}</small></div>
    <dl class="brief-questions">
      ${question('What is it?', s.description ? github(s.description) : excerpt(readme?.intro, 'No description available.'))}
      ${question('Who’s behind it?', answer('documented', 'Repository owner · ' + owner, 'https://github.com/' + owner, 'GitHub ↗'))}
      ${question('What problem does it solve?', excerpt(readme?.purpose, 'No clear use case found in the README.'))}
      ${question('Who is it for?', excerpt(readme?.audience, 'Intended users still need to be confirmed.'))}
      ${question('How does it work?', excerpt(readme?.usage, 'Setup and usage still need to be checked.'))}
      ${question('What does it cost?', cost)}
      ${question('How mature is it?', stats.length ? github(stats.join(' · ')) : open('Project history and activity unavailable.'))}
      ${question('Where could we use it?', projectFit(repo, hint, checks))}
      ${question('What have we actually tested?', tests(repo, checks))}
    </dl>`;
}
