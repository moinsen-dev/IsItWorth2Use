// Match only local portfolio descriptions. A shared topic is a suggestion to include a project in a trial.
const stop = new Set(
  'this that with from into will your using uses open source system server project application based have this their projects platform support features eine einen einer eine eines oder sein sich eine soll sind kann wird über fuer für auch durch ohne sowie werkzeug projekt software'.split(
    ' ',
  ),
);
function words(text) {
  return new Set(
    (text.toLowerCase().match(/[\p{L}\d]+/gu) || [])
      .map((word) => {
        if (/^(?:multiplayer|mehrspieler|crossplay|coop|kooperativ)/.test(word)) return 'multiplayer';
        if (/^(?:leaderboard|rangliste|bestenliste|highscore)/.test(word)) return 'leaderboard';
        if (/^(?:spiel|game|gaming|gamedev)/.test(word)) return 'game';
        if (/^(?:speech|sprache|sprachsynthese)/.test(word)) return 'speech';
        return word;
      })
      .filter((word) => word.length >= 4 && !stop.has(word)),
  );
}
export function projectMatches(repo, projects) {
  const topics = words(
    [
      repo.snapshot?.description,
      ...(repo.snapshot?.topics || []),
      repo.insight?.category,
      ...(repo.insight?.tags || []),
    ]
      .filter(Boolean)
      .join(' '),
  );
  const rows = projects.map((p) => ({
    id: p.id,
    terms: words(
      [p.name, p.description, ...(p.questions || []).filter((q) => q.answer == null).map((q) => q.text)].join(
        ' ',
      ),
    ),
  }));
  const frequencies = new Map();
  for (const p of rows)
    for (const term of p.terms) if (topics.has(term)) frequencies.set(term, (frequencies.get(term) || 0) + 1);
  return rows
    .map((p) => {
      const matched = [...p.terms].filter((term) => topics.has(term));
      return {
        id: p.id,
        matched,
        score: matched.reduce((n, term) => n + Math.log1p(rows.length / frequencies.get(term)), 0),
      };
    })
    .filter((p) => p.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);
}
