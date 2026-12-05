import { esc } from './common.js';
import { locale, t, tr, number } from './language.js';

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
      ? t('OSV-Treffer', 'OSV matches') +
        ' · ' +
        d.findings.length +
        ' / ' +
        d.checked +
        ' ' +
        t('geprüfte Paketversionen', 'package versions checked')
      : t('OSV-Abgleich offen', 'OSV lookup pending');
  return `<div class="review-highlights"><p><b>${t('Testumfang', 'Test scope')}</b> · ${esc(tr(trial?.scope) || '—')}</p><p><b>${t('Sicherheit', 'Security')}</b> · ${esc(risks)}</p></div>`;
}
const labels = {
  privileged: t('Privilegierter Container', 'Privileged container'),
  'host-network': t('Host-Netzwerk', 'Host networking'),
  'docker-socket': t('Docker-Socket eingebunden', 'Docker socket mounted'),
  'published-port': t('Port ohne lokale Adressbindung', 'Port published without a loopback binding'),
};
export function maintenance(m, url) {
  if (!m) return '';
  const source = `<small><a href="${esc(url)}" target="_blank" rel="noreferrer">${t('Repository auf GitHub', 'Repository on GitHub')} ↗</a> · ${t('Stand', 'As of')} ${date(m.checkedAt)}</small>`;
  if (m.unavailable)
    return `<section class="card section"><h2>${t('Projektpflege', 'Project maintenance')}</h2><p>${t('GitHub-Daten waren bei dieser Probe nicht verfügbar.', 'GitHub data was unavailable for this trial.')}</p>${source}</section>`;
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
      ? t('Kein stabiler Release im Abruf', 'No stable release in this sample')
      : '—';
  return `<section class="card section"><h2>${t('Projektpflege', 'Project maintenance')}</h2>
  <dl class="health-grid">${metric(t('Repository erstellt', 'Repository created'), date(m.created) + (age ? ' <small>(' + esc(age) + ')</small>' : ''))}${metric(t('GitHub-Sterne', 'GitHub stars'), m.stars == null ? '—' : number(m.stars))}${metric(t('Letzter Push', 'Last push'), date(m.pushed))}${metric(t('Commits in 90 Tagen', 'Commits in 90 days'), m.commits90 == null ? '—' : (m.commitsPartial ? '≥ ' : '') + number(m.commits90))}${metric(t('Stabile Veröffentlichung', 'Stable release'), release)}${metric(t('GitHub-Status', 'GitHub status'), m.archived ? t('Archiviert', 'Archived') : t('Nicht archiviert', 'Unarchived'))}</dl>${source}</section>`;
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
      ? t(
          `${d.checked} von ${d.total} erfassten Paketversionen mit OSV abgeglichen. ${findings.length} Treffer.`,
          `OSV checked ${d.checked} of ${d.total} recorded package versions. ${findings.length} matches.`,
        )
      : d.status === 'unavailable'
        ? t('OSV-Abgleich nicht verfügbar.', 'OSV lookup unavailable.')
        : t('Keine unterstützten Paketversionen gefunden.', 'No supported package versions found.');
  const advisory = Array.isArray(adv)
    ? t('Veröffentlichte GitHub-Sicherheitshinweise', 'Published GitHub security advisories') +
      ' · ' +
      (m.advisoriesPartial ? '≥ ' : '') +
      adv.length
    : t('GitHub-Sicherheitshinweise nicht verfügbar.', 'GitHub security advisories unavailable.');
  return `<section class="card section engineering"><h2>${t('Technische Einschätzung', 'Engineering review')}</h2>
  <h3>${t('Codequalität', 'Code quality')}</h3>${analysis ? `<p>${technicalText(analysis.quality)}</p>` : ''}
  <details><summary>${t('Tests und Quelldateien', 'Tests and source files')} · ${number(e.testFiles)} ${t('Testdateien', 'test files')}</summary>
  ${list([...(e.testExamples || []), ...e.ci, ...e.lint].map((p) => file(p)))}</details>
  <h3>${t('Sicherheitsprüfung', 'Security review')}</h3>${analysis ? `<p>${technicalText(analysis.security)}</p>` : ''}<p>${esc(coverage)} ${esc(advisory)}</p>
  <details><summary>${t('Prüfumfang und Fundstellen', 'Coverage and findings')}</summary><p>${t('Geprüft wurden bekannte Paketmeldungen, öffentliche Projekthinweise und ausgewählte Container-Einstellungen. Die Erreichbarkeit gemeldeter Schwachstellen im Betrieb bleibt offen.', 'The checks cover known package advisories, public repository advisories and selected container settings. Runtime exposure remains unverified.')}</p>
  ${d.manifests.length || findings.length ? `<h4>${t('Paketmeldungen', 'Package advisories')} · Open Source Vulnerabilities (OSV)</h4>` : ''}
  ${d.manifests.length ? `<p>${paths(d.manifests)}</p>` : ''}
  ${list(findings.map((f) => `<a target="_blank" rel="noreferrer" href="https://osv.dev/vulnerability/${encodeURIComponent(f.id)}">${esc(f.id)}</a> · ${esc(f.name)} ${esc(f.version)}`))}
  ${list((adv || []).map((a) => `<a target="_blank" rel="noreferrer" href="${esc(job.url)}/security/advisories/${encodeURIComponent(a.id)}">${esc(a.id)}</a> · ${esc(a.severity)}`))}
  ${e.configs.length ? `<h4>${t('Containerkonfiguration', 'Container configuration')}</h4>` : ''}
  ${list(e.findings.map((f) => esc(labels[f.kind] || f.kind) + ' · ' + file(f.path, f.line)))}${e.configs.length ? `<p>${t('Gelesene Konfigurationen', 'Configurations inspected')} · ${paths(e.configs)}</p>` : ''}</details>
  ${analysis ? `<h3>${t('Wartungsaussicht', 'Maintenance outlook')}</h3><p>${technicalText(analysis.outlook)}</p>` : ''}</section>`;
}
