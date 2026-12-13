// With --maxfail, pytest may exit 1 during collection before running any test.
export function pytestCollectionBlocked(log) {
  return /ERROR collecting /.test(log) && /(?:ModuleNotFoundError|ImportError)/.test(log) &&
    !/\b\d+ (?:failed|passed|xpassed|xfailed)\b|\bFAILURES\b/.test(log);
}

// Use the same short, verbatim measurement in the report and its local summaries.
export function measuredLine(check) {
  const last = check?.output?.trim().split('\n').at(-1);
  return last && last.length <= 180 && /\b\d+\s*\/\s*\d+\b/.test(last) ? last : '';
}

export function attachTrials(space) {
  const byRepo = new Map();
  for (const vm of space.vmTrials || []) {
    if (!byRepo.has(vm.repoId)) byRepo.set(vm.repoId, []);
    byRepo.get(vm.repoId).push(vm);
  }
  for (const repo of space.repositories) {
    repo.vmTrials = byRepo.get(repo.id) || [];
    repo.vmTrial = repo.vmTrials[0];
  }
}

export function latestVM(repo) {
  const vm = repo.vmTrial;
  const run = repo.history.find(r => !r.example);
  const comparedAt = run?.measurements?.[0]?.testedAt || run?.finished || run?.created;
  return vm && (!run || (vm.testedAt || vm.created) > comparedAt) ? vm : null;
}

export function vmFinding(vm) {
  if (vm.state !== 'ready') return vm.phase;
  if (vm.checking) return 'Running follow-up';
  if (vm.reviewing) return 'Reviewing results';
  return (!vm.question && caseStatus(vm.useCase)) || vm.decision || vm.outcome || vm.phase;
}

export function caseStatus(check) {
  if (!check) return '';
  if (check.state === 'planning') return 'Choosing a use case…';
  if (check.state === 'planned') return 'Testing the use case…';
  if (check.state === 'verified') return '2/2 examples matched';
  if (check.state === 'mismatch') return 'Output mismatch · ' + check.matches + '/2 matched';
  return check.task ? 'Use case unverified' : '';
}

export function sampleResult(check) {
  const record = check?.checks?.[0];
  if (!record || record.error || !record.actual || !check.example) return '';
  if (check.state === 'verified' && check.method === 'browser') return 'Both entries were visible after the page reloaded.';
  if (check.state === 'verified' && check.example.stored) return 'Both questions retrieved the right fact first after a service restart.';
  let input = check.example.input, output = record.actual.trim();
  if (check.method?.endsWith('-function')) {
    const args = JSON.parse(input);
    if (typeof args[0] === 'string') input = args[0];
    const value = JSON.parse(output);
    if (typeof value === 'string') output = value;
  }
  if (input.length + output.length > 130) return '';
  return input.trim() + ' → ' + output;
}

export function caseLimit(check) {
  return check?.error || check?.checks?.find(c => c.error)?.error || check?.limit || check?.reason;
}

export function vmLimit(vm) {
  if (vm.state !== 'ready' || vm.checking) return '';
  if (vm.limitation) return vm.limitation;
  if (vm.outcome === 'HTTP demo responded') return 'Features still need testing.';
  if (vm.outcome === 'No functional result') return 'A functional check is still needed.';
  return vm.reviewing ? '' : 'Review the output before deciding.';
}

export function shortQuestion(question) {
  return question?.match(/^.+?\?(?=\s)/s)?.[0] || question;
}

// Keep a complete sentence for the row. Long details stay available in Key questions.
export function excerpt(text, last = false) {
  if (!text || text.length <= 158) return text;
  const parts = text.split(/(?<=[.!?])\s+/);
  const line = last ? parts.at(-1) : parts[0];
  return line.length <= 180 ? line : line.slice(0, 170).replace(/\s+\S*$/, '') + '…';
}

export function runTask(run) {
  return run?.measurements?.[0]?.subject || run?.useCase?.task || run?.followupQuestion || run?.needText || run?.problem || run?.purpose;
}

export function runResult(run) {
  return run?.measurements?.[0]?.result || run?.useCase?.task || run?.observation || run?.followupFinding;
}

export function runLimit(run) {
  const text = run?.measurements?.[0]?.limitation || caseLimit(run?.useCase) || run?.nextCheck || run?.limitation;
  return text?.replace(/^Open question:\s*/i, '');
}

// Match terms in any order, with common task vocabulary in both languages.
// Keep the original text searchable too, including names, punctuation and partial words.
const vocabulary = [
  [/\b(?:typos?|misspell\w*|tippfehler\w*|schreibfehler\w*|buchstabendreher\w*|fehlertoleran\w*|fuzzy)\b/g, 'typo'],
  [/\b(?:places?|locations?|ort(?:e|en)?|orts(?:namen?|suche)|geocod\w*)\b/g, 'place'],
  [/\b(?:suche[n]?|ortssuche|finde[n]?|finden|lookup|look up|query|queries|retriev\w*|search\w*|find)\b/g, 'search'],
  [/\b(?:ranking\w*|rangliste\w*|leaderboard\w*|standings)\b/g, 'leaderboard'],
  [/\b(?:mehrspieler|multiplayer)\b/g, 'multiplayer'],
  [/\b(?:quotas?|kontingent\w*)\b/g, 'quota'],
  [/\b(?:time|zeit|dauer|elapsed|laufzeit)\b/g, 'time'],
  [/\b(?:installer|install\w*|setup|einricht\w*)\b/g, 'setup'],
];
const normalize = text => text.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '')
  .replace(/ß/g, 'ss').replace(/[-_]+|(?<!\d)\/|\/(?!\d)/g, ' ').replace(/\s+/g, ' ').trim();

export function searchIndex(fields) {
  const raw = normalize(fields.filter(Boolean).join(' '));
  const terms = vocabulary.filter(([pattern]) => raw.match(pattern)).map(([, word]) => word);
  return [raw, ...terms].join(' ');
}

export function searchTerms(text) {
  let query = normalize(text).replace(/\btypo tol(?:erant|erance)\b/g, 'typo');
  for (const [pattern, word] of vocabulary) query = query.replace(pattern, word);
  const words = query.replace(/[?,!]/g, ' ').split(/\s+/).filter(Boolean);
  const useful = words.filter(w => !/^(?:a|for|the|of|with|does|how|can|i|in|und|fur|mit|der|die|das|ein|eine|kann|ich|wie|bei|auch)$/.test(w));
  return useful.length ? useful : words;
}

export function reportFields(run) {
  return [run.question, run.use, run.decision, run.measured, run.finding, run.limitation, run.next,
    run.useCase?.task, run.useCase?.quote, run.useCase?.limit, caseStatus(run.useCase),
    run.needText, run.followupQuestion, run.followupFinding, run.followupProject, run.problem,
    run.observation, run.proposedTask, run.purpose, run.nextCheck, run.summary, run.testScope, run.scenarioScope,
    ...(run.assessedProjects || []),
    ...(run.measurements || []).flatMap(m => [m.subject, m.criterion, m.result, m.limitation]),
    ...(run.checks || []).flatMap(f => [f.question, f.criterion, f.measured])];
}
