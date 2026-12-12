import test from 'node:test';
import assert from 'node:assert/strict';
import { vmSummary } from '../src/report-advisor.js';
import { repositoryBrief, inboxBrief } from '../public/repository-brief.js';
import { attachTrials, latestVM, reportFields, searchIndex, searchTerms } from '../public/trial-evidence.js';

const created = '2026-12-11T08:30:00Z';
const finished = '2026-12-11T08:50:00Z';
const url = 'https://github.com/example/locator';
const job = {
  id:'vm-id', repoId:'one', url, created, finished, state:'ready', phase:'Trial complete', steps:[],
  deleted:'2026-12-11T11:00:00Z',
  followups:[
    {key:'first', state:'complete', question:'Earlier query about Ferry Terminal', code:0, output:'2/2'},
    {key:'last', state:'complete', question:'Findet es Lindenmuseum mit Tippfehlern? Compare with exact matches.',
      code:0, command:'private-command', output:'private-log\nTypo queries: 6/6 correct first hits.',
      finished:'2026-12-11T09:40:00Z'},
  ],
};
const review = {
  state:'ready', finished, followupKey:'last',
  result:{decision:'Try for this use', use:'Find places by name.', finding:'Both names matched.',
    limitation:'Only two <places> tested.', next:'Try similar names.'},
};
const matches = (fields, query) => {
  const index = searchIndex(fields);
  return searchTerms(query).every(term => index.includes(term));
};

test('English and German task queries find saved questions, earlier checks and exact fractions', () => {
  const fields = reportFields(vmSummary(job, review));
  for (const q of ['Lindenmuseum','Tippfehler','6/6','typo-tolerant place search',
    'Fehlertolerante Ortssuche','Orte mit Tippfehlern finden','terminal ferry'])
    assert.ok(matches(fields, q), q);
  for (const q of ['private-log','private-command','7/8','unrelated','typo multiplayer'])
    assert.equal(matches(fields, q), false, q);
  assert.equal(matches(['version 6.1'], '6/6'), false);
  assert.ok(matches(['München','Multi-player'], 'multi player munchen'));
  assert.ok(matches(['Locations with misspellings'], 'Tippfehler Orte'));
});

test('only the review for the completed VM check is attributed to it, even after cleanup', () => {
  const summary = vmSummary(job, review);
  assert.equal(summary.decision, 'Try for this use');
  assert.equal(summary.measured, 'Typo queries: 6/6 correct first hits.');
  assert.doesNotMatch(JSON.stringify(summary), /private-log|private-command/);
  assert.equal(vmSummary(job, {...review, finished:created}).decision, undefined);
  assert.equal(vmSummary(job, {...review, followupKey:'first'}).decision, undefined);
  const interrupted = {...job, followups:[...job.followups, {key:'unfinished', state:'interrupted', output:'9/9'}]};
  assert.equal(vmSummary(interrupted, review).measured, summary.measured);
  assert.equal(vmSummary({...job, followups:[]}, null).outcome, 'No functional result');
});

test('questions in the workbench and star inbox show the VM evidence without a project', () => {
  const repo = {id:'one', url, history:[]};
  const other = {id:'other', url:'https://github.com/example/unrelated', history:[]};
  attachTrials({repositories:[repo, other], vmTrials:[vmSummary(job, review)]});
  assert.equal(other.vmTrial, undefined);
  for (const html of [repositoryBrief(repo), inboxBrief({url, repo}, [], created)]) {
    assert.match(html, /Tested here/);
    assert.match(html, /Lindenmuseum/);
    assert.match(html, /6\/6 correct/);
    assert.match(html, /Only two &lt;places&gt; tested/);
    assert.match(html, /#vm\/vm-id/);
    assert.doesNotMatch(html, /No trial yet/);
  }
  repo.vmTrial = vmSummary({...job, followups:[]}, null);
  assert.doesNotMatch(repositoryBrief(repo), /Tested here|No trial yet/);
  assert.match(repositoryBrief(other), /No trial yet/);
});

test('separate observations remain distinct from a failed standard test and can be found by task', () => {
  const run = {id:'two', created, status:'fertig', test:'fehlgeschlagen',
    measurements:[{testedAt:'2026-12-12T10:00:00Z',subject:'Time and quota', result:'CSV passed', limitation:'One sample'}]};
  const repo = {url, history:[run], vmTrial:vmSummary(job, review)};
  assert.equal(latestVM(repo), null);
  const html = repositoryBrief(repo);
  assert.match(html, /Measured separately/);
  assert.match(html, /Software test failed/);
  assert.match(html, /CSV passed/);
  assert.ok(matches(reportFields(run),'Zeit Kontingent'));
  assert.equal(latestVM({...repo,history:[{...run, measurements:[]}]}).id, job.id);
});
