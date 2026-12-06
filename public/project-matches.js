// Match only local portfolio descriptions. A shared topic is a suggestion to include a project in a trial.
const stop = new Set(
  'this that with from into will your using uses open source system server project application based have their projects platform support features eine einen einer eines oder sein sich soll sind kann wird über fuer für auch durch ohne sowie werkzeug projekt software working model built make makes helps tools tool create simple without local compatible turns hands using work more like real first turn other every same over single small easily people start next about which used what users lightweight fast data change three nach einem wird oder macht lässt alle'.split(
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
      .filter(
        (word) =>
          (word.length >= 4 || /^(3d|2d|mcp|ios|ocr|tts|pdf|esp|cad|llm|gps|ar|vr)$/.test(word)) &&
          !stop.has(word),
      ),
  );
}
export function projectMatches(repo, projects) {
  return projectIndex(projects)(repo);
}
export function projectIndex(projects) {
  const rows = projects.map((p) => ({
    id: p.id,
    terms: words(
      [p.name, p.description, ...(p.questions || []).filter((q) => q.answer == null).map((q) => q.text)].join(
        ' ',
      ),
    ),
  }));
  const frequencies = new Map();
  for (const p of rows) for (const term of p.terms) frequencies.set(term, (frequencies.get(term) || 0) + 1);
  return (repo) => {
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
  };
}
