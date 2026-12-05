# ItIsWorth2Use

Ein lokales Prüflabor für die Frage „Lohnt sich dieses GitHub-Projekt für mich?“. Du beschreibst Interessen und eigene Projekte, wählst eine KI und gibst einen öffentlichen GitHub-Link ein. Jeder Bericht verbindet den getesteten Commit, den Testbefehl und seinen Ausgang mit einem begründeten Urteil zu deinem Profil.

## Start

Erforderlich sind Node.js ab 22.18, npm, Git, tar, Docker mit Linux-Containern und mindestens eine angemeldete CLI. Unterstützt sind Claude Code (`claude`), Codex (`codex`) und Google Antigravity (`agy`). Der jeweilige Anbieter verarbeitet Profil, Projektnamen, ausgewählte Quelldokumente und Testprotokoll über deinen bestehenden CLI-Zugang.

```sh
npm ci
npm run runner:prepare
npm start
```

[Prüflabor öffnen](http://127.0.0.1:4382) · [Beispielbericht MimVox](http://127.0.0.1:4382/#beispiel)

Beim ersten Aufruf speicherst du dein Prüfprofil. Für jedes Vergleichsprojekt lassen sich Name und gesuchter Nutzen eintragen. Im Labor setzt du den GitHub-Link ein. Die Seite zeigt den Fortschritt und frühere Berichte. Ein Lauf behält seinen Profilschnappschuss, auch wenn du deine Interessen später änderst.

## Prüfbereich und Ausführung

Der Node-Dienst bindet an die lokale Loopback-Adresse. SQLite hält Profile und Berichte. Jeder Lauf hat einen eigenen Ordner unter `.labor/proben` mit Checkout und Quellenarchiv. Eine optionale lokale `.env` setzt `LAB_HOME`, `LAB_PORT` und `LAB_DOCKER_CONTEXT`. Wer einen entfernten Docker-Rechner wählt, überträgt das öffentliche Quellenarchiv dorthin. Der lokale Dienst speichert das Profil und startet die gewählte Anbieter-CLI auf deinem Rechner. Der Bau des vorbereiteten Images lädt die festen Testwerkzeuge herunter.

Der Labordienst klont und liest Git-Objekte. Repositorycode läuft als unprivilegierter Benutzer in einem kurzlebigen Linux-Container mit abgeschaltetem Netzwerk, festem Zeitlimit, begrenztem RAM und temporärem Dateisystem. Der KI-Anbieter erhält begrenzte Textauszüge. Die KI kann das Testergebnis weder setzen noch nachträglich ändern.

| Projektaufbau | Ausführbare Prüfung |
| --- | --- |
| Python | Pytest mit Python 3.14, NumPy, SciPy, SoundFile und FFmpeg aus dem Laborimage. Fehlende projektspezifische Pakete stehen im Protokoll. |
| Node.js | Testskript aus package.json oder erkannte Node-Testdateien. Bei unterstütztem npm-Lockfile werden öffentliche Tarballs per SHA-512 geprüft und im Container offline mit deaktivierten Installationsskripten eingerichtet. |
| Go und Rust | Go-Tests bzw. Cargo-Tests ohne Netz, sofern das entsprechende offizielle Docker-Image im gewählten Kontext vorhanden ist. Fehlende Images werden im Bericht ausgewiesen. |
| MimVox | Zusätzlich ein echter deutscher Textimport mit Prüfung von Wortzahl, Kapitel und vollständig erhaltenem Text. |
| Weitere Aufbauten | Quellenauswertung mit ausdrücklicher Kennzeichnung der fehlenden Laufzeitprobe. |

Der Runner wählt bei gemischten Projekten ein Testverfahren. Desktop-Oberflächen, GPU-Modelle und Hörqualität brauchen eine eigene praktische Probe. Der gespeicherte Bericht unterscheidet Testfehler, ausgebliebene Ausführung und fehlendes KI-Urteil. Quelldateien und begrenzte Logauszüge bleiben für die Nachprüfung erhalten. Gleichzeitige Starts werden abgefangen. Ein nach einem Neustart aufgefundener unterbrochener Lauf ist als abgebrochen sichtbar.

## MCP für KI-Clients

Der gebündelte stdio-Server nutzt das offizielle TypeScript-SDK v2 und unterstützt die [MCP-Revision 2026-07-28](https://modelcontextprotocol.io/specification/versioning). Während das Prüflabor läuft, verbindet der MCP-Client sich über folgenden Prozesseintrag. Der absolute Skriptpfad für diesen Rechner steht auch unter „Profil & Einstellungen“.

```json
{
  "mcpServers": {
    "itisworth2use": {
      "command": "node",
      "args": ["/absoluter/pfad/ItIsWorth2Use/src/mcp.js"]
    }
  }
}
```

| Werkzeug | Funktion |
| --- | --- |
| get_profile | Hinterlegte Interessen, Projekte und Anbieter lesen |
| set_profile | Interessen, Projekte und Anbieter für die nächste Probe setzen |
| start_evaluation | GitHub-Link übergeben, Lauf-ID sofort erhalten |
| list_evaluations | Vorhandene Proben und ihren Status lesen |
| get_evaluation | Mit der Lauf-ID den Fortschritt oder den abgeschlossenen Bericht abrufen |

`npm test` prüft unter anderem die Profilspeicherung, konkurrierende Starts und den Aufruf aller fünf Werkzeuge mit einem auf die aktuelle Revision festgelegten MCP-Client.

Mit `npm run test:ui` prüft ein echter Chromium-Browser das Speichern des Profils, die Linkeingabe und den Beispielbericht in einem temporären Labor. Der Test verwendet installiertes Google Chrome. `CHROME_PATH` kann auf ein anderes Chromium-Programm verweisen.
