import { esc } from './common.js';
import { caseStatus, sampleResult } from './trial-evidence.js';

export function useCaseView(check, revision) {
  if (!check) return '';
  const status = caseStatus(check);
  if (!check.task) return `<div class="use-pending" role="status"><b>${esc(status || 'Use case open')}</b>
    ${esc(check.error || check.reason || 'Reading the documented workflow and choosing two examples.')}</div>`;
  const result = check.state === 'verified' ? sampleResult(check) || 'Both outputs matched the values predicted before the trial.'
    : check.state === 'mismatch' ? 'The output differed from the prediction. Check the inputs and expected values before deciding.'
    : check.state === 'planned' ? 'The expected outputs are saved. The comparison is pending.'
    : check.error || 'The trial did not produce two comparable outputs. This use remains open.';
  const cases = ['example', 'control'].map(name => {
    const sample = check[name];
    const record = check.checks?.find(c => c.name === name);
    const label = !record ? check.state === 'planned' ? 'Pending' : 'Not run' :
      record.matched === true ? 'Matched' : record.matched === false ? 'Different' : 'Unverified';
    const value = (title, text) => `<div><dt>${title}</dt><dd><code>${esc(text)}</code></dd></div>`;
    return `<section class="use-sample"><h4>${name === 'example' ? 'Main example' : 'Control example'} <span>${label}</span></h4>
      <dl>${value(check.method.endsWith('-function') ? 'Function arguments' : 'Input', sample.input)}${value('Expected', sample.expected)}
      ${record ? value('Actual', record.actual || 'No output') : ''}</dl>
      ${record?.error ? `<pre>${esc(record.error)}</pre>` : ''}</section>`;
  }).join('');
  return `<section class="use-case" data-state="${esc(check.state)}">
    <div class="use-heading"><b>${esc(status)}</b><span>AI-selected task${revision ? ' · ' + esc(revision.slice(0,10)) : ''}</span></div>
    <h3>${esc(check.task)}</h3><p>${esc(result)}</p>
    <details${check.state === 'mismatch' ? ' open' : ''}><summary>Compare inputs and outputs</summary>
      <div class="use-samples">${cases}</div>
      <p><b>Why this task</b> · ${esc(check.reason)}</p>
      <blockquote>Documented claim · ${esc(check.quote)} <small>— ${esc(check.source)}</small></blockquote>
      <p class="use-limit">Method · ${esc([check.method, check.entry, check.symbol, check.args.join(' '), check.format === 'json' ?
        'JSON value comparison' : 'Text comparison'].filter(Boolean).join(' · '))}</p>
    </details><p class="use-limit"><b>Scope</b> · ${esc(check.limit)}</p></section>`;
}
