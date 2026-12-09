import { api, esc, when } from './common.js';
import { paused } from './need-options.js';
import { locale, localStatus, tr } from './language.js';

const running = (s) => ['checkout', 'test', 'auswertung'].includes(s);
export function nextStep(job, repo, example) {
  if (paused(repo)) return '';
  const next = job.nextQuestions?.[locale] || job.assessment?.next;
  if (!next) return '';
  const latest = repo?.history.find((r) => r.parentId === job.id);
  const title = latest ? (running(latest.status) ? 'Follow-up in progress' : 'Follow-up result')
    : repo?.need?.mode === 'unknown' ? 'Optional exploration' : 'Next useful trial';
  const heading = `<h3>${title}</h3><p>${esc(next)}</p>`;
  if (example || job.example || !repo || !job.nextTrialKind) return heading;
  const scope =
    job.trial?.official?.outcome === 'bots' && job.nextTrialKind === 'neon-official'
      ? 'The lab replays this revision with two player slots. Only the roster changes. The official league still decides whether to rate the match.'
      : job.nextTrialKind === 'neon-official'
        ? 'Two qualified lab accounts check in with City League. After the match, the trial verifies the roster, rating record and both official standings.'
        : job.nextTrialKind === 'neon-season'
          ? 'Two game clients from your local Git revision play in the Docker lab. The trial compares their Nakama practice standings and checks whether the match counts for the official league.'
          : 'Tests the question in the lab using the project context from this report.';
  const saved = latest
    ? `<p><a href="#probe/${latest.id}">${running(latest.status) ? 'Open running follow-up' : 'Open follow-up report'}</a> · ${esc(when(latest.created))}</p>`
    : '';
  const start =
    latest && running(latest.status)
      ? ''
      : `<button id="start-followup" ${latest ? 'class="subtle"' : ''}>${latest ? 'Repeat follow-up' : 'Start follow-up'}</button>`;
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
      const result = await api('/api/runs/' + id + '/followup', 'POST', { locale, requestId, interactiveEnvironment: true });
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
  return `<section class="card section"><a class="back" href="#probe/${esc(f.parentId)}">← Original trial report</a>
  <h2>Follow-up question</h2><p>${esc(f.question)}</p>
  ${f.kind === 'evidence' && !running(job.status) ? `<h3>${check?.outcome === 'resolved' ? 'Supported' : check?.outcome === 'persists' ? 'Contrary evidence' : 'Inconclusive'}</h3><p>${esc(check?.explanation || 'The available evidence does not answer the question yet.')}</p>${check?.quote ? `<blockquote>${esc(check.quote)}</blockquote>` : ''}` : ''}</section>`;
}
export function practiceVerdict(agree) {
  return agree === 'match'
    ? 'Practice standings match'
    : agree === 'different'
      ? 'Practice standings differ'
      : 'Expected match result missing';
}
export function leagueVerdict(outcome) {
  const titles = {
    bots: 'The duel contained bots',
    unrated: 'No official rating recorded',
    different: 'Official standings differ',
    missing: 'Expected standings missing',
    match: 'Ranked duel with identical standings',
  };
  return titles[outcome];
}
export function seasonReport(job, leagueLink = '') {
  const trial = job.trial,
    result = trial?.season;
  const isOfficial = job.followup.kind === 'neon-official';
  const backLabel = job.followup.controlRevision
    ? 'Compare with the original four-player room'
    : isOfficial
      ? 'Back to practice report'
      : 'Original trial report';
  const parent = `<a class="back" href="#probe/${esc(job.followup.parentId)}">← ${backLabel}</a>`;
  const label = isOfficial ? 'Neon Coil · City League' : 'Nakama for Neon Coil';
  const header = `${parent}<div class="report-head"><p class="metadata">Follow-up · ${isOfficial ? 'City League' : 'Nakama'} · Started ${esc(when(job.created))}</p><h1>${isOfficial ? 'Official season standings' : 'Season standings'}</h1><p class="lede">${label} · Local lab${job.followup.controlRevision ? ' · Two-seat comparison' : ''}</p><p class="report-question">${esc(tr(job.followup.question))}</p></div>`;
  if (isOfficial) return header + officialReport(job);
  if (!result)
    return (
      header +
      `<section class="card section" aria-live="polite"><h2>${running(job.status) ? 'Follow-up in progress' : 'Season comparison inconclusive'}</h2><p>${running(job.status) ? 'Two automated clients play a Dominion match, then compare their Nakama practice standings. The trial also reads the official league.' : esc(job.error || trial?.log || localStatus(job.status))}</p><small>${running(job.status) ? 'This report updates automatically.' : esc(tr(job.followup.question))}</small></section>`
    );
  const [a, b] = result.views;
  const counts = result.officialCounts || [result.officialEntries, result.officialEntries];
  const official =
    counts.every((n) => n === 0) && result.rankedRoomReady === false
      ? 'Official season league: Both reads returned an empty table. This Dominion room has two player slots and two bots, so the match is unranked.'
      : 'Entries in the official season league' +
        ' · ' +
        result.clients.map((name, i) => esc(name) + ' ' + esc(counts[i])).join(' / ');
  const agree = result.outcome || 'match';
  const verdict = practiceVerdict(agree);
  const cell = (r) =>
    r
      ? `<span>${esc(r.rank)}. ${esc(r.name)}</span> <small>${esc(r.score)}&nbsp;${r.score === 1 ? 'point' : 'points'}</small>`
      : '—';
  const tie = agree === 'match' && a.length === 2 && a[0].score === a[1].score;
  return (
    header +
    `<section class="card section ${agree === 'match' ? 'verdict' : ''}"><h2>${verdict}</h2>
  ${leagueLink ? `<p><strong>Later trial</strong> · ${leagueLink}. The score below covers the practice leaderboard.</p>` : ''}
  <p>${official}</p>
  <table class="season-table"><caption>Nakama practice season · ${esc(result.season)}</caption><thead><tr>${result.clients.map((name) => `<th scope="col">Client ${esc(name)}</th>`).join('')}</tr></thead><tbody>
  ${Array.from({ length: Math.max(a.length, b.length) }, (_, i) => `<tr><td>${cell(a[i])}</td><td>${cell(b[i])}</td></tr>`).join('')}</tbody></table>
  <small>${tie ? 'Tied on points. The ranks show the order returned by Nakama.' + ' ' : ''}Each account earns one participation point plus its round points.</small></section>
  <details class="card section"><summary>Trial details and evidence</summary>
  <p>Two automated Neon Coil clients received the same final scores from the game server. A lab adapter wrote the points to Nakama. The lab then queried the standings independently for each account. The game simulation ran at six times the normal tick rate.</p>
  <p>Match <code>${esc(result.matchId)}</code> · Nakama <code>${esc(trial.release)}</code> · Neon Coil <code>${esc(trial.projectRevision?.slice(0, 12))}</code></p><pre>${esc(trial.log)}</pre></details>`
  );
}

function officialReport(job) {
  const res = job.trial?.official;
  if (!res) {
    const active = running(job.status);
    const phases = {
      'checked-in': 'Both accounts checked in. The lab is waiting for the end of the match.',
      'match-ended': 'Both clients confirmed the match end. The official standings are being retrieved.',
    };
    return `<section class="card section" aria-live="polite"><h2>${active ? 'League trial in progress' : 'League trial inconclusive'}</h2>${active ? `<p role="status">${phases[job.leaguePhase?.name] || 'The lab is preparing the game server and two league accounts.'}</p>${job.leaguePhase?.at ? `<small>Latest update · ${esc(when(job.leaguePhase.at))}</small>` : ''}` : `<pre>${esc(job.trial?.log || job.error || localStatus(job.status))}</pre>`}</section>`;
  }
  const recorded = res.rated
    ? 'The league rated this match.'
    : 'The league returned no confirmed rating for this match.';
  const rows = res.views;
  const empty = rows.every((v) => v.length === 0);
  const draw =
    res.outcome === 'match' &&
    rows[0].length === 2 &&
    rows[0].every(
      (r) => r.draws === 1 && r.rating === rows[0][0].rating && r.deviation === rows[0][0].deviation,
    );
  const comparison = job.followup.controlRevision;
  const diagnosis =
    comparison && res.resultSubmissions === 0 && res.challengeStatus === 'accepted' && !res.rated
      ? '<p>The game server counted the finished match but never sent a result to City League. The challenge stayed accepted. Removing the bots alone did not enable ranking.</p>'
      : '';
  const score =
    res.scores?.length === 2
      ? `<p><b>${res.clients.map((name, i) => esc(name) + ' ' + esc(res.scores[i])).join(' – ')}</b> · Both clients confirmed the final score.</p>`
      : '';
  const setup = comparison
    ? '<p>The standard room assigns two of four slots to clients. The server drives the other two. This lab run limited the roster to the two client slots in memory. The league and the project checkout were unchanged.</p>'
    : res.persisted
      ? `<p>Each account joined the ranked room with its own signed ticket. Both clients received the same result ID. The lab reopened the league database and verified the match receipt and standings.</p><p>Result <code>${esc(res.resultId)}</code></p>`
      : '';
  const evidence =
    res.inputs?.length === 2
      ? `${setup}<p>Inputs sent · ${res.clients.map((name, i) => esc(name) + ' ' + esc(res.inputs[i])).join(' / ')}<br>
       Simulation steps checked for bots · ${esc(res.monitoredTicks)}<br>Result submissions to City League · ${esc(res.resultSubmissions)}</p>`
      : '';
  const cell = (rows, index) => {
    const r = rows[index];
    return r
      ? `${esc(r.rank)}. ${esc(r.handle)} · ${esc(r.rating)}`
      : index === 0 && !rows.length
        ? '0 entries'
        : '—';
  };
  return `<section class="card section"><h2>${leagueVerdict(res.outcome)}</h2><p>After both accounts checked in, the room played with ${esc(res.humans)} game clients and ${esc(res.bots)} ${res.bots === 1 ? 'bot.' : 'bots.'} ${recorded}</p>
  ${score}${diagnosis}
  ${draw ? '<p>One rated draw each. Both ratings are equal. City League lists the tied players alphabetically.</p>' : ''}
  ${empty ? `<p>Both accounts read the same empty table. A comparison after a rated duel remains open.</p>` : ''}
  <table class="season-table"><caption>Official season · ${esc(res.season)} · World region</caption><thead><tr>${res.clients.map((n) => `<th scope="col">Client ${esc(n)}</th>`).join('')}</tr></thead><tbody>${Array.from({ length: Math.max(1, ...rows.map((v) => v.length)) }, (_, i) => `<tr>${rows.map((v) => `<td>${cell(v, i)}</td>`).join('')}</tr>`).join('')}</tbody></table>
  </section>
  <details class="card section"><summary>Trial details and evidence</summary>${evidence}<p>City League scheduled a qualifier for two accounts prequalified in the lab. Both accepted through the league API. Two automated clients received the same Dominion match-end event. Each account read the official world standings before and after the match. This checks the game's own league, separate from Nakama practice standings.</p>
  <p>Challenge status · <code>${esc({ accepted: 'Accepted', completed: 'Completed' }[res.challengeStatus] || res.challengeStatus)}</code> · Room <code>${esc(res.matchId)}</code> · Neon Coil <code>${esc(job.trial.projectRevision?.slice(0, 12))}</code></p><pre>${esc(job.trial.log)}</pre></details>`;
}

export function finding(run) {
  if (!run) return 'No trial yet';
  if (run.practiceReference) return 'Separate test · Points match';
  if (run.officialOutcome) return leagueVerdict(run.officialOutcome);
  if (run.seasonOutcome) return practiceVerdict(run.seasonOutcome);
  if (run.followupFinding) return run.followupFinding;
  if (run.verdict) return localStatus(run.verdict);
  if (run.test) return 'Software test' + ' · ' + localStatus(run.test);
  return 'Trial' + ' · ' + localStatus(run.status);
}
