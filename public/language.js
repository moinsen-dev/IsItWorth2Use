export const locale = 'en';
export const number = (n) => new Intl.NumberFormat(locale).format(n);
export function bytes(n) {
  if (n < 1024) return number(n) + ' B';
  const unit = Math.min(4, Math.floor(Math.log(n) / Math.log(1024)));
  return (
    new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(n / 1024 ** unit) +
    ' ' +
    ['B', 'KiB', 'MiB', 'GiB', 'TiB'][unit]
  );
}
export function localStatus(value) {
  const labels = {
    checkout: 'checking out',
    test: 'testing',
    auswertung: 'assessing',
    bestanden: 'passed',
    fehlgeschlagen: 'failed',
    ungeprüft: 'untested',
    übersprungen: 'skipped',
    abgebrochen: 'interrupted',
    fertig: 'finished',
    teilweise: 'partial',
    'Bedingt interessant': 'Conditionally useful',
    Ausprobieren: 'Worth trying',
    Zurückstellen: 'Defer',
    Offen: 'Open',
  };
  return labels[value] || value;
}

// Historic lab records and API diagnostics keep their original stored values.
const english = {
  Spielserver: 'Game server',
  Mehrspieler: 'Multiplayer',
  Ranglisten: 'Leaderboards',
  Selbsthosting: 'Self-hosting',
  'Können zwei Neon-Coil-Clients ohne Bots eine gewertete Partie spielen und sehen danach beide denselben Stand in der offiziellen Saisonrangliste?':
    'Can two Neon Coil clients play a ranked match without bots and then see the same official season standings?',
  'Mit zwei Neon-Coil-Clients prüfen, ob beide nach einer abgeschlossenen Partie dieselbe Rangfolge in der Saisonrangliste sehen.':
    'Do two Neon Coil clients see the same season standings after a match?',
  'Dieser Bericht enthält keine startbare Folgeprobe.': 'There is no follow-up to start for this report.',
  'Ungültiger Startschlüssel.': 'Invalid trial request.',
  'Diese Entscheidung braucht eine abgeschlossene Wiederholungsprobe.':
    'Complete the retest before deciding.',
  'Zu dieser Probe wurde bereits anders entschieden.': 'This trial already has a different decision.',
  'Entscheide zuerst im Prüfbericht, ob das Repository im Archiv bleibt.':
    'First decide in the trial report whether to keep this repository archived.',
  'Wähle bis zu acht vorhandene Projekte für diese Probe.':
    'Choose up to eight existing projects for this trial.',
  'Nakama-Checkout · fünf Go-Pakete ohne Datenbank (Auswahl)':
    'Nakama checkout · five selected Go packages without a database',
  'Nakama 3.42.0 · Zwei Spieler, Rangliste und Echtzeitpartie':
    'Nakama 3.42.0 · Two players, leaderboard and realtime match',
  'Geräteanmeldung → Rangliste vergleichen → Konsole öffnen → Spielnachrichten in beide Richtungen':
    'Device login → compare leaderboard → open console → exchange game messages in both directions',
  'Diese Archiventscheidung ist nicht mehr aktuell.': 'This archive decision is no longer current.',
  'Probe fehlgeschlagen': 'Trial failed',
  Projektname: 'Project name',
  Prüfbereich: 'Trial directory',
  Dateien: 'files',
  Funktionsprobe: 'Functional trial',
  Softwaretest: 'Software test',
  Zuordnung: 'Link to',
  Projekte: 'Projects',
  Projekt: 'project',
  Antwort: 'Answer',
  Veröffentlichung: 'release',
  Veröffentlichungen: 'releases',
  Probe: 'trial',
  Prüfbeleg: 'Trial evidence',
  von: 'of',
  'Die Vorschau hat sich geändert. Bitte öffne eine neue Dateivorschau.':
    'The preview has changed. Open a new file preview.',
  'Die Dateien haben sich geändert. Bitte prüfe die neue Vorschau.':
    'The files have changed. Review a new preview.',
  'Bitte gib einen Grund für das Verwerfen an.': 'Enter a reason for discarding this tool.',
  'Eine Probe läuft. Bitte nach ihrem Abschluss erneut öffnen.':
    'A trial is running. Reopen this view once it finishes.',
  'Der Prüfbereich wird gerade abgeräumt.': 'Cleanup is already running.',
  'Dieses Repository ist bereits archiviert.': 'This repository has already been archived.',
  'Der Prüfstand hat sich geändert. Bitte öffne eine neue Dateivorschau.':
    'The trial revision changed. Open a new preview.',
  'Die Dateiprüfung braucht lokales Python 3 mit POSIX-Dateizugriff.':
    'File inspection requires local Python 3 with POSIX file support.',
  'Der Prüfbereich ist nicht vollständig lesbar oder enthält einen fremden Datenträger oder Ordnerverweis.':
    'The trial directory is unreadable or contains an external volume or directory link.',
  'Bitte prüfe die Eingabe auf leere oder zu lange Felder.': 'Check for empty or overly long fields.',
  'GitHub ist derzeit nicht erreichbar.': 'GitHub is currently unavailable.',
  'Zeitlimit beim GitHub-Abruf.': 'GitHub request timed out.',
  'Repository oder Vergleichsstand ist auf GitHub nicht erreichbar.':
    'GitHub could not find this repository or revision.',
  'GitHub begrenzt den Abruf. Bitte später erneut versuchen.': 'GitHub rate limit reached. Try again later.',
  'Eine Probe läuft bereits.':
    'Another trial is running. Open the active trial or try again when it finishes.',
  'Bitte speichere zuerst dein Interessenprofil.': 'Save a trial profile first.',
  'Jeder Projektname muss eindeutig sein.': 'Project names must be unique.',
  'Projekt doppelt angegeben.': 'This project was listed twice.',
  'Das Projekt ist bereits vorhanden.': 'This project already exists.',
  'Importierte Projekte werden in Kajuto gepflegt.': 'Manage imported projects in Kajuto.',
  'Projekt nicht gefunden.': 'Project not found.',
  'Projektfrage nicht gefunden.': 'Project question not found.',
  'Frage nicht gefunden.': 'Question not found.',
  'Repository nicht gefunden.': 'Repository not found.',
  'Zuordnung nicht gefunden.': 'Link not found.',
  'Das Projekt ist im Labor nicht vorhanden.': 'This project is missing from the workspace.',
  'Der Prüfbeleg muss zu einer abgeschlossenen Probe dieses Repositorys gehören.':
    'Choose evidence from a completed trial of this repository.',
  'Der Laborprozess wurde vor Abschluss beendet.': 'The lab stopped before the trial finished.',
  'Für diese Probe können nur Prüfdateien abgeräumt werden.':
    'Only trial files can be cleaned up for this run.',
  'GitHub lieferte keinen gültigen Commit.': 'GitHub returned an invalid commit.',
  'Kajuto ist nicht erreichbar. Prüfe die lokale Kajuto-Installation oder LAB_KAJUTO_MCP.':
    'Kajuto is unavailable. Check your local installation or LAB_KAJUTO_MCP.',
  'Kajuto konnte das Portfolio nicht lesen. Prüfe die beobachteten Ordner in Kajuto.':
    'Kajuto could not read the portfolio. Check its watched folders.',
  'Kajutos Projektliste war unvollständig oder hatte ein unbekanntes Format. Der bisherige Bestand bleibt erhalten.':
    'Kajuto returned an incomplete or unrecognised project list. The previous import is still available.',
  'Deutsche Hörbuchvorlage importieren': 'Import a German audiobook draft',
  'Python-Tests': 'Python tests',
  'MimVox-Textimport mit einer deutschen Acht-Wort-Probe':
    'MimVox text import with an eight-word German sample',
};
export function tr(value) {
  if (typeof value !== 'string' || !value) return value;
  if (/^Nakama [\d.]+ · Zwei Spieler, Rangliste und Echtzeitpartie$/.test(value))
    return value.replace(
      'Zwei Spieler, Rangliste und Echtzeitpartie',
      'Two players, leaderboard and realtime match',
    );
  const key = value.trim();
  return Object.hasOwn(english, key) ? value.replace(key, () => english[key]) : value;
}
