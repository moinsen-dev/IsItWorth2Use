import { esc } from './common.js';
import { locale, tr, number } from './language.js';

const date = (value) =>
  value ? new Date(value).toLocaleDateString(locale, { dateStyle: 'medium', timeZone: 'UTC' }) : '—';
const metric = (label, value) => `<div><dt>${label}</dt><dd>${value}</dd></div>`;
export const technicalText = (value) => esc(value).replace(/`([^`\n]+)`/g, '<code>$1</code>');
export function reviewHighlights(job) {
  if (!job.engineering) return '';
  const trial = job.trial,
    d = job.engineering.dependencies;
  const risks =
    d.status === 'checked'
      ? 'OSV matches' + ' · ' + d.findings.length + ' / ' + d.checked + ' ' + 'package versions checked'
      : 'OSV lookup pending';
  return `<div class="review-highlights"><p><b>Test scope</b> · ${esc(tr(trial?.scope) || '—')}</p><p><b>Security</b> · ${esc(risks)}</p></div>`;
}
const labels = {
  privileged: 'Privileged container',
  'host-network': 'Host networking',
  'docker-socket': 'Docker socket mounted',
  'published-port': 'Port published without a loopback binding',
};
export function maintenance(m, url) {
  if (!m) return '';
  const access = m.access;
  const quota = Number.isSafeInteger(access?.remaining) && Number.isSafeInteger(access?.limit)
    ? ' · ' + number(access.remaining) + ' of ' + number(access.limit) + ' REST requests left at last check'
    : '';
  const method = access?.mode === 'connected' ? 'Connected GitHub account' : 'Anonymous GitHub access';
  const warning = m.reason && !m.unavailable ? `<p>Some GitHub data is missing. ${esc(m.reason)}</p>` : '';
  const source = `${warning}<small><a href="${esc(url)}" target="_blank" rel="noreferrer">Repository on GitHub ↗</a> · As of ${date(m.checkedAt)}${access ? '<br>' + method + quota : ''}</small>`;
  if (m.unavailable)
    return `<section class="card section"><h2>Project maintenance</h2><p>${esc(m.reason || 'GitHub data was unavailable for this trial.')}</p>${source}
      ${access ? '<p><a href="#profil/github">Check GitHub connection →</a></p>' : ''}</section>`;
  const created = new Date(m.created),
    checked = new Date(m.checkedAt);
  const months =
    (checked.getUTCFullYear() - created.getUTCFullYear()) * 12 +
    checked.getUTCMonth() -
    created.getUTCMonth() -
    (checked.getUTCDate() < created.getUTCDate() ? 1 : 0);
  const age =
    months >= 12
      ? new Intl.NumberFormat(locale, { style: 'unit', unit: 'year', unitDisplay: 'long' }).format(
          Math.floor(months / 12),
        )
      : months >= 1
        ? new Intl.NumberFormat(locale, { style: 'unit', unit: 'month', unitDisplay: 'long' }).format(months)
        : null;
  const release = m.release
    ? `<a href="${esc(m.release.url)}" target="_blank" rel="noreferrer">${esc(m.release.tag)}</a> · ${date(m.release.published)}`
    : m.releaseAvailable
      ? 'No stable release in this sample'
      : '—';
  return `<section class="card section"><h2>Project maintenance</h2>
  <dl class="health-grid">${metric('Repository created', date(m.created) + (age ? ' <small>(' + esc(age) + ')</small>' : ''))}${metric('GitHub stars', m.stars == null ? '—' : number(m.stars))}${metric('Last push', date(m.pushed))}${metric('Commits in 90 days', m.commits90 == null ? '—' : (m.commitsPartial ? '≥ ' : '') + number(m.commits90))}${metric('Stable release', release)}${metric('GitHub status', m.archived ? 'Archived' : 'Unarchived')}</dl>${source}</section>`;
}
export function engineeringReport(job) {
  const e = job.engineering,
    analysis = job.assessment?.engineeringReview,
    m = job.maturity;
  if (!e) return '';
  const paths = (items) => items.map((path) => `<code>${esc(path)}</code>`).join(' · ');
  const list = (items) =>
    items.length ? `<ul>${items.map((html) => `<li>${html}</li>`).join('')}</ul>` : '';
  const file = (path, line) =>
    `<a target="_blank" rel="noreferrer" href="${esc(job.url)}/blob/${esc(job.commit)}/${path.split('/').map(encodeURIComponent).join('/')}${line ? '#L' + line : ''}"><code>${esc(path)}${line ? ' · L' + line : ''}</code></a>`;
  const d = e.dependencies,
    findings = d.findings || [],
    adv = m?.advisories;
  const coverage =
    d.status === 'checked'
      ? `OSV checked ${d.checked} of ${d.total} recorded package versions. ${findings.length} matches.`
      : d.status === 'unavailable'
        ? 'OSV lookup unavailable.'
        : 'No supported package versions found.';
  const advisory = Array.isArray(adv)
    ? 'Published GitHub security advisories' + ' · ' + (m.advisoriesPartial ? '≥ ' : '') + adv.length
    : 'GitHub security advisories unavailable.';
  return `<section class="card section engineering"><h2>Engineering review</h2>
  <h3>Code quality</h3>${analysis ? `<p>${technicalText(analysis.quality)}</p>` : ''}
  <details><summary>Tests and source files · ${number(e.testFiles)} test files</summary>
  ${list([...(e.testExamples || []), ...e.ci, ...e.lint].map((p) => file(p)))}</details>
  <h3>Security review</h3>${analysis ? `<p>${technicalText(analysis.security)}</p>` : ''}<p>${esc(coverage)} ${esc(advisory)}</p>
  <details><summary>Coverage and findings</summary><p>The checks cover known package advisories, public repository advisories and selected container settings. Runtime exposure remains unverified.</p>
  ${d.manifests.length || findings.length ? `<h4>Package advisories · Open Source Vulnerabilities (OSV)</h4>` : ''}
  ${d.manifests.length ? `<p>${paths(d.manifests)}</p>` : ''}
  ${list(findings.map((f) => `<a target="_blank" rel="noreferrer" href="https://osv.dev/vulnerability/${encodeURIComponent(f.id)}">${esc(f.id)}</a> · ${esc(f.name)} ${esc(f.version)}`))}
  ${list((adv || []).map((a) => `<a target="_blank" rel="noreferrer" href="${esc(job.url)}/security/advisories/${encodeURIComponent(a.id)}">${esc(a.id)}</a> · ${esc(a.severity)}`))}
  ${e.configs.length ? `<h4>Container configuration</h4>` : ''}
  ${list(e.findings.map((f) => esc(labels[f.kind] || f.kind) + ' · ' + file(f.path, f.line)))}${e.configs.length ? `<p>Configurations inspected · ${paths(e.configs)}</p>` : ''}</details>
  ${analysis ? `<h3>Maintenance outlook</h3><p>${technicalText(analysis.outlook)}</p>` : ''}</section>`;
}
