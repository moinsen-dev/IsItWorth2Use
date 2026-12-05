// Look for technical terms locally, including common German/English equivalents.
// A change must address a stated constraint before its subject alone can recommend a trial.
const subjects = {
  export: /export|ausgabeformat/,
  import: /import/,
  audio: /audio|sound|klang|tonspur/,
  setup: /install|einricht|setup/,
  text: /^texts?$/,
  video: /^videos?|^clips?$/,
};
const constraints = {
  concurrency: /parallel|concurren/,
  subtitle: /subtitle|untertitel/,
  column: /spalten|column/,
  linebreak: /zeilenumbruch|linebreak|wrapping/,
  duration: /laufzeit|dauer|timing|duration|länger|^lange$|^length$/,
  latency: /latenz|latency/,
  memory: /speicher|memory|ramverbrauch/,
  offline: /offline|netzlos/,
  translation: /übersetz|translation/,
  crash: /absturz|abstürz|crash/,
  login: /anmeld|login|signin/,
  permission: /berechtigung|permission/,
  recording: /aufnahme|recording/,
  dictation: /spracheingabe|dictation|diktat/,
  lockfile: /lockfile|sperrdatei/,
  dependencies: /abhängig|dependenc/,
  speed: /geschwindigkeit|performance|speed|langsam|^slow|^faster$/,
  license: /lizenz|licen[sc]e/,
  pixel: /pixel/,
  codec: /codec|encoder/,
  pricing: /kostenpflicht|pricing|paywall/,
  format: /^format[es]?$/,
};
const stop = new Set(
  (
    'aber auch beim bisher brauche braucht damit dann dass dein deine dem den der die dies diese dieser dieses doch durch eine einen einer eines fehlend fehlen fehlt fehler funktioniert gescheitert hatte haben hier kann kein keine keinen leider mehr mich mit muss nicht noch oder ohne sehr sich sind statt über unser unter viel vom von weil werden wird wurde zeit zwei zum zur zu als vorgesehen fertig fertige fertigen diese damals ' +
    'about after also before been could does fail failed fails failure fixed fixes from had has have into issue missing more need needs only other since some still support supports test tests that the their there these this tool unable update use used users using was were when will with without work working works would ' +
    'projekt project repository programm version feature funktion release build fix'
  ).split(/\s+/),
);
const vocabulary = Object.entries({ ...subjects, ...constraints });
function terms(text) {
  const values = new Map();
  for (const word of text
    .toLowerCase()
    .normalize('NFC')
    .replace(/lock[ -]files?/g, 'lockfile')
    .match(/[\p{L}\p{N}]+/gu) || []) {
    if (word.length < 3 || stop.has(word) || /^\d+$/.test(word)) continue;
    const matches = vocabulary.filter(([, pattern]) => pattern.test(word));
    if (matches.length) for (const [key] of matches) values.set(key, word);
    else values.set(word, word);
  }
  return values;
}
export function archiveEvidence(reason, commits, releases) {
  const keywords = terms(reason);
  const qualifiers = [...keywords.keys()].filter((k) => Object.hasOwn(constraints, k));
  const affected = [...keywords.keys()].filter((k) => Object.hasOwn(subjects, k));
  function evidence(kind, title, notes, date, url) {
    let excerpt = '',
      matched = [],
      relevant = false;
    const lines = [title, ...(notes || '').replace(/\*\*|`/g, '').split(/\n/)].filter((s) => s.trim());
    for (const line of lines) {
      const tokens = terms(title + ' ' + line);
      const keys = [...keywords.keys()].filter((key) => tokens.has(key));
      const hits = [...new Set(keys.map((k) => keywords.get(k)))];
      const related = qualifiers.length
        ? qualifiers.some((k) => tokens.has(k)) && (!affected.length || affected.some((k) => tokens.has(k)))
        : hits.length >= 2 || keys.some((k) => !Object.hasOwn(subjects, k));
      if ((related && !relevant) || (related === relevant && hits.length > matched.length)) {
        matched = hits;
        relevant = related;
        excerpt = line.trim();
      }
    }
    return {
      kind,
      title,
      date,
      url,
      matched,
      relevant,
      excerpt: excerpt === title ? '' : excerpt.slice(0, 440),
    };
  }
  return [
    ...releases.map((r) => evidence('release', r.title, r.notes, r.published, r.url)),
    ...commits.map((c) => evidence('commit', c.title, '', c.date, c.url)),
  ].sort(
    (a, b) =>
      Number(b.relevant) - Number(a.relevant) ||
      b.matched.length - a.matched.length ||
      b.date.localeCompare(a.date),
  );
}
