import { api, esc, when } from './common.js';
import { locale, t, localStatus } from './language.js';

const running = (s) => ['checkout', 'test', 'auswertung'].includes(s);
export function nextStep(job, repo, example) {
  const next = job.nextQuestions?.[locale] || job.assessment?.next;
  if (!next) return '';
  const heading = `<h3>${t('Nächste sinnvolle Probe', 'Next useful trial')}</h3><p>${esc(next)}</p>`;
  if (example || job.example || !repo || !job.nextTrialKind) return heading;
  const scope =
    job.nextTrialKind === 'neon-official'
      ? t(
          'Zwei qualifizierte Laborkonten checken bei der City League ein. Nach Spielende werden Besetzung, Wertungsbeleg und beide offiziellen Tabellen geprüft.',
          'Two qualified lab accounts check in with City League. After the match, the trial verifies the roster, rating record and both official standings.',
        )
      : job.nextTrialKind === 'neon-season'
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
export function practiceVerdict(agree) {
  return agree === 'match'
      ? t('Übungsrangliste identisch', 'Practice standings match')
      : agree === 'different'
        ? t('Übungsranglisten weichen ab', 'Practice standings differ')
        : t('Erwarteter Endstand fehlt', 'Expected match result missing');
}
export function leagueVerdict(outcome) {
  const titles = {
    bots: t('Kein botfreies Duell', 'The duel contained bots'),
    unrated: t('Die offizielle Wertung fehlt', 'No official rating recorded'),
    different: t('Die offiziellen Tabellen weichen ab', 'Official standings differ'),
    missing: t('Erwartete Ranglisteneinträge fehlen', 'Expected standings missing'),
    match: t('Gewertetes Duell mit identischer Rangliste', 'Ranked duel with identical standings'),
  };
  return titles[outcome];
}
export function seasonReport(job) {
  const trial = job.trial,
    result = trial?.season;
  const isOfficial = job.followup.kind === 'neon-official';
  const backLabel = isOfficial
    ? t('Zum Übungsbericht', 'Back to practice report')
    : t('Ursprünglicher Prüfbericht', 'Original trial report');
  const parent = `<a class="back" href="#probe/${esc(job.followup.parentId)}">← ${backLabel}</a>`;
  const header = `${parent}<div class="report-head"><p class="metadata">${t('Folgeprobe', 'Follow-up')} · ${isOfficial ? 'City League' : 'Nakama'} · ${t('Start', 'Started')} ${esc(when(job.created))}</p><h1>${isOfficial ? t('Offizielle Saisonrangliste', 'Official season standings') : t('Saisonrangliste', 'Season standings')}</h1><p class="lede">Neon Coil · Grid Dominion</p></div>`;
  if (isOfficial) return header + officialReport(job);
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
  const verdict = practiceVerdict(agree);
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

function officialReport(job) {
  const res = job.trial?.official;
  if (!res) {
    const active = running(job.status);
    const phases = {
      'checked-in': t(
        'Beide Konten sind eingecheckt. Das Labor wartet auf das Partieende.',
        'Both accounts checked in. The lab is waiting for the end of the match.',
      ),
      'match-ended': t(
        'Beide Clients haben das Partieende bestätigt. Die offiziellen Tabellen werden abgerufen.',
        'Both clients confirmed the match end. The official standings are being retrieved.',
      ),
    };
    return `<section class="card section" aria-live="polite"><h2>${active ? t('Liga-Probe läuft', 'League trial in progress') : t('Liga-Probe offen', 'League trial inconclusive')}</h2><p>${esc(job.followup.question)}</p>${active ? `<p role="status">${phases[job.leaguePhase?.name] || t('Das Labor bereitet den Spielserver und zwei Ligakonten vor.', 'The lab is preparing the game server and two league accounts.')}</p>${job.leaguePhase?.at ? `<small>${t('Letzte Meldung', 'Latest update')} · ${esc(when(job.leaguePhase.at))}</small>` : ''}` : `<pre>${esc(job.trial?.log || job.error || localStatus(job.status))}</pre>`}</section>`;
  }
  const recorded = res.rated
    ? t('Der Ligadienst hat diese Partie gewertet.', 'The league rated this match.')
    : t(
        'Der Ligadienst hat für diese Partie keine bestätigte Wertung geliefert.',
        'The league returned no confirmed rating for this match.',
      );
  const rows = res.views;
  const empty = rows.every((v) => v.length === 0);
  const cell = (r) =>
    r ? `${esc(r.rank)}. ${esc(r.handle)} · ${esc(r.rating)}` : t('0 Einträge', '0 entries');
  return `<section class="card section"><h2>${leagueVerdict(res.outcome)}</h2><p>${t('Nach dem Check-in beider Konten spielte der Raum mit', 'After both accounts checked in, the room played with')} ${esc(res.humans)} ${t('Spielclients und', 'game clients and')} ${esc(res.bots)} ${res.bots === 1 ? t('Bot.', 'bot.') : t('Bots.', 'bots.')} ${recorded}</p>
  ${empty ? `<p>${t('Beide Konten lasen dieselbe leere Tabelle. Der Vergleich nach einem gewerteten Duell bleibt offen.', 'Both accounts read the same empty table. A comparison after a rated duel remains open.')}</p>` : ''}
  <table class="season-table"><caption>${t('Offizielle Saison', 'Official season')} · ${esc(res.season)} · ${t('Region Welt', 'World region')}</caption><thead><tr>${res.clients.map((n) => `<th scope="col">Client ${esc(n)}</th>`).join('')}</tr></thead><tbody>${Array.from({ length: Math.max(1, ...rows.map((v) => v.length)) }, (_, i) => `<tr>${rows.map((v) => `<td>${cell(v[i])}</td>`).join('')}</tr>`).join('')}</tbody></table>
  </section>
  <details class="card section"><summary>${t('Ablauf und Prüfbelege', 'Trial details and evidence')}</summary><p>${esc(job.followup.question)}</p><p>${t('Der lokale Originalserver setzte ein offizielles Qualifikationsduell für zwei im Labor vorqualifizierte Konten an. Beide nahmen per Liga-API an und empfingen das Partieende des verfügbaren Dominion-Raums. Der Spielserver meldete die Besetzung und den Endstand. Die beiden Konten lasen die Weltrangliste der Liga vor und nach der Partie.', 'The local original server scheduled an official qualifier for two accounts prequalified in the lab. Both accepted through the league API and received the available Dominion room’s match-end event. The game server reported the roster and final scores. Both accounts read the official world standings before and after the match.')}</p>
  <p>${t('Wettbewerbsstatus', 'Challenge status')} · <code>${esc({ accepted: t('Angenommen', 'Accepted'), completed: t('Abgeschlossen', 'Completed') }[res.challengeStatus] || res.challengeStatus)}</code> · ${t('Raum', 'Room')} <code>${esc(res.matchId)}</code> · Neon Coil <code>${esc(job.trial.projectRevision?.slice(0, 12))}</code></p><pre>${esc(job.trial.log)}</pre></details>`;
}
