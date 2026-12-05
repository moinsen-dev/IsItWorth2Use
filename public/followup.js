import { api, esc, when } from './common.js';
import { locale, t, localStatus } from './language.js';

const running = (s) => ['checkout', 'test', 'auswertung'].includes(s);
export function nextStep(job, repo, example) {
  const next = job.assessment?.next;
  if (!next) return '';
  const heading = `<h3>${t('Nächste sinnvolle Probe', 'Next useful trial')}</h3><p>${esc(next)}</p>`;
  if (example || job.example || !repo || !job.nextTrialKind) return heading;
  const scope =
    job.nextTrialKind === 'neon-season'
      ? t(
          'Zwei Spielclients aus deinem lokalen Git-Stand spielen im Docker-Labor. Die Probe vergleicht ihre Nakama-Übungstabelle und prüft, ob die Partie für die offizielle Liga zählt.',
          'Two game clients from your local Git revision play in the Docker lab. The trial compares their Nakama practice standings and checks whether the match counts for the official league.',
        )
      : t(
          'Prüft die Frage im Labor mit dem Projektkontext dieses Berichts.',
          'Tests the question in the lab using the project context from this report.',
        );
  const children = repo.history.filter((r) => r.parentId === job.id);
  const latest = children[0];
  const saved = latest
    ? `<p><a href="#probe/${latest.id}">${running(latest.status) ? t('Laufende Folgeprobe öffnen', 'Open running follow-up') : t('Folgebericht öffnen', 'Open follow-up report')}</a> · ${esc(when(latest.created))}</p>`
    : '';
  const start =
    latest && running(latest.status)
      ? ''
      : `<button id="start-followup" ${latest ? 'class="subtle"' : ''}>${latest ? t('Folgeprobe wiederholen', 'Repeat follow-up') : t('Folgeprobe starten', 'Start follow-up')}</button>`;
  return `<section class="next-trial" id="next-trial" tabindex="-1">${heading}<small>${scope}</small>${saved}${start}<p class="error" role="alert"></p></section>`;
}
export function bindFollowup(id, current) {
  const jump = document.getElementById('next-jump');
  if (jump)
    jump.onclick = (event) => {
      event.preventDefault();
      document.getElementById('next-trial').focus();
      document.getElementById('next-trial').scrollIntoView({ block: 'center' });
    };
  const button = document.getElementById('start-followup');
  if (!button) return;
  const requestId = crypto.randomUUID();
  button.onclick = async () => {
    if (button.disabled) return;
    button.disabled = true;
    try {
      const result = await api('/api/runs/' + id + '/followup', 'POST', { locale, requestId });
      if (current()) location.hash = 'probe/' + result.id;
    } catch (error) {
      if (current()) button.parentElement.querySelector('[role=alert]').textContent = error.message;
    } finally {
      button.disabled = false;
    }
  };
}
export function followupHeading(job) {
  const f = job.followup;
  if (!f) return '';
  const check = job.assessment?.followupCheck;
  return `<section class="card section"><a class="back" href="#probe/${esc(f.parentId)}">← ${t('Ursprünglicher Prüfbericht', 'Original trial report')}</a>
  <h2>${t('Frage der Folgeprobe', 'Follow-up question')}</h2><p>${esc(f.question)}</p>
  ${f.kind === 'evidence' && !running(job.status) ? `<h3>${check?.outcome === 'resolved' ? t('Positiv belegt', 'Supported') : check?.outcome === 'persists' ? t('Gegenbeleg gefunden', 'Contrary evidence') : t('Antwort offen', 'Inconclusive')}</h3><p>${esc(check?.explanation || t('Die vorliegenden Prüfbelege beantworten die Frage noch nicht.', 'The available evidence does not answer the question yet.'))}</p>${check?.quote ? `<blockquote>${esc(check.quote)}</blockquote>` : ''}` : ''}</section>`;
}
export function seasonReport(job) {
  const trial = job.trial,
    result = trial?.season;
  const parent = `<a class="back" href="#probe/${esc(job.followup.parentId)}">← ${t('Ursprünglicher Prüfbericht', 'Original trial report')}</a>`;
  const header = `${parent}<div class="report-head"><p class="metadata">${t('Folgeprobe', 'Follow-up')} · Nakama · ${t('Start', 'Started')} ${esc(when(job.created))}</p><h1>${t('Saisonrangliste', 'Season standings')}</h1><p class="lede">Neon Coil · Grid Dominion</p></div>`;
  if (!result)
    return (
      header +
      `<section class="card section" aria-live="polite"><h2>${running(job.status) ? t('Folgeprobe läuft', 'Follow-up in progress') : t('Saisonvergleich offen', 'Season comparison inconclusive')}</h2><p>${running(job.status) ? t('Zwei automatisierte Spielclients spielen eine Dominion-Partie. Anschließend vergleichen sie ihre Nakama-Übungstabelle. Die Probe fragt auch die offizielle Liga ab.', 'Two automated clients play a Dominion match, then compare their Nakama practice standings. The trial also reads the official league.') : esc(job.error || trial?.log || localStatus(job.status))}</p><small>${running(job.status) ? t('Dieser Bericht aktualisiert sich automatisch.', 'This report updates automatically.') : esc(job.followup.question)}</small></section>`
    );
  const [a, b] = result.views;
  const counts = result.officialCounts || [result.officialEntries, result.officialEntries];
  const official =
    counts.every((n) => n === 0) && result.rankedRoomReady === false
      ? t(
          'Die offizielle Saisonliga blieb für beide Konten leer. Diese Dominion-Partie mit zwei Spielclients und zwei Bots zählte als ungewertet.',
          'Official season league: Both reads returned an empty table. This Dominion room has two player slots and two bots, so the match is unranked.',
        )
      : t('Einträge in der offiziellen Saisonliga', 'Entries in the official season league') +
        ' · ' +
        result.clients.map((name, i) => esc(name) + ' ' + esc(counts[i])).join(' / ');
  const agree = result.outcome || 'match';
  const verdict =
    agree === 'match'
      ? t('Übungsrangliste identisch', 'Practice standings match')
      : agree === 'different'
        ? t('Übungsranglisten weichen ab', 'Practice standings differ')
        : t('Erwarteter Endstand fehlt', 'Expected match result missing');
  const cell = (r) =>
    r
      ? `<span>${esc(r.rank)}. ${esc(r.name)}</span> <small>${esc(r.score)}&nbsp;${r.score === 1 ? t('Punkt', 'point') : t('Punkte', 'points')}</small>`
      : '—';
  const tie = agree === 'match' && a.length === 2 && a[0].score === a[1].score;
  return (
    header +
    `<section class="card section ${agree === 'match' ? 'verdict' : ''}"><h2>${verdict}</h2><p>${official}</p>
  <table class="season-table"><caption>${t('Nakama-Übungssaison', 'Nakama practice season')} · ${esc(result.season)}</caption><thead><tr>${result.clients.map((name) => `<th scope="col">${'Client'} ${esc(name)}</th>`).join('')}</tr></thead><tbody>
  ${Array.from({ length: Math.max(a.length, b.length) }, (_, i) => `<tr><td>${cell(a[i])}</td><td>${cell(b[i])}</td></tr>`).join('')}</tbody></table>
  <small>${tie ? t('Punktgleich. Die Plätze zeigen die von Nakama gelieferte Reihenfolge.', 'Tied on points. The ranks show the order returned by Nakama.') + ' ' : ''}${t('Pro Konto zählen ein Teilnahmepunkt und die erzielten Rundenpunkte.', 'Each account earns one participation point plus its round points.')}</small></section>
  <details class="card section"><summary>${t('Ablauf und Prüfbelege', 'Trial details and evidence')}</summary><p>${esc(job.followup.question)}</p>
  <p>${t('Zwei automatisierte Neon-Coil-Spielclients empfingen denselben Endstand vom Spielserver. Ein Laboradapter schrieb die Punkte in Nakama. Anschließend fragte das Labor die Rangliste für jedes Spielerkonto unabhängig ab. Die Spielsimulation lief mit sechsfacher Taktrate.', 'Two automated Neon Coil clients received the same final scores from the game server. A lab adapter wrote the points to Nakama. The lab then queried the standings independently for each account. The game simulation ran at six times the normal tick rate.')}</p>
  <p>${t('Partie', 'Match')} <code>${esc(result.matchId)}</code> · Nakama <code>${esc(trial.release)}</code> · Neon Coil <code>${esc(trial.projectRevision?.slice(0, 12))}</code></p><pre>${esc(trial.log)}</pre></details>`
  );
}
