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

## Projekte und offene Fragen

Die Startseite zeigt Projekte und ihre offenen Fragen. Du kannst direkt mit einem Projektnamen und einer Frage beginnen. Ein GitHub-Fund lässt sich mehreren Projekten oder einzelnen Fragen zuordnen. Antworten bleiben im Projekt erhalten und lassen sich wieder öffnen. Frühere KI-Vorschläge werden beim passenden Projekt mit ihrem Prüfbericht verlinkt.

## Gespeicherte Repos

Die Sammlung nimmt auch Funde ohne Test und ohne Prüfprofil auf. Eine eigene Probe benötigt ein Profil. Die KI erhält dessen Interessen, Projekte und zum Startzeitpunkt offene Fragen. Die Repository-Ansicht bewahrt alle Versuche mit ihrem ursprünglichen Profil, zeigt die letzte KI-Einschätzung und ermöglicht eine erneute Probe. Der mitgelieferte MimVox-Bericht lässt sich ausdrücklich als Beispielprobe übernehmen.

Für sichtbare Sammlungseinträge und beim Öffnen eines Repositories fragt das Backend den öffentlichen GitHub-Stand ab. Ein erfolgreicher Abruf gilt 15 Minuten, die Schaltfläche „GitHub-Stand aktualisieren“ prüft sofort. Als Vergleichsbasis dient der Commit der jüngsten abgeschlossenen Probe mit einem tatsächlich ausgeführten Software- oder Funktionstest. Eine fehlgeschlagene Einrichtung verschiebt diese Basis nicht. Die Ansicht zeigt die Commit-Differenz zum aktuellen Standardzweig und separat die seit dem Abschluss veröffentlichten Releases einschließlich Vorabversionen. GitHub-Links führen zum jeweiligen Beleg. Für die Anzeige sind die jüngsten zehn Commits und höchstens zehn Release-Auszüge vorgesehen. Der Abruf berücksichtigt bis zu 90 Releases und kennzeichnet eine unvollständige Liste. Bei einem Abruffehler bleibt der letzte erfolgreiche Stand mit Datum sichtbar. [GitHub-Vergleiche](https://docs.github.com/en/rest/commits/commits#compare-two-commits) · [GitHub-Releases](https://docs.github.com/en/rest/releases/releases#list-releases)

Bestehende Profildaten und Prüfläufe werden beim ersten Start der neuen Version in der lokalen SQLite-Datenbank den Projekten und Repositories zugeordnet. Die archivierten Prüfberichte behalten ihre ursprünglichen Inhalte.

## Verwerfen und später wiederfinden

Öffne unter **Gespeicherte Repos** ein Werkzeug und wähle **Dateivorschau zum Verwerfen**. Die Vorschau zeigt Pfade, Dateigrößen, Ordner und die geschätzte Freigabe auf diesem Rechner. Die Suche filtert die Anzeige. Am Bestätigungsknopf steht die Gesamtzahl der zu löschenden Einträge. Gib deinen Grund ein und bestätige. Hat sich der Bestand inzwischen verändert, verlangt das Labor eine neue Vorschau. Ein Repo ohne lokale Prüfdateien kann mit 0 B archiviert werden.

Das **Archiv** bewahrt die Entscheidung mit Datum, Grund und Verweis auf den damaligen Prüfbericht. Derselbe GitHub-Link öffnet diesen Eintrag erneut, auch nach einem Neustart. Die Detailansicht fragt den aktuellen GitHub-Stand ab. Bei einer erneuten Probe erhält die gewählte KI den ursprünglichen Verwerfungsgrund und das frühere Ergebnis. Auch nach der Wiederaufnahme in die Sammlung ist die alte Entscheidung im Verlauf lesbar.

Unter **Speicher** lassen sich außerdem Prüfdateien eines behaltenen Werkzeugs abräumen. Dafür braucht das Labor auf macOS oder Linux lokales Python 3. Es erfasst Checkout, Quellenarchiv, Paketablage, Offline-Lockdatei und Testbundle im Ordner der jeweiligen eigenen Probe. Ein importierter Beispielbericht bringt keine lokalen Prüfdateien mit. Die Schätzung zählt belegte Blöcke und berücksichtigt gemeinsam genutzte Hardlinks. Der Entscheidungsverlauf zeigt anschließend die Belegung der entfernten Einträge und, soweit vom System verfügbar, die gemessene Veränderung des freien Platzes auf dem gesamten Volume. Snapshots, Dateisystemkopien und parallele Schreibvorgänge können beide Werte auseinanderlaufen lassen.

In der Seitenleiste lässt sich die Oberfläche zwischen Deutsch und Englisch umstellen. Die Sprache gilt auch für das nächste KI-Urteil. Die Sammlung zeigt, soweit vorhanden, Beschreibung, Kategorie, Tags und Eignung für das eigene Prüfprofil. Ein begründeter Score gewichtet die Aufgabenerfüllung doppelt, Zuverlässigkeit und Einrichtung einfach. Er bleibt offen, wenn praktische Belege fehlen.

## Verworfene Repos erneut prüfen

Auf dem Dashboard unter **Meine Projekte** vergleicht das Labor die datierten Commits des Standardzweigs und veröffentlichte Releases mit dem Zeitpunkt deiner Archiventscheidung. Das funktioniert auch bei einem Fund ohne früheren Test. Die App sucht lokal nach Begriffen aus deinem Grund und geläufigen deutsch-englischen Entsprechungen. Bei einem bekannten Hindernis wie Speicherverbrauch oder Offline-Betrieb sucht sie auch dafür einen Anhaltspunkt. Jeder Hinweis verlinkt auf die konkrete Änderung. Weitere Änderungen, offene Vergleiche und bereits geprüfte Stände lassen sich aufklappen. Ein Abruffehler wird mit dem letzten verfügbaren Stand angezeigt. [GitHub-Commits](https://docs.github.com/en/rest/commits/commits#list-commits) · [GitHub-Releases](https://docs.github.com/en/rest/releases/releases#list-releases)

**Grund erneut testen** startet eine neue Laborprobe für den aktuellen Stand. Sie erhält genau die ausgewählte Archiventscheidung und verlinkt den damaligen Bericht. Bei Python-Projekten führt das Labor bis zu acht identifizierbare, früher fehlgeschlagene pytest-Testfälle zusätzlich einzeln benannt im Container aus. Im neuen Bericht stehen **Grund trifft weiterhin zu**, **Im getesteten Fall behoben** oder **Mit dieser Probe offen**. Die ersten beiden Urteile benötigen einen konkreten Beleg aus dem neuen Testprotokoll. Die Archiventscheidung bleibt bestehen, bis du das Werkzeug wieder aufnimmst.

Nach der Wiederholungsprobe bietet der Prüfbericht **In die Sammlung aufnehmen** und **Im Archiv lassen** an. Beim Verbleib öffnet sich die Dateivorschau genau dieses Laufs mit Pfaden und geschätzter Freigabe. Erst die Bestätigung löscht die angezeigten Prüfdateien. Der Bericht hält die Entscheidung und den Beleg für das Abräumen fest.

GitHub wird beim Öffnen des Dashboards oder mit **Änderungen abrufen** abgefragt. Gespeicherte Abrufe gelten 15 Minuten. Der Vergleich untersucht bis zu 50 aktuelle Commits, bis zu zehn seit der Entscheidung veröffentlichte Releases und je Release bis zu 1.600 Zeichen. Umfangreichere Historien sind als Auszug gekennzeichnet.

## Kajuto-Portfolio

Unter **Meine Projekte → Aus Kajuto übernehmen** liest der Dienst die von Kajuto beobachteten Projekte über dessen lokalen MCP-Server. Er übernimmt Namen, Status und die Kurzbeschreibung aus dem Feld `report.vision` der Projektmetadaten. Die Suche findet Namen und Textstellen. **Mit Kajuto abgleichen** aktualisiert den Bestand. Projekte mit gleichem Namen werden anhand ihres Ordners unterschieden. Manuell angelegte Projekte bleiben eigenständig. Fehlt ein früherer Pfad in einem vollständigen Abgleich, bleiben seine Fragen und Zuordnungen erhalten und die Ansicht kennzeichnet den Eintrag. Ein verschobener Projektordner erscheint unter seinem neuen Pfad als eigener Eintrag.

Der Standardpfad ist `/Applications/Kajuto.app/Contents/MacOS/kajuto-mcp`. Für andere Installationen kann `LAB_KAJUTO_MCP` auf das lokale Programm zeigen. Bei einem fehlgeschlagenen oder unvollständigen Abruf bleibt der bisherige Bestand erhalten.

Ein Repository zeigt unter **Für deine Projekte** die belegten Einsatzvorschläge aus eigenen Proben oder einem nachträglichen Portfolioabgleich per MCP. Jeder nachträgliche Vorschlag nennt Projektquelle, Prüfbericht und eine konkrete nächste Probe. Ein Klick ordnet den Fund dem Projekt zu. Der ursprüngliche Bericht behält das beim Test verwendete Profil. Im Prüfprofil kann das gesamte aktuelle Kajuto-Portfolio ausdrücklich für die gewählte KI einbezogen werden. Standardmäßig erhält die CLI nur manuell angelegte Projekte und diesem Repository zugeordnete Kajuto-Projekte. Lokale Ordnerpfade werden beim Abgleich mit der CLI ausgelassen.

In der Repository-Ansicht lassen sich bis zu acht zusätzliche Kajuto-Projekte gezielt für die nächste Probe wählen. Ähnliche Themen aus Beschreibung, Tags und offenen Fragen erscheinen oben in der Suche. Erst die Auswahl nimmt diese Projekte ins Prüfprofil des einzelnen Laufs auf.

## Folgeproben aus dem Prüfbericht

Unter **Nächste sinnvolle Probe** startet **Folgeprobe starten** einen eigenen Lauf. Der neue Bericht übernimmt die konkrete Frage und den Projektkontext des ursprünglichen Berichts. Beide Berichte bleiben über den Verlauf erreichbar. Benannte Python- und Node-Testdateien oder Beispiele aus dem Checkout lassen sich gezielt ausführen. Für weitergehende Fragen kennzeichnet der Bericht, ob das tatsächlich ausgeführte Verfahren die Frage beantwortet.

Für Nakama und ein aus Kajuto ausgewähltes Neon Coil kann der Bericht eine Saisonprobe vorschlagen. Zwei automatisierte Spielclients spielen im konfigurierten Docker-Labor eine vollständige Grid-Dominion-Partie. Dazu werden die benötigten versionierten Spielquellen aus dem lokalen Checkout und die geprüften Laufzeitpakete auf den konfigurierten Docker-Rechner übertragen. Ein Laboradapter trägt die bestätigten Ergebnisse in einer privaten Nakama-Übungssaison ein. Beide Konten lesen die Tabelle unabhängig. Die offizielle Saisonliga des Spiels wird zusätzlich abgefragt. Erforderlich sind die vorbereiteten Nakama-Images für das geprüfte Release und der verfügbare lokale Projektordner. Die reguläre Dateivorschau umfasst auch die Dateien der Folgeprobe.

Der Folgebericht der Übung bietet die nächste Probe für die **offizielle Saisonrangliste** an. Im isolierten Neon-Coil-Server erhalten zwei Testkonten die Qualifikation als Startbedingung. Der Ligadienst setzt ein Duell an, beide Konten checken ein und zwei Spielclients spielen im verfügbaren Dominion-Raum. Die Probe erfasst die Besetzung und liest den nativen Wertungsbeleg sowie die offiziellen Ranglisten vor und nach dem Spiel. Sie vergibt selbst keine Ligapunkte. Zwei leere Tabellen belegen keine erfolgreiche Wertung.

## Reife, Qualität und Sicherheit

Jede neue Probe speichert den GitHub-Stand mit Erstellungsdatum, Sternen, letztem Push, Archivstatus, Aktivität der letzten 90 Tage und jüngstem stabilen Release aus den 30 abgerufenen Veröffentlichungen. Bei mehr als 100 Commits erscheint eine Untergrenze. Der Bericht verbindet diese Angaben mit Quellenauszügen, eigenen Testdateien des Repos, Workflows und tatsächlich ausgeführten Proben. Sterne beschreiben die Verbreitung. Für das Eignungsurteil zählen überprüfte Funktionen und der konkrete Projektbedarf.

Die passive Sicherheitsprüfung gleicht bis zu 100 festgelegte Paketversionen aus unterstützten npm-, Go-, Python- und Rust-Projektdateien mit OSV ab. Hinzu kommen öffentliche Repository-Advisories auf GitHub und Fundstellen in bis zu zwölf Containerkonfigurationen. Treffer zeigen Paketversion, Meldung und Prüfgrenze. Der Bericht unterscheidet fehlende Daten, keine bekannten Treffer und ungeklärte Erreichbarkeit im Zielbetrieb. Die KI begründet ihren Wartungsausblick mit den datierten Signalen. [OSV-Abgleich](https://google.github.io/osv.dev/api/post-v1-querybatch/)

## Prüfbereich und Ausführung

Der Node-Dienst bindet an die lokale Loopback-Adresse. SQLite hält Profile und Berichte. Jeder Lauf hat einen eigenen Ordner unter `.labor/proben` mit Checkout und Quellenarchiv. Eine optionale lokale `.env` setzt `LAB_HOME`, `LAB_PORT` und `LAB_DOCKER_CONTEXT`. Wer einen entfernten Docker-Rechner wählt, überträgt das öffentliche Quellenarchiv dorthin. Der lokale Dienst speichert das Profil und startet die gewählte Anbieter-CLI auf deinem Rechner. Der Bau des vorbereiteten Images lädt die festen Testwerkzeuge herunter.

Der Labordienst klont und liest Git-Objekte. Repositorycode läuft als unprivilegierter Benutzer in einem kurzlebigen Linux-Container mit abgeschaltetem Netzwerk, festem Zeitlimit, begrenztem RAM und temporärem Dateisystem. Der KI-Anbieter erhält begrenzte Textauszüge. Die KI kann das Testergebnis weder setzen noch nachträglich ändern.

| Projektaufbau | Ausführbare Prüfung |
| --- | --- |
| Python | Pytest mit Python 3.14, NumPy, SciPy, SoundFile und FFmpeg aus dem Laborimage. Fehlende projektspezifische Pakete stehen im Protokoll. |
| Node.js | Testskript aus package.json oder erkannte Node-Testdateien. Bei unterstütztem npm-Lockfile werden öffentliche Tarballs per SHA-512 geprüft und im Container offline mit deaktivierten Installationsskripten eingerichtet. |
| Go und Rust | Go-Tests bzw. Cargo-Tests ohne Netz, sofern das entsprechende offizielle Docker-Image im gewählten Kontext vorhanden ist. Fehlende Images werden im Bericht ausgewiesen. |
| MimVox | Zusätzlich ein echter deutscher Textimport mit Prüfung von Wortzahl, Kapitel und vollständig erhaltenem Text. |
| Nakama | Fünf eigenständig ausführbare Go-Pakete des Checkouts und eine separate Spielprobe mit dem offiziellen, bei dieser Probe ermittelten stabilen Release-Image (am 5. Dezember 2026 Version 3.42.0). Zwei Laborkonten prüfen Rangliste, Konsolenstartseite und wechselseitige Nachrichten in einer gemeinsamen Partie mit PostgreSQL in einem kurzlebigen internen Docker-Netz. Die Images bereitet `npm run runner:prepare -- --nakama` im konfigurierten Kontext vor. |
| Dokumentierte Demos | Einfache README-Aufrufe wie `python examples/demo.py` sowie dokumentierte Node-, npm-, Go- und Cargo-Beispiele laufen im isolierten Container mit Zeitlimit. |
| Weitere Aufbauten | Quellenauswertung mit ausdrücklicher Kennzeichnung der fehlenden Laufzeitprobe. |

Der Runner wählt bei gemischten Projekten ein Testverfahren. Desktop-Oberflächen, GPU-Modelle und Hörqualität brauchen eine eigene praktische Probe. Der gespeicherte Bericht unterscheidet Testfehler, ausgebliebene Ausführung und fehlendes KI-Urteil. Quelldateien und begrenzte Logauszüge bleiben für die Nachprüfung erhalten. Gleichzeitige Starts werden abgefangen. Ein nach einem Neustart aufgefundener unterbrochener Lauf ist als abgebrochen sichtbar.

## MCP für KI-Clients

Der gebündelte stdio-Server nutzt das offizielle TypeScript-SDK v2 und unterstützt die [MCP-Revision 2026-07-28](https://modelcontextprotocol.io/specification/versioning). Während das Prüflabor läuft, verbindet der MCP-Client sich über folgenden Prozesseintrag. Der absolute Skriptpfad für diesen Rechner steht auch unter „Prüfprofil“.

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
| get_workspace | Projekte, Fragen, Repo-Zuordnungen und gespeicherten Stand lesen |
| save_repository | GitHub-Fund merken und optional einem Projekt oder einer Frage zuordnen |
| get_repository_updates | GitHub-Stand mit der letzten ausgeführten Probe vergleichen |
| add_project_question | Offene Frage zu einem bestehenden Projekt ergänzen |
| import_kajuto_projects | Lokales Kajuto-Portfolio mit der Sammlung abgleichen |
| record_project_fit | Einsatzvorschlag mit bestehendem Prüfbericht, Projektquelle und nächster Probe speichern |
| get_profile | Hinterlegte Interessen, Projekte und Anbieter lesen |
| set_profile | Interessen, Projekte und Anbieter für die nächste Probe setzen |
| start_evaluation | GitHub-Link übergeben, Lauf-ID sofort erhalten |
| list_evaluations | Vorhandene Proben und ihren Status lesen |
| get_evaluation | Mit der Lauf-ID den Fortschritt oder den abgeschlossenen Bericht abrufen |

`npm test` prüft unter anderem die Profilspeicherung, konkurrierende Starts und den Aufruf aller elf Werkzeuge mit einem auf die aktuelle Revision festgelegten MCP-Client.

Mit `npm run test:ui` prüft ein echter Chromium-Browser das Speichern des Profils, die Linkeingabe und den Beispielbericht in einem temporären Labor. Der Test verwendet installiertes Google Chrome. `CHROME_PATH` kann auf ein anderes Chromium-Programm verweisen.
