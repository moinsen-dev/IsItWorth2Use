import { esc } from './common.js';
import { caseStatus, sampleResult } from './trial-evidence.js';

export function useCaseView(check, revision) {
  if (!check) return '';
  const status = caseStatus(check);
  if (!check.task) return `<div class="use-pending" role="status"><b>${esc(status || 'Use case open')}</b>
    ${esc(check.error || check.reason || 'Reading the documented workflow and choosing two examples.')}</div>`;
  const browser = check.method === 'browser';
  const server = check.method === 'hindsight' || check.method === 'api';
  const comparison = browser ? 'Both entries were still visible in separate rows after reloading the page.'
    : server ? 'Both lookups started empty. After the server restarted, each question returned the right fact first. Neither question contained its answer.'
    : sampleResult(check) || 'Both outputs matched the values predicted before the trial.';
  const result = check.state === 'verified' ? comparison
    : check.state === 'mismatch' ? 'The output differed from the prediction. Check the inputs and expected values before deciding.'
    : check.state === 'planned' ? 'The expected outputs are saved. The comparison is pending.'
    : check.error || 'The trial did not produce two comparable outputs. This use remains open.';
  const cases = ['example', 'control'].map(name => {
    const sample = check[name];
    const record = check.checks?.find(c => c.name === name);
    const label = !record ? check.state === 'planned' ? 'Pending' : 'Not run' :
      record.matched === true ? 'Matched' : record.matched === false ? 'Different' : 'Unverified';
    const value = (title, text) => `<div><dt>${title}</dt><dd>${esc(text).replace(/LAB-[a-f0-9]{10}/g, '<samp>$&</samp>')}</dd></div>`;
    const question = server ? 'Question' : browser ? 'Entry' : check.method.endsWith('-function') ? 'Function arguments' : 'Input';
    const actual = server ? 'First hit after restart' : browser ? 'Visible after reload' : 'Actual';
    return `<section class="use-sample"><h4>${name === 'example' ? 'Main example' : 'Control example'} <span>${label}</span></h4>
      <dl>${server ? value(check.writes ? 'Stored fact' : 'Fact to store', sample.stored) : ''}
      ${value(question, sample.input)}${browser ? '' : value(server ? 'Expected code' : 'Expected', sample.expected)}
      ${record ? value(actual, record.actual || 'No output') : ''}</dl>
      ${record?.error ? `<pre>${esc(record.error)}</pre>` : ''}</section>`;
  }).join('');
  return `<section class="use-case" data-state="${esc(check.state)}">
    <div class="use-heading"><b>${esc(status)}</b><span>${check.method === 'hindsight' ? check.fallback ? 'Built-in memory check' : 'Memory check · AI examples' : 'AI-selected task'}${revision ? ' · ' + esc(revision.slice(0,10)) : ''}</span></div>
    ${check.runtime ? '<h2 data-service-decision hidden></h2>' : ''}
    <h3>${esc(check.task)}</h3><p>${esc(result)}</p>
    <details${check.state === 'mismatch' ? ' open' : ''}><summary>${server ? 'Compare questions and first hits' : browser ? 'Compare entries before and after reload' : 'Compare inputs and outputs'}</summary>
      <div class="use-samples">${cases}</div>
      <p><b>Why this task</b> · ${esc(check.reason)}</p>
      <blockquote>Documented claim · ${esc(check.quote)} <small>— ${esc(check.source)}</small></blockquote>
      <p class="use-limit">Method · ${esc([check.method, check.entry, check.symbol, check.args.join(' '), server ?
        'The first result must contain its own code and exclude the other code' : browser ? 'Visible text in Chromium' : check.format === 'json' ?
        'JSON value comparison' : 'Text comparison'].filter(Boolean).join(' · '))}</p>
    </details><p class="use-limit"><b>Scope</b> · ${esc(check.limit)}</p></section>`;
}
