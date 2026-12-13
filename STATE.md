# IsItWorth2Use

## Übergabe

13. Dezember 2026 · **[Lokale Werkbank](http://127.0.0.1:4382/#vm) 0.1.10 prüft Webformulare und Server in der VM. [Hindsight](http://127.0.0.1:4382/#vm/89ac3cea-a183-4f5e-a5c6-3c816ef684dc) fand nach einem Neustart beide Fakten an erster Stelle.** [Ablauf und Grenzen](README.md#browser-and-server-checks)

1. Umgesetzt. Für geeignete statische Seiten, npm, Vite und FastAPI wählt die KI eine belegte Aufgabe. Die Werkbank startet den Dienst, sperrt für die Prüfung den externen Netzzugang der beiden Gastkonten und prüft zwei vorab definierte Ergebnisse. Ein Formular wird im Gastbrowser bedient, eine API über lokale Anfragen geprüft. Speicherproben lesen nach einem Neuladen oder Dienstneustart erneut. Für Hindsight sind Startweg und Prüfziel vorgegeben, Codex wählte hier die Inhalte. Eigene Befehle ersetzen die Automatik. Mehrere gekoppelte Dienste, Anmeldungen und freie Navigation sind nicht abgedeckt.
2. Geprüft. Hindsight `46cdfe528a` lief in einer frischen Ubuntu-VM mit eingebettetem PostgreSQL, lokalem ONNX-Modell und ohne generierendes Sprachmodell. Beide Fragen waren vor dem Schreiben erfolglos. Nach zwei bestätigten Schreibvorgängen und einem Dienstneustart mit lokalem Modellcache stimmten die ersten Treffer für die Fahrradausstellung und den Starkregenalarm. Die zufälligen Codes standen nur in den gespeicherten Fakten. 2,6 Minuten einschließlich Einrichtung. Codex empfiehlt diesen engen Einsatz. Ähnliche Fakten, Langzeitverhalten und generierte Antworten bleiben offen. Dienst beendet und VM anschließend heruntergefahren. Rund 4,8 GiB bleiben für Folgeproben erhalten. Neue Dienstproben fahren die VM automatisch herunter.
3. Geprüft. Vier eigene Testanwendungen im separaten VM-Labor bestanden jeweils zwei Beispiele (Aufgabenliste nach Neuladen, FastAPI mit SQLite nach Neustart, Vite-Formular, npm-Rechen-API). Wiederanlauf mit erhaltener Testdatei geprüft, beide temporären VMs entfernt. 162 Tests, Browserablauf, CLI, MCP und Installertest bestanden, letzter Paketbau mit Installertest 0,07 Minuten. Die installierte Version zeigt die Empfehlung vor den Details, dynamische Ressourcen und beide Treffer auf Desktop und Mobilgerät. Die allgemeine mobile Navigation blieb außerhalb dieses Umbaus. Berichts- und Gesprächsprüfsummen nach Aktivierung unverändert. Kein öffentlicher Rollout.

## Vorheriger Stand zur automatischen Nutzungsprobe

13. Dezember 2026 · **[Lokale Werkbank](http://127.0.0.1:4382/#repos) 0.1.9 wählt bei neuen Proben eine belegte Aufgabe aus und prüft zwei vorher festgelegte Erwartungen.** [Bedienung und Grenzen](README.md#automatic-use-case-checks)

1. Umgesetzt. Der gewählte KI-Anbieter schlägt Aufgabe, Quellenzitat, Beispiel, Kontrolle und erwartete Ergebnisse vor. Die Werkbank prüft Quelle und Einstiegspunkt, speichert den Plan und vergleicht Text oder JSON außerhalb des Prüflings. Für kleine lokale Befehle und exportierte Funktionen in unterstützten Umgebungen. Eigene VM-Befehle, Folgeproben, Archivprüfungen und reine Quellanalysen bleiben separat. Die Beispiele verändern den persönlichen Bedarf nicht. Kosten des zusätzlichen KI-Aufrufs und tatsächlich gesparte Arbeitszeit wurden nicht gemessen.
2. Praktisch geprüft mit Codex in einem separaten Labor. Bei `sindresorhus/camelcase` (`328428291b`) lief das npm-Testskript wegen fehlendem `xo` nicht durch. Beide direkt geprüften Umwandlungen stimmten. Bei `un33k/python-slugify` (`1993bc32d5`) scheiterte zuerst der direkte Start von `__main__.py`. Nach der Korrektur auf Modulstart wurden in einer frischen Lima-VM dieselbe Revision, dieselben zwei Eingaben und Sollwerte geprüft. Beide Ausgaben stimmten, 141 Projekttests bestanden, fünf übersprungen. Beide Test-VMs entfernt. Die Berichte blieben im Testlabor, die persönliche Sammlung blieb unverändert.
3. Geprüft. 154 Tests, Browserablauf, CLI, installierter MCP-Server und lokaler Installertest bestanden. Die neue Gegenprobe lässt null von zwei Treffern trotz Exit 0 offen. Die Bildprüfung führte zu konkreten Ausgaben und Einheiten in der Werkzeugzeile, besser lesbaren Links, Vergleich und Grenzen. Die mobile Filterfläche und allgemeine Navigation bleiben außerhalb dieses Umbaus. Paketbau mit Installertest zuletzt rund 0,06 Minuten. Lokal aktiviert, Prüfsummen von Berichten, Entscheidungen und Gesprächen unverändert. Kein öffentlicher Rollout.

## Vorheriger Stand zum Produktreview

13. Dezember 2026 · **[Produktreview und Gap-Analyse](docs/produktreview-2026-12-13.md).** Die Werkbank nimmt viel Einrichtungsarbeit ab. Den entscheidenden Nutzentest muss der Anwender häufig noch selbst entwerfen.

1. Geprüft. Produktverlauf, Teamentscheidungen und lokaler Quellstand 0.1.8 mit fünf gespeicherten Fällen abgeglichen. Die stärksten Belege kamen aus einer angepassten VM-Folgeprobe und einem separaten Vergleich. Die aktive Zeitersparnis der Werkbank wurde noch nicht gemessen.
2. Nachgestellt. Eine VM-Folgeprobe mit null von zwei korrekten Treffern ergab bei erfolgreichem Befehlsende den technischen Status `Check passed`. Der gezielte MCP-Abruf übersah eine reine VM-Probe. 146 bestehende Tests, Browserablauf und lokaler Installertest bestanden. Der öffentliche Installer verweist weiterhin auf 0.1.2.
3. Vorgeschlagen, noch nicht beschlossen. Zuerst Soll und Ergebnis unabhängig vergleichen und denselben Befund über Werkbank, CLI und MCP anzeigen. Danach einen vollständigen Dateiversuch mit einem unbekannten Werkzeug erproben und die aktive Arbeitszeit gegen den üblichen KI-Auftrag messen. Keine App-Änderung und keine Veröffentlichung.

## Vorheriger Stand zur Aufgabensuche

12. Dezember 2026 · **Die lokale Werkbank 0.1.8 findet gespeicherte Proben über die Aufgabe und zeigt Ergebnis und Grenzen in der Werkzeugzeile.** [Werkbank](http://127.0.0.1:4382/#repos) · [Tachyon](http://127.0.0.1:4382/#vm/041b8737-421f-400b-a5ca-4435d2ea9f11) · [Teamempfehlungen](docs/DECISIONS.md)

1. Umgesetzt und geprüft. Werkbank, Sterneneingang und Verlauf durchsuchen lokal Fragen, frühere Befunde, Messungen und Grenzen. Die Suche kombiniert Wörter mit einem kleinen deutsch-englischen Wortschatz. „Tippfehler“, „Lindenmuseum“ und „typo-tolerant place search“ finden Tachyon ohne Projekt. Eine aufbewahrte VM führt zur editierbaren Folgefrage. Bei entfernter VM bleibt der alte Bericht lesbar und die neue Probe öffnet die Einrichtung.
2. Geprüft. Tachyons W-Fragen belegen zwei exakte Kontrollen und sechs korrekte erste Treffer bei Tippfehlern an zwei künstlichen Orten. Ein größerer Index mit ähnlichen Namen bleibt offen. SleepyToken zeigt den separaten Zeitvergleich. Die persönliche Punktewertung bleibt getrennt. Der fortgesetzte [Hindsight-Bericht](http://127.0.0.1:4382/#probe/bac5baf0-253e-46db-98fc-06a7ebcd91de) endet mit acht Importfehlern beim Einsammeln der Tests und ohne Codex-Urteil. Die Werkbank kennzeichnet die blockierte Prüfung. Das fehlende Docker-Image wurde mit dem mitgelieferten Dockerfile und einer temporären Konfiguration für öffentliche Downloads erstellt. Die vorhandene Docker-Konfiguration blieb unverändert.
3. 146 Tests, Browserablauf und Installertest bestanden. Nach der Bildprüfung wurden mobil aufgeklappte Antworten sichtbar gemacht, gekürzte Befunde verbessert und getestete Revision und spätere Veröffentlichung getrennt. Die installierte Version wurde mit den vorhandenen Daten hell und dunkel geprüft. Prüfsummen der gespeicherten Berichte, Messungen und Gespräche vor und nach dem Update stimmen überein. Kein öffentlicher Rollout.

## Vorheriger Stand zur Folgeprobe

11. Dezember 2026 · **Die lokale Werkbank 0.1.7 startet Folgeproben aus dem Berichtschat in derselben VM.** [Tachyon mit Folgeprobe und aktualisierter Empfehlung](http://127.0.0.1:4382/#vm/041b8737-421f-400b-a5ca-4435d2ea9f11).

1. Aus einer neuen Frage oder einer früheren Antwort schlägt Codex ein Erfolgskriterium und einen editierbaren Gastbefehl vor. Erst der Startknopf führt ihn unter dem vorhandenen Gastkonto an der gespeicherten Revision aus. Frühere Schritte, Prüfergebnis und Empfehlung bleiben erhalten. Die Folgeprobe speichert Frage, Befehl, Ausgabe und begründeten Vorher-nachher-Vergleich. Das erneute Anfordern einer fehlgeschlagenen Auswertung wiederholt nur den KI-Aufruf.
2. Der Test lief aus dem Chat im Browser auf der vorhandenen Tachyon-VM an Revision `92d08459fb`. Der Entwurf wurde vor dem Start auf den tatsächlich vorhandenen Zweizeilenindex festgelegt. Bei beiden exakten Kontrollen und allen sechs Varianten stimmten erster Treffer und Koordinaten. Pro Name wurden Auslassung, Ersetzung und Vertauschung benachbarter Buchstaben geprüft. Codex behält die Empfehlung für einen Pilotversuch bei und erweitert sie auf diese Fälle. Ähnliche Namen in einem größeren Index bleiben offen.
3. 142 automatisierte Tests, Installerprüfung und Browserablauf bestanden. Die neue Empfehlung, der alte Entscheid und die Gastprotokolle blieben nach Neuladen und lokalem Update abrufbar. Die Bildprüfung führte zu kürzeren Überschriften, sichtbaren Trefferzahlen, Zeitangaben und einer verständlichen Anzeige bei gleichbleibendem Urteil. Fragen und Gastprotokolle behalten ihre Originalsprache, die Bedienelemente sind englisch. Öffentlicher Installer unverändert.

## Vorheriger Stand zum Berichtschat

11. Dezember 2026 · **Die lokal installierte Werkbank 0.1.6 bewertet praktische VM-Proben und bietet einen auf den jeweiligen Bericht begrenzten Codex-Chat.** [Tachyon-Bericht mit Prüfausgabe und Gespräch](http://127.0.0.1:4382/#vm/041b8737-421f-400b-a5ca-4435d2ea9f11).

1. Neue VM-Proben erfassen README und ausgeführte Schritte. Rust-Projekte erhalten einen Cargo-Test und Python-Pakete mit erkannten Tests einen pytest-Lauf. Eine aufbewahrte VM mit reinem Checkout kann direkt im Bericht praktisch geprüft werden. Der gewählte KI-Anbieter beurteilt danach anhand der gespeicherten Belege den geprüften Einsatz, Grenzen und die nächste geeignete Probe. Alte Berichte können einzeln bewertet werden.
2. VM- und Standardberichte haben einen eigenen Codex-Chat. Empfehlungen, Quellen, Gespräch und Fehlversuche werden lokal gespeichert. Codex erhält Berichtsdaten und jüngste Gesprächsbeiträge und arbeitet ohne VM-Zugriff. Die Werkbank zeigt die KI-Empfehlung mit dem dazugehörigen Anwendungsfall. Die ältere Bewertungslogik für persönliche Projekte bleibt getrennt.
3. Der laufende Tachyon-Checkout bestand bei Revision `92d08459fb` alle 38 Integrationstests. Ein eigener CLI-Test baute einen Index aus zwei CSV-Zeilen und fand für beide synthetischen Orte die erwarteten Namen und Koordinaten als ersten Treffer. Codex empfiehlt einen Pilotversuch für diesen Anwendungsfall. HTTP-Kompatibilität, Suchqualität auf echten Daten und Last blieben offen. Zwei echte deutsche Rückfragen mit Folgekontext, Quellen, Neuladen und getrenntem Standardbericht geprüft. Eine frische Python-VM installierte das PyPA-Beispielpaket, erkannte den Test und bestand ihn; anschließend aufgeräumt. Die Tachyon-VM bleibt verfügbar. 140 automatisierte Tests, Browser- und Installerprüfung bestanden. Bei der UI-Abnahme wurden Belegbeschriftungen, Markdown-Darstellung, mobile Gesprächslänge und Reihenfolge von Ergebnis und Aktionen verbessert. Lokale Installation, keine öffentliche Auslieferung in diesem Schritt.

## Vorheriger Stand zum VM-Labor

11. Dezember 2026 · **Werkbank 0.1.5 ist lokal installiert. Öffentliche Repositories lassen sich in einer eigenen Ubuntu-VM ausprobieren.** [VM-Labor](http://127.0.0.1:4382/#vm) · [gespeicherte MDN-Probe](http://127.0.0.1:4382/#vm/73b8d6e4-adfd-44a6-834b-6c091119ef76).

1. „VM trial“ übernimmt eine GitHub-Adresse. Lima 2.3+ startet eine separate VM ohne Host-Verzeichnisse oder SSH-Agent. Die Werkbank klont im Gast und erkennt npm, installierbare Python-Projekte und statische HTML-Demos. Eigene Installations-, Prüf- und Demobefehle laufen unter einem unprivilegierten Gastkonto. HTTP-Demos erhalten einen lokalen Browserzugang. Die Berichte erscheinen bei Repository, Werkbank und Verlauf.
2. Speicheransicht und Prüfbericht führen zur Dateivorschau mit belegten Blöcken. Löschen entfernt ausschließlich die zugehörige VM. Das Urteil über einen Test, Revision und Ausgabe bleiben gespeichert. Wiederverwendbare Basisdateien und Lima bleiben auf dem Rechner. Bei dieser Installation belegt der gemeinsame Lima-Cache rund 2,4 GiB. VM-Berichte erzeugen keinen KI-Score und werden nicht an den Community-Pool gesendet.
3. Auf dem Apple-Silicon-Mac lief die MDN-Demo im Browser. Nach dem Aufräumen waren alle Instanzdateien entfernt, im installierten Lauf zuvor 1,84 GiB belegt. In einer getrennten VM wurde Click aus dem Quellcode installiert und über seinen CLI-Runner geprüft. Ein abgebrochener VM-Start ließ sich ebenfalls aufräumen. 137 Tests, Browsertest und Installertest bestanden. Browserabnahme führte zu Korrekturen bei Versuchszahl und Befund, Kompaktansicht und Löschbestätigung. Vorhandene Standardberichte waren nach dem lokalen Update inhaltsgleich. Der öffentliche Installer wurde in diesem Schritt nicht veröffentlicht.

## Vorheriger Stand zur Nutzenprüfung

10. Dezember 2026 · **Die lokale Werkbank 0.1.4 zeigt in jedem Prüfbericht Nutzen, Installation und Nutzenmessung vor der Projektentscheidung.**

1. Der Einstieg funktioniert mit leerem Portfolio. README und belegte KI-Antworten erklären Nutzen und Installation. Befehle sind kopierbar, ihr Quellenlink führt zum geprüften Stand. Für alte Berichte werden neue README-Felder aus dem gespeicherten Git-Objekt gelesen. Fehlende Angaben bleiben sichtbar.
2. Der Messvorschlag nennt Aufgabe und Erfolgskriterium. Eine in der Probe beobachtete Wirkung braucht einen Beleg im ausgeführten Test. Separate lokale Messungen werden beim passenden abgeschlossenen Bericht gespeichert, mit Datum, Revision, Methode, erwartetem Ergebnis, Ausgabe und Grenze. Sie verändern weder ursprüngliche Bewertung noch Community-Beitrag.
3. Die lokale SleepyToken-Probe verwendete das Linux-ARM64-Release 1.0.4 mit geprüfter Prüfsumme, zwei künstliche deutsche Notizen und null eigene Projekte. Zwei von drei Ideen erkannt, doppelte Aufgabe auf Platz eins. Ein kurzer Lauf mit fest programmiertem Testagenten erzeugte die geprüfte CSV-Datei und einen Morgenbericht. Reale Zeitersparnis und Verbrauch eines KI-Kontingents bleiben offen. Ein gesonderter Codex-Lauf lieferte eine quellengestützte Anleitung und eine messbare Aufgabe. 134 Tests, Installer und Browserprüfung bestanden. Kopieren, Beleganzeige und Darstellung bei großer Schrift wurden im installierten Bericht geprüft. Der öffentliche Installer ist weiter 0.1.2.

## Vorheriger Stand zur Kommandozeile

10. Dezember 2026 · **Der lokal installierte Befehl `isitworth2use` unterstützt in Version 0.1.3 Repository-Verwaltung, Proben und eine englische Agentenhilfe.**

1. `repo add/list/get/update/delete/restore` verwendet dieselben Daten und Entscheidungen wie die Werkbank. `delete` und `archive` archivieren mit Grund. Berichte und Prüfdateien bleiben erhalten. `project list` liefert die Projekt-IDs für die Zuordnung.
2. `trial start/list/get/cancel` verwendet den bestehenden lokalen Probendienst. `help agent --json` beschreibt Eingaben, Schreibwirkungen, Rückgabecodes und die Abfrage laufender Proben. Befehls- und Gruppenhilfe funktionieren ohne Server. [Anleitung](README.md#terminal-and-agent-commands).
3. 132 Tests, der Browserlauf und der Installertest bestanden. Ein isolierter CLI-Lauf prüfte Start, Abbruch, Berichtsabruf und Erhalt des Berichts beim Archivieren. Der installierte Launcher zeigte die Agentenhilfe und las zwei vorhandene Repositories. Die laufende persönliche Probe wurde beim lokalen Update nicht unterbrochen. Der öffentliche Installer liefert weiterhin 0.1.2.

## Vorheriger Stand zum öffentlichen Installer 0.1.2

9. Dezember 2026 · **Werkbank 0.1.2 ist über den [öffentlichen Installer](https://isitworth2use.moinsen.dev/install) verfügbar und lokal installiert.**

1. Der öffentliche Installer enthält die neun W-Fragen im Prüfbericht, die Prüfung der Docker-Umgebung vor der Ausführung und die Werkzeugzeilen mit Zweck, Testergebnis und persönlicher Entscheidung. Installationsseite, Startseite und die Meldung im Terminal erklären die Vorbereitung direkt im Bericht.
2. 131 automatisierte Tests, Browserprüfung und lokaler Installertest bestanden. Zwei Builds erzeugten identische Prüfsummen. Das [Archiv 0.1.2](https://isitworth2use.moinsen.dev/downloads/isitworth2use-0.1.2.tar.gz) hat SHA-256 `2a04a5c372e3e8cbd8134aa4cb646e315ca0e7e646fc41fefe8b56836a950762`. Der öffentliche Download war von zwei Rechnern bytegleich. Neuinstallation, MCP-Verbindung und Update von 0.1.1 erfolgreich. Im Update-Test blieben Datenbank und Beispielbericht identisch. Auch der gespeicherte Bericht der lokal laufenden Werkbank blieb beim Update inhaltsgleich.
3. Der Pooldienst nutzt weiterhin sein Datenvolume und den bestehenden Tunnel. Datenbankprüfung erfolgreich, zwei Repositories und sechs gespeicherte Beiträge vor und nach dem Wechsel. Die vorherige Serverfassung und ihre Auslieferungsdateien sind auf dem Betriebshost gesichert.

## Vorheriger Stand zur lokalen Werkbank

9. Dezember 2026 · **Die lokale Werkbank prüft vor der Ausführung die Testumgebung und zeigt Zweck, Praxisergebnis und persönliche Entscheidung in der Werkzeugzeile.**

1. Nach dem Checkout prüft eine in der App gestartete Probe die für ihr Testverfahren benötigten Docker-Images. Bei fehlenden Images kann man die Umgebung vorbereiten und denselben Lauf fortsetzen, nur die Quellen analysieren oder die Probe beenden. Ist Docker unerreichbar, lässt sich die Verbindung erneut prüfen. Der Bericht hält die Wahl fest.
2. Der frühere Magnitude-Bericht ist nach der lokalen Aktualisierung inhaltsgleich. Im geöffneten Tab sind der dokumentierte Nutzen für lokale Modelle, das fehlende Docker-Image und die persönliche Entscheidung getrennt lesbar. Auf dem Handy stehen Testergebnis und Entscheidung vor der Bewertung.
3. 131 automatisierte Tests, Browserlauf und Installertest bestanden. Ein getrenntes Testprojekt erkannte im tatsächlichen Docker-Kontext das fehlende Image. Die Quellenanalyse endete ohne Ausführung und Score. Mit simuliertem Image-Bau lief anschließend in einer separaten Probe ein echter Node-Test unter derselben Laufkennung. Auch Abbruch, Neuinstallation, schmale Darstellung und große Schrift geprüft. Diese Fassung ist lokal installiert.

## Vorheriger Stand zu den W-Fragen

9. Dezember 2026 · **Die lokale Werkbank zeigt die neun W-Fragen auch direkt im Prüfbericht.**

1. Wer einen Bericht öffnet, sieht sofort Zweck, Problem und tatsächlichen Testumfang. Sechs weitere Fragen sind aufklappbar. Die Antworten beziehen sich auf die Quellen und Ergebnisse dieser Probe. Neue KI-Einschätzungen können die Antworten mit einem überprüfbaren wörtlichen Beleg aus README oder Quellcode erläutern.
2. Der Magnitude-Bericht zeigt den dokumentierten Nutzen für lokale KI-Inferenz und das fehlende Docker-Prüfimage. Die bestehende Bewertung und die restlichen Berichtsdaten blieben beim Nachlesen der historischen README anhand ihres Commits identisch.
3. 127 Tests, der Browserlauf und der Installertest bestanden. Den vorhandenen Bericht aus der Historie der lokal installierten Fassung auf Desktop, Mobilgerät und mit großer Schrift geöffnet. Alle neun Fragen und der Quellenlink zur geprüften Revision waren erreichbar. Die Änderung ist lokal installiert. Der öffentliche Installer ist weiterhin die bisherige 0.1.1.

## Vorheriger Stand zur Erklärung des Prüfablaufs

9. Dezember 2026 · **Die [Startseite](https://isitworth2use.moinsen.dev/) erklärt, was eine Probe vom öffentlichen GitHub-Link bis zur Projektentscheidung tatsächlich übernimmt.**

1. **Ablauf.** Nach der einmaligen Vorbereitung startet „Run trial“ den Checkout, die Sichtung von README und Quellcode, unterstützte Installationen und praktische Tests oder Demos. Für die zusätzliche Einschätzung von Qualität und Projekteignung braucht es eine angemeldete Anbieter-CLI. Eine belegte Projektfrage ermöglicht einen Score. Bei fehlender Evidenz bleibt er offen.
2. **Praxisabgleich.** Die gespeicherten Prüfberichte enthalten sowohl eine erfolgreiche Installation mit 33 bestandenen Tests bei CorvinOS als auch einen durch fehlendes `pnpm` blockierten Standardlauf bei SpacetimeDB. Das öffentliche Beispiel nennt die tatsächlich von zwei Clients gelesenen Werte 42 und 17 in der Nakama-Demo v3.42.0. Individuelle Installationsverfahren und beliebige Quellcode-Reparaturen sind vom automatisierten Ablauf nicht abgedeckt.
3. **Veröffentlichung.** 125 Tests und die Browserprüfung bestanden. Die neue Seite, der Sprung zum Nakama-Ergebnis und der Installer wurden live bei 320 und 1.360 Pixeln geprüft. Das öffentlich ausgelieferte HTML und CSS stimmen bytegenau mit dem Checkout überein.

## Vorheriger Stand zum öffentlichen Repository

9. Dezember 2026 · **Das [GitHub-Repository](https://github.com/moinsen-dev/IsItWorth2Use) ist öffentlich.** Die [Startseite](https://isitworth2use.moinsen.dev/) verlinkt es unter „GitHub repository“.

1. Vor dem Sichtbarkeitswechsel hat Gitleaks alle 39 auf GitHub veröffentlichten Commits geprüft und keine Zugangsdaten gemeldet.
2. Ohne Anmeldung antworteten Repository, API und README mit HTTP 200. Git meldete den Hauptbranch auch ohne Zugangsdaten zurück.
3. Die Startseite ist aktualisiert. 125 Tests und die Browserprüfung bestanden.

## Vorheriger Stand zur Produktseite

9. Dezember 2026 · **Die [öffentliche Startseite](https://isitworth2use.moinsen.dev/) erklärt IsItWorth2Use als lokale Werkbank für GitHub-Proben.** Eine Beispielfrage zur Multiplayer-Rangliste führt zu den [öffentlichen Nakama-Ergebnissen](https://isitworth2use.moinsen.dev/?q=heroiclabs%2Fnakama#community). Besucher können den [Installer](https://isitworth2use.moinsen.dev/install) gleich öffnen. Der verlinkte [Projektcode auf GitHub](https://github.com/moinsen-dev/IsItWorth2Use) erfordert Repository-Zugriff.

1. **Umgesetzt.** Die englische Seite führt von der Projektfrage über Testbericht und begründeten Score zur Entscheidung. Das Beispiel zeigt erwartete Werte. Den aktuellen Befund liefert die Suche. Die Installationsanleitung nennt Voraussetzungen und beschreibt den Start der ersten lokalen Probe.
2. **Veröffentlicht.** Bestehenden Pooldienst mit der neuen Seite aktualisiert. Der neue öffentliche Stylesheet-Pfad ist für GET und HEAD auf dem Produkthost freigegeben. HTML und CSS stimmen auf zwei Rechnern mit dem lokalen Stand überein. Installer 0.1.1 und öffentliche Ergebnisse beim Vergleich bytegleich.
3. **Geprüft.** 125 Tests, Browserlauf und lokaler Installertest bestanden. Live auf 320 und 1.360 Pixeln Beispiel, Suche, Installation und Rücknavigation geprüft. Der Sichttest führte zu einem besser lesbaren GitHub-Hinweis und einem eigenen Schritt für die erste Probe. GitHub antwortet Besuchern ohne Zugriffsrecht mit 404. Cloudflare beantwortete optionale Browser-Vorladeanfragen mit 503. Die anschließenden Navigationen lieferten 200.

## Vorheriger Stand zum öffentlichen Installer 0.1.1

8. Dezember 2026 · **[Installer 0.1.1 ist öffentlich](https://isitworth2use.moinsen.dev/install).** Die Installationsseite erklärt das Update und die optionale GitHub-Verbindung für Proben. Wer die Werkbank bereits nutzt, stoppt sie und führt den gleichen Installationsbefehl erneut aus.

1. **Veröffentlicht.** [Installationsskript](https://isitworth2use.moinsen.dev/install.sh) und [Paket](https://isitworth2use.moinsen.dev/downloads/isitworth2use-0.1.1.tar.gz) auf zwei Rechnern per HTTPS gegen den lokalen Build geprüft. Paket-SHA-256 `bda3c0217c28556920aefed7e0f662b15909220de14da6fcff5e8ad4bf8c64df`. Nur der versionsgebundene Downloadpfad für diesen Host hat sich in der Cloudflare-Regel geändert. Bisheriges Container-Image und freigegebene Dateien auf dem Host für eine Rückkehr gesichert.
2. **Update praktisch geprüft.** Öffentliche 0.1.0 in einem getrennten Benutzerverzeichnis installiert, Beispielbericht und Nakama gespeichert, die bestehende GitHub-Verbindung mit Kontokennung und Anmeldenamen nachgebildet. Der öffentliche Installer 0.1.1 hat die Datenbank bytegleich übernommen. Die installierte Werkbank und `prepare --nakama` haben die Identität und je vier Abfragen über die echte GitHub CLI geprüft. Beide erkannten Nakama `v3.42.0`. Bei der Vorbereitung wurden Docker-Befehle protokolliert, keine Images erneut gebaut oder heruntergeladen. Die vorherige echte Spielprobe ist unten verlinkt.
3. **Abgenommen.** 125 Tests, Browserprüfung, lokaler und öffentlicher Installertest inklusive MCP, schmaler und breiter Ansicht, Neuinstallation, Prüfsummenfehlern und Dateikonflikten bestanden. Das Datenvolume blieb bestehen, Datenbankprüfung erfolgreich, öffentliche Ergebnisse unverändert. Private Routen extern gesperrt. Ungültige Beiträge abgewiesen. [Betriebsanleitung](deploy/pool/README.md).

## Vorheriger Stand zur GitHub-Anmeldung

8. Dezember 2026 · **Die laufende Werkbank nutzt die GitHub-Anmeldung für Proben.** [GitHub-Einstellungen](http://127.0.0.1:4382/#profil/github) · [Nakama-Probe](http://127.0.0.1:4382/#probe/4152030a-06a7-41f4-b5f8-fc6cd01fbefd) · [Neon-Coil-Folgeprobe](http://127.0.0.1:4382/#probe/770af1c4-ed8f-44d5-8db9-08814faf9153).

1. **Ursache bestätigt.** Der angemeldete Sternimport verwendete GraphQL. Alle REST-Aufrufe der Probe liefen separat anonym. Bei der Diagnose waren anonym 0 von 60 Anfragen frei, angemeldet 4.969 von 5.000. Proben, Nakama-Vorbereitung, Änderungs- und Archivprüfungen sowie die lokale Sichtbarkeitsprüfung nutzen jetzt die verbundene GitHub CLI. Der Bericht hält die verbliebenen REST-Anfragen zum Prüfzeitpunkt fest. Kontowechsel und abgelaufene Anmeldung führen zu einem Hinweis ohne anonymen Ersatzversuch.
2. **Praktisch geprüft.** Nakama `04259011`, Release `v3.42.0`, 4.956 von 5.000 REST-Anfragen frei. Fünf Go-Pakete und die Demo bestanden. [Der Pool](https://isitworth2use.moinsen.dev/v1/repos?q=nakama) hat je zwei positive Meldungen aus zwei Werkbänken desselben Macs. Er prüft unabhängig anonym und kann sein eigenes Limit erreichen. Die Neon-Coil-Folgeprobe blieb lokal. Nach einer Dominion-Partie mit `fbedd18f` meldeten beide Clients für dieselbe Übungssaison Alpha auf Rang 1 und Beta auf Rang 2 mit je einem Punkt. Die Werkbank zeigt 90/100 (Aufgabeneignung 5/5, Zuverlässigkeit 4/5, Einrichtung 4/5). Kein neuer Nachweis für die offizielle Liga.
3. **Abgenommen.** 125 Tests, Browserlauf, reale Anzeige bei 390 und 1.360 Pixeln, lokaler Installertest inklusive simulierter GitHub- und Docker-Aufrufe zur Vorbereitung. Alle 25 früheren Berichte sind bytegleich. Werkbank auf Port 4382 neu gestartet. [Zugriffsgrenzen](README.md#github-access-for-trials).

## Vorheriger Stand zum öffentlichen Installer

8. Dezember 2026 · **[Öffentlicher Installer 0.1.0](https://isitworth2use.moinsen.dev/install) aktiv.** [Teilnahme](README.md#install-the-public-workbench) · [Paket und Betrieb](deploy/pool/README.md#build-the-public-installer) · [Pool](https://isitworth2use.moinsen.dev/).

1. **Gebaut und veröffentlicht.** Terminal-Installer für macOS und Linux, x64 und ARM64. Die Installation benötigt weder Administratorrechte noch einen GitHub-Zugang. Sie prüft das Paket, ergänzt bei Bedarf Node.js 22.23.5 und startet die Werkbank mit der Community-Ansicht. Neue Nutzer entscheiden in den Einstellungen über die Freigabe. Daten und installierte Versionen liegen getrennt. Das Paket enthält 21 Laufzeitdateien inklusive MCP, Weboberfläche und Prüfhelfern. Die Laufzeitdateien sind einsehbar. Git-Historie, private Laborinhalte, der Pooldienst und der Import lokaler Spieltests fehlen im Paket.
2. **Praktisch geprüft.** Zwei frische Benutzerverzeichnisse ohne nutzbares Node.js und ohne GitHub-Anmeldung unter macOS ARM64 und Linux x64. Der Linux-Test hat mit dem ausgelieferten Befehl die Docker-Umgebung gebaut und [MimVox](https://isitworth2use.moinsen.dev/v1/repos?q=mimvox) geprüft. Textimport bestanden, Python-Suite blockiert. Beide Befunde zu Revision `99e04176` sind im Pool, in dessen SQLite-Datenbank und in Udis Werkbank sichtbar. Die Mac-Probe von Nakama blieb wegen des anonymen GitHub-Limits ohne bestätigte Sichtbarkeit lokal. Keine KI-Bewertung im Installationstest. Temporäre Labore und das temporäre Linux-Prüfimage entfernt.
3. **Abgenommen.** 119 Tests, regulärer Browserlauf, lokaler und öffentlicher Installertest einschließlich MCP, Kopierfunktion, Neuinstallation, beschädigtem Download und Dateikonflikt bestanden. Live-Ansicht bis 320 Pixel geprüft. Unveränderte Prüfsumme über Udis 25 alte Berichte. Das ausgelieferte Archiv hat 522066 Bytes und SHA-256 `e59869667c61330989df47eabfa97c7be6d97ce67f9a788f673807a052b2ca49`.

**Grenzen.** Intel-Mac und Linux ARM64 sind konfiguriert und noch nicht praktisch geprüft. Kein nativer Windows-Installer. Git, Python 3 und Docker kommen für eigene Tests separat hinzu. Die Prüfsummen stammen vom selben HTTPS-Dienst, es gibt keine unabhängige Signatur.

## Vorheriger Stand zum öffentlichen Community-Pool

8. Dezember 2026 · **[Community-Pool öffentlich über HTTPS erreichbar](https://isitworth2use.moinsen.dev/)**. [Persönliche Werkbank](http://127.0.0.1:4382/#community) · [Teilnahme](README.md#community-pool) · [Betrieb und Rücknahme](deploy/pool/README.md).

1. **Veröffentlicht und geprüft.** Eigener Cloudflare-Tunnel und eigener persistenter Pool auf dem Moinsen-Server. Keine veröffentlichten Docker-Ports. HTTP wechselt auf HTTPS. Die Bot-Prüfung blockierte maschinelle Zugriffe und hat jetzt eine auf die exakten Poolrouten, Methoden und den Host begrenzte Ausnahme. Private Routen am Dienst mit 404 und von außen mit 403 geprüft. Die persönliche App lauscht nur auf 127.0.0.1.
2. **Verbunden.** Die Werkbank und MCP verwenden standardmäßig den öffentlichen Pool. Neue Labore starten lesend. Udis [Freigabe](http://127.0.0.1:4382/#profil/sharing) ist für neue öffentliche Proben am HTTPS-Ziel aktiv. Alle 25 früheren Berichte haben dieselbe gemeinsame SHA-256-Prüfsumme wie vor dem Wechsel, null Altübertragungen. Der getrennte lokale Modus ist über `npm run start:local` geprüft.
3. **Praktisch bestätigt.** Eine frische Installation auf demselben Mac hat Nakama `0425901138d6e47a171dcca1350124270fd33d28` mit Go-Paketen und Zwei-Client-Demo `v3.42.0` in Docker geprüft, ohne KI-Urteil. Nach automatischer Einreichung und Neuerstellung des Containers zeigen die [öffentliche API](https://isitworth2use.moinsen.dev/v1/repos?q=nakama), die Werkbank und die Serverdatenbank ein Labor und zwei bestandene Prüfungen. Wiederholung unverändert, Manipulation abgewiesen, Datenbankprüfung bestanden. Testlabor entfernt. 119 Tests und Browserlauf grün. Live-Suche, Teilnahmehinweis, Einstellungen und mobile Ansicht bis 320 Pixel geprüft. Leere Seitenleiste entfernt und Skripteinfügung am Proxy mit `no-transform` unterbunden.

**Grenzen.** Das Werkbank-Repository ist privat. Die öffentliche Seite ist ohne Konto lesbar. Ein Testlabor belegt keine unabhängige zweite Person. Unangemeldete GitHub-Prüfungen können bei hoher Nutzung an das gemeinsame API-Limit stoßen. Der Pool führt keine fremden Tests aus und übernimmt keine persönlichen Bewertungen.

## Vorheriger Stand zum lokalen Community-Pool

8. Dezember 2026 · **[Community-Pool](http://127.0.0.1:4382/#community) lokal aktiv.** Die [Ansicht für Besucher](http://127.0.0.1:4383/) läuft auf einem getrennten Port. [Betrieb und Grenzen](README.md#community-pool). Entscheidung im Logbook unter „Projekt - IsItWorth2Use“, Abschnitt „Udis Entscheidung – Community-Pool, 8. Dezember 2026“.

1. **Umgesetzt.** Ein privates Labor pro Person unter dem eigenen Betriebssystemkonto mit eigener Sterneliste und eigener KI-Anmeldung. Optionale Schlüssel für Codex und Claude Code werden nur an den gewählten Bewertungsprozess weitergegeben. Neue Installationen starten lesend. Im persönlichen Labor ist die Freigabe für den lokalen Pool eingeschaltet. Die Freigabe ist an das Ziel gebunden. Die Prüfsumme über alle 25 alten Berichte blieb gleich. Kein Altbericht wurde übertragen.
2. **Praktisch geprüft.** Zwei getrennte Testlabore auf demselben Mac lieferten automatisch je einen erfolgreichen Go- und Demobefund für Nakama, Commit `0425901138d6e47a171dcca1350124270fd33d28`, Release `v3.42.0`. Dazu liefen echte Docker-Container ohne KI-Urteil. Eine dritte frische Probe aus einem separaten Labor befüllte den regulären lokalen Pool mit genau einem Labor. Die Testverzeichnisse wurden entfernt. 117 Tests sowie die erweiterte Browserprüfung bestanden. Suchergebnisse, Wechsel zur Werkbank, Freigabe, Berichtsbeleg und Ansicht bis 320 Pixel geprüft. Der Pool liefert für alle geprüften privaten API-Routen HTTP 404.
3. **Grenzen.** Keine Veröffentlichung im Internet. Für mehrere Rechner nur den eigenständigen Pooldienst per HTTPS bereitstellen. Die Signatur erkennt Wiederholungen eines Labors, belegt aber weder einmalige Personen noch die Richtigkeit fremder Messungen. GitHub-Limits können Aktualisierung und Sichtbarkeit verzögern. Für die Schlüsselprüfung wurden lokale CLI-Testprogramme mit künstlichen Schlüsseln verwendet.

## Vorheriger Stand zum Neon-Coil-Vergleich

7. Dezember 2026 · **[Neon-Coil-Vergleich in der Werkbank](http://127.0.0.1:4382/#repos/compare) aktiv.** [Messwerte und Bewertungsmaßstab](docs/neon-coil-backends-2026-12-07.md) und [lokaler Import](README.md#compare-separate-neon-coil-practice-tests) sind dokumentiert.

1. **Übernommen.** Zwei separate Übungsberichte mit jeweils frischer Partie und Wiederholung aus dem lokalen Vergleichsordner. Alle 23 vorherigen Berichte blieben laut SHA-256 unverändert. Der zweite Import erkannte beide vorhandenen Berichte. Der Spielcode blieb unverändert.
2. **Bewertet.** Die Werkbank und der konfigurierte MCP-Server zeigen Nakama 90, SpacetimeDB 75 und Supabase 70. Die Zusatzberichte prüfen Punkte, Wiederholung und Schreibrechte. Nur Nakama belegt auch Rang und Kontozuordnung. Das offizielle Duell bleibt getrennt. Die Übernahme bestätigt den Bedarf für die zwei zusätzlichen Repos und verknüpft sie mit Neon Coil.
3. **Geprüft.** 108 Tests und der isolierte Browserlauf bestanden. In der laufenden App wurden die Darstellung bis 320 px, Einzelwerte, Belege, Rücknavigation und alle sieben Berichtslinks geprüft. Die Browserprobe wartet jetzt auf das Ende des vorherigen simulierten Checkouts, bevor sie die nächste Probe startet. Für den Vergleich wurden die vorhandenen Messungen genutzt.

## Vorheriger Stand zur ersten echten Codex-Anfrage

7. Dezember 2026 · **Codex ist mit dem persönlichen Labor verbunden.** Der [Vergleich der drei Multiplayer-Backends für Neon Coil](docs/neon-coil-backends-2026-12-07.md) verlinkt die fünf neuen Prüfberichte und nennt den Speicherort der zusätzlichen Messwerte.

1. **Einrichtung geprüft.** Der lokale stdio-Server `isitworth2use` ist in Codex aktiviert und verwendet das Labor auf Port 4382. Ein angemeldeter Codex-Aufruf mit echter Modellantwort hat über MCP die Sterne durchsucht und eine Nakama-Probe gestartet. Die Startfreigabe galt nur für diesen Aufruf.
2. **Drei Partien geprüft.** Nakama erreicht 90/100 für die Übungsrangliste. Bei SpacetimeDB und Supabase blieben die regulären Proben wegen fehlendem `pnpm` bzw. der Größenbegrenzung ohne Score. Separate Tests mit eigenen Adaptern bestanden mit je zwei Clients. Die Zusatzbelege liegen außerhalb der Werkbank.
3. **Kontrollprobe bestanden.** Die lokale City League wertete ein eigenes Duell ohne Bots genau einmal. Beide Clients sahen denselben Stand. Für die bestehende Rangliste empfiehlt sich der Weiterbetrieb ohne Backendwechsel. Spiel und Anwendungscode blieben unverändert.

## Vorheriger Stand zur MCP-Clientprüfung

7. Dezember 2026 · **Variante A mit den installierten MCP-Clients geprüft.** Das [Labor](http://127.0.0.1:4382/#profil) läuft wieder. Bei der Verbindung und in der Beschreibung von `get_workflow` stehen jetzt die Namen und Aufgaben aller drei Skills aus dem gemeinsamen Katalog.

1. **Codex 0.174.0 und Claude Code 2.1.334.** Mit lokalen, vorgegebenen Modellantworten und getrennten Testlaboren haben beide CLIs den Skill abgerufen, eine Probe gestartet und den absichtlich ausgelösten Checkout-Fehler aus dem Bericht gelesen. Codex übernahm die Serverhinweise in die Modellanfrage. Claude Code im getesteten Modus `-p --bare` erhielt den Leitfaden über die Werkzeugbeschreibung. Der unbeaufsichtigte Codex-Aufruf benötigte eine auf den Testprozess und `start_evaluation` begrenzte Freigabe.
2. **Antigravity 1.5.25.** Über ACP verbunden und alle 15 Werkzeuge abgerufen. Ausführung einer Probe in Antigravity und autonome Modellauswahl der Skills bleiben offen. Die drei Clients nutzten in diesen Aufrufen das normale Werkzeugprotokoll. Die nativen Erweiterungen sind im separaten Protokolltest abgedeckt.
3. **Prüfung.** 106 Tests bestanden einschließlich der Hinweise mit und ohne Erweiterungen. Über MCP im persönlichen Labor die 18 Proben sowie Nakama als ersten Treffer für Neon Coil und die getrennten Berichte für Übungsrangliste und City League bestätigt.

## Vorheriger Stand zur MCP-Integration

7. Dezember 2026 · **MCP mit Skills und Tasks umgesetzt.** Das laufende [Labor](http://127.0.0.1:4382/#profil) bietet unter „Connect an AI client“ kopierbare Konfigurationen für Codex, Claude Code und Antigravity. Die [Anleitung](README.md#mcp-integration) erklärt die drei Workflows, 15 Werkzeuge und den Zugriff ohne Erweiterungen.

1. **Umgesetzt.** Die Skills durchsuchen öffentliche sichtbare Sterne mit Projektbezug, starten auf Wunsch Proben und erklären vorhandene Belege. Mehrere gewählte Proben laufen clientgesteuert nacheinander. Der Laborprozess trägt die laufende Probe unabhängig von der stdio-Verbindung. Für das Abbrechen ist der separate, in SQLite gespeicherte Schlüssel nötig. Laufende Container können ihre Phase abschließen. Ein Laborneustart markiert unterbrochene Proben. Archiv, Beobachten und Ablehnen bleiben wirksam.
2. **Geprüft.** 106 Tests mit `npm test` und die Browserprüfung `npm run test:ui` bestanden. Geprüft wurden Protokoll 2026-07-28 mit und ohne Tasks, älterer SDK-Client 2025-11-25, Wiederverbinden, Abbruch, unbekannte Schlüssel, Fehler im Checkout, gespeicherter Beispielbefund und fehlender Score. Die Browserprüfung simuliert das Kopierziel. In der Sichtprüfung verdeckte die globale Kopiermeldung Eingaben, die Vorschau schnitt eine Zeile an und die Hinweise zur Projektfreigabe waren widersprüchlich. Die Bestätigung steht jetzt direkt am Knopf, die Vorschau wächst mit und die Freigabe ist erklärt. Bestehende Doppelungen in der mobilen Navigation und gekürzte Fragen in der Werkbank bleiben außerhalb dieser MCP-Änderung.
3. **Praktischer Stand.** In getrennten temporären Einstellungen erkannte Codex 15 Werkzeuge und drei Ressourcen. Claude Code verband sich. Antigravity bestätigte die Registrierung. Native Skill- und Task-Ausführung der drei Produkte in einem Modellchat ist unbestätigt. Keine persönliche Clientkonfiguration geändert. Nach Neustart im persönlichen Labor per MCP lesend geprüft, dass alle 18 Proben erhalten sind, Nakama für Neon Coil an erster Stelle der Suche „multiplayer backend“ steht, die 90 Punkte zur Übungsrangliste gehören und der City-League-Bericht separat bleibt. CorvinOS bleibt abgelehnt. Keine neue persönliche Probe ausgelöst.

## Vorheriger Stand zur kompakten Werkbank

7. Dezember 2026 · **Variante A umgesetzt.** Die [kompakte Werkbank](http://127.0.0.1:4382/#repos) läuft lokal mit dem vorhandenen Labor. Grundlage sind die [Bedienungsprüfung](docs/bedienung-2026-12-07.md) und die Auswahl der Werkbank als Einstieg. Die Gestaltungsregeln stehen in [DESIGN.md](DESIGN.md).

1. **Einstieg umgesetzt.** Eine gespeicherte Adresse ohne eigene Probe lässt sich mit Profil in einem Klick starten. Ohne Profil öffnet „Set up trial“ die vorbelegte Eingabe mit Anbieter, optionalem Projekt, sofern vorhanden, und Bedarf. Bei archivierten, beobachteten oder abgelehnten Adressen führt die Eingabe zur Entscheidung. Es gibt dort kein irreführendes „Save only“ mehr.
2. **Übersicht umgesetzt.** Zeilen öffnen die W-Fragen. „Details“, Tags, die kontextabhängige Hauptaktion und „More“ sind getrennt bedienbar. Die Rückkehr aus den Details stellt auch mehrere offene Bereiche, Filter, Fokus und Scrollposition wieder her. Die Vorschau gruppiert aktuelle Bewertungen, fehlende Nachweise und Beispiele. Bei Nakama führen Werkbank, Stern und Projekt zum bewerteten Übungsbericht mit 50 + 20 + 20 Punkten und zum separaten City-League-Beleg. Beide Berichte sind verknüpft.
3. **Abnahme.** In der laufenden App bei 1.280 × 720 px alle vier Zeilen im ersten Bild, die erste ab 193 px. Bei 390 × 844 px eine vollständige Zeile ab 375 px. Im Browser mit echten Einträgen die Berechnung, den fehlenden Test, den Ablehnungsgrund, die Zuordnung im Ideenpool und in Neon Coil sowie die Berichtskette geprüft. Die Vorschau zeigte zwei aktuelle Bewertungen, einen fehlenden Nachweis und ein Beispiel. Keine Bewertung übernommen und keine neue Probe im persönlichen Labor gestartet.

`npm test` bestand mit 100 Tests. `npm run test:ui` bestand mit einem eigenen Labor und simuliertem Checkout. Die Prüfung umfasst die Startwege mit und ohne Profil, mehrere aufgeklappte Zeilen nach Browser-Zurück, Fokus, Tagfilter, Ablehnung und Archiv, Neubewertung, Sternübernahme und Breiten von 320, 390, 412 und 1.280 px. Bei 412 px wurde mit großer Schrift im dunklen Modus geprüft. Die bestehende Wartebedingung für die lokale Projektzuordnung erhält dasselbe Zeitfenster wie die Inhaltsanalyse. Ein physisches Mobilgerät wurde nicht getestet.

Der nächste eigenständige Vorschlag aus dem Review ist die durchsuchbare Projektauswahl im Ideenpool. Die Projektansicht als neuer Einstieg war Variante B und ist nicht beauftragt.

## Vorheriger Stand zur Bedienungsprüfung

7. Dezember 2026 · **[Bedienung der gesamten Web-App geprüft](docs/bedienung-2026-12-07.md).** Die kompakte Werkbank ist die Empfehlung. Die alternative Projektansicht und die Werkbank sind interaktive Entwürfe im Chat. Die Entscheidung zur Umsetzung steht aus. Kein Anwendungscode geändert.

1. **Einstieg und Wiederaufnahme geprüft.** In einer leeren Instanz führte der Weg vom gespeicherten Repo ohne Prüfprofil erst nach drei Klicks zum eigentlichen Startknopf. Das Einfügen eines neuen Links und das Speichern aus dem Ideenpool funktionieren jeweils direkt.
2. **Sieben Prüfwege dokumentiert.** Im eingebauten Browser mit einer isolierten Kopie auf Desktop und bei 390 px Breite geprüft. Wichtigster Befund ist die Vermischung von älterer Bewertungsgrundlage und jüngstem Ergebnis. „Save only“ führt bei archivierten Repos ebenfalls zur alten Entscheidung. Die Testkopie ließ sich archivieren und wiederherstellen, die Dateivorschau enthielt ausschließlich Testdateien.
3. **Übergabe geprüft.** Der lokale Bildbericht im Chat enthält 41 geprüfte Ansichten. Die Aufnahmen mit Kontodaten sind außerhalb des Git-Repos abgelegt. Bei Freigabe zuerst den Bezug zwischen Score, Projekt und Probe klären, dann den direkten Start in der Zeile und die Rückkehr zur geöffneten Stelle umsetzen. Englische Bedienung beibehalten.

## Vorheriger Stand zum gewerteten Duell

6. Dezember 2026 · **[Gewertetes Neon-Coil-Duell bestanden](http://127.0.0.1:4382/#probe/0533c892-24b6-47d9-96ef-7c3ececd702b).** Beide Clients lasen nach der Partie dieselbe offizielle Saisonrangliste. Die 90/100 in der [Werkbank](http://127.0.0.1:4382/#repos/e0c7884a-97fb-45dc-9f1a-49ec12a9d9f0/score) gelten weiterhin für Nakamas Übungsrangliste.

1. **In Neon Coil umgesetzt.** Lokaler Commit `fbedd18` mit eigenem Raum für zwei Personen, einmaligen signierten Tickets und automatischer Ergebnisübermittlung an die City League. Die Liga speichert Ergebnis, Quittung und Glicko-2-Wertung in SQLite. Der normale Übungsraum behält zwei Bots. Keine Veröffentlichung.
2. **Im Spiel geprüft.** Zwei Chrome-Clients zeigten nach einem 2 zu 0 in der Saison `2026-pilot` beide Amber2 mit 1662,31 vor Cyan2 mit 1337,69. Ein kompletter Serverneustart erhielt die Werte. Die Spielprobe deckte einen fehlenden Sektormittelpunkt im Online-Countdown auf, der im Spiel korrigiert ist. 187 Tests in Neon Coil bestanden.
3. **In der Werkbank geprüft.** Neue Folgeprobe aus der Übung auf dem unveränderten Spielstand `fbedd18` im isolierten Docker-Labor. Alpha und Beta hatten jeweils ein vorqualifiziertes Testkonto. Beim 2 zu 2 liefen 14.934 Simulationsschritte mit zwei Clients und null Bots. Der Spielserver meldete genau ein Ergebnis. Beide Konten sahen jeweils ein gewertetes Unentschieden und 1500 Punkte. Die Probe prüfte beide Quittungen und die erneut geöffnete Ligadatenbank. Die 17 älteren Berichte sind unverändert. 100 Tests sowie der Browserdurchlauf und die Sichtprüfung des gespeicherten Berichts bestanden.

## Vorheriger Stand zur Gegenprobe

6. Dezember 2026 · **[Nakama](http://127.0.0.1:4382/#repos/e0c7884a-97fb-45dc-9f1a-49ec12a9d9f0/score) ist für die Übungsrangliste mit 90/100 übernommen. Auch ohne Bots bleibt die offizielle Partie ungewertet.**

1. **Übernommen und geprüft.** Nur Nakama hat einen neuen Bewertungseintrag. Der bestätigte Bedarf bezieht sich auf die [Nakama-Übung](http://127.0.0.1:4382/#probe/1c02db3e-81b3-4961-8652-e0bf3eb2a292). Die Prüfsumme der 16 gespeicherten Originalberichte ist unverändert.
2. **Ursache und Gegenprobe.** Beim [ersten Versuch](http://127.0.0.1:4382/#probe/da31ba45-2a08-4ea5-a0b5-6d4e13f7cb1c) reserviert `DominionRoom` zwei Clientplätze. `createAuthoritativeDominionMatch` besetzt alle vier Startplätze. Die Engine steuert jede Figur ohne verbundenen Client. Aus diesem Bericht startet jetzt der [Vergleich mit zwei Plätzen](http://127.0.0.1:4382/#probe/1b70853c-d861-4a84-982b-c2189b9ed25b) auf derselben Neon-Coil-Revision `3796c3192878`. Nur die Spielerliste im Speicher des Testcontainers wurde begrenzt. Zwei automatisierte Clients bestätigten Alpha 4 zu Beta 2. In 12.678 Simulationsschritten spielte kein Bot mit. Laufzeit der Probe rund 0,75 Minuten.
3. **Ergebnis geprüft.** Die Spielstatistik zählte eine Partie, die City League erhielt null Ergebnismeldungen. Die Herausforderung blieb angenommen. Beide Konten lasen vor und nach dem Spiel jeweils null Einträge für die Saison `2026-pilot`. Diese Probe prüft die lokale City League des Spiels. Das Spielprojekt und der Livebetrieb blieben unverändert. `npm test` bestand mit 99 Tests. `npm run test:ui` bestand nach einem Zeitlimit beim lokalen Sternabgleich im zweiten Durchlauf. Werkbank, Score und Ligabericht wurden zusätzlich im eingebauten Browser geprüft.

Offen für Neon Coil bleibt ein eigener gewerteter Raum mit signierter Zuordnung beider Konten zur Herausforderung und dauerhafter serverseitiger Ergebnisübermittlung. Erst danach lässt sich die Rangfolge beider Konten nach einem gewerteten Duell vergleichen.

## Vorheriger Stand zum Neon-Coil-Bedarf

6. Dezember 2026 · **[Nakama für Neon Coil](http://127.0.0.1:4382/#repos/e0c7884a-97fb-45dc-9f1a-49ec12a9d9f0/score) ist neu bewertet.** Der Nutzer hat den Bedarf bestätigt. Projekt und geprüfte Frage sind lokal verknüpft. Die Vorschau zeigt weiterhin 90/100 für die Übungsrangliste. Die Übernahme über „Apply“ bleibt dem Nutzer vorbehalten.

1. **Ursache geklärt.** Projekt und Frage standen in der Folgeprobe. Die Bedarfserkennung kannte nur manuelle Eingaben und verknüpfte offene Projektfragen. Der ältere Übungsbericht hatte zudem kein gesondertes Feld für den Bedarfsnachweis.
2. **Umgesetzt.** „Use tested need“ verbindet die geprüfte Frage mit dem konkreten Projekt und seinem Bericht. Die Werkbank prüft dafür den protokollierten Befund, bei Nakama zusätzlich Saison, Partie, Spieler und beide Tabellen. Ein bloßer Projektvorschlag oder eine andere Aufgabe übernimmt den Score nicht.
3. **Geprüft.** Die [Übung](http://127.0.0.1:4382/#probe/1c02db3e-81b3-4961-8652-e0bf3eb2a292) zeigte beiden Clients dieselbe Rangfolge. Die [offizielle Liga](http://127.0.0.1:4382/#probe/da31ba45-2a08-4ea5-a0b5-6d4e13f7cb1c) bleibt separat offen. Zwei Bots spielten mit, die Partie blieb ungewertet, beide Tabellen waren leer. 96 Tests und der isolierte Browserdurchlauf bestanden. Der Live-Vergleich samt Originalzitat ist geöffnet. Keine neue Partie, alle 16 Berichte haben die unveränderte gemeinsame Prüfsumme.

## Vorheriger Stand zur Neubewertung

6. Dezember 2026 · **Neubewertung mit Vorschau ist in der [Werkbank](http://127.0.0.1:4382/#repos) verfügbar.** Alle drei Schritte sind abgeschlossen. Keine Bewertung aus dem persönlichen Labor wurde übernommen.

1. **Regeln und Verlauf umgesetzt.** Neue Bewertungen speichern Regelversion, Gewichte, Gesamtwert und Bedarf. Die Vorschau rechnet lokal mit dem ursprünglichen bewerteten Bericht und der aktuellen Entscheidung. Nur eine bestätigte Auswahl erzeugt Einträge im Verlauf. Bei einer veralteten Auswahl wird der gesamte Vorgang zurückgerollt. Ein neuer bewerteter Bericht hat Vorrang.
2. **Oberfläche umgesetzt.** „Re-evaluate“ je Zeile und „Re-evaluate all“ für die gesamte aktive Sammlung zeigen vorherige und vorgeschlagene Bewertung, Gründe, technische Belege und Quellbericht. Im Score und im Repo-Detail lässt sich der Verlauf nachlesen. Es gibt keine automatische Probe oder Übernahme.
3. **Geprüft.** 93 Tests und der Browserdurchlauf im isolierten Labor bestanden, einschließlich Abbruch, Teil-, Einzel- und Sammelübernahme, Neuladen, Verlauf, Rückweg zum Original und schmalem Bildschirm. Im persönlichen Labor ergaben Einzel- und Sammelvorschau dasselbe Ergebnis. CorvinOS (80/100) würde wegen fehlenden Bedarfs zurückgestellt, Nakama (90/100 für die Übungssaison) bliebe ohne bestätigten Bedarf offen. Omarig fehlt eine abgeschlossene Probe, MimVox ist ein Beispiel. Die Prüfsumme über alle 16 Originalberichte blieb gleich. Der Server läuft auf Port 4382.

## Vorheriger Stand zum Bedarf

6. Dezember 2026 · Die [Werkbank](http://127.0.0.1:4382/#repos) zeigt bei [CorvinOS](http://127.0.0.1:4382/#repo/cb4823d0-3dc0-42ba-a84f-9659ccb5d478) „No current need“. Der Nutzer sieht keinen eigenen Bedarf für die Spieltest-Sortierung. Der bisherige [Bericht mit 80/100](http://127.0.0.1:4382/#probe/86afd1ec-c77d-450d-8ceb-dbbcbcf986ba) bleibt als Beleg für die damalige Aufgabe erhalten.

1. **Bedarf vor Empfehlung umgesetzt.** Für eine persönliche Empfehlung braucht die KI einen ausdrücklich genannten Bedarf oder eine verknüpfte offene Projektfrage sowie ein Zitat aus der Probe. Ohne Bedarf bleiben technische Beobachtungen sichtbar. Ein neuer Bedarf übernimmt keine alte Bewertung.
2. **Entscheidungen umgesetzt.** Ablehnungsgrund speichern, ohne Löschen archivieren, gezielt beobachten und GitHub-Änderungen öffnen. Die Beobachtung sucht beim Aktualisieren nach passenden Texten in neuen offenen Projektfragen oder GitHub-Auszügen. Sie startet keine Probe.
3. **Geprüft.** Die erneute Eingabe von CorvinOS öffnete die Entscheidung. Es blieben drei Berichte und alle Prüfdateien erhalten. Der manuelle GitHub-Abgleich zeigte keine Änderungen. Der Archivvorschlag ist offen. 88 lokale Tests und ein Browserdurchlauf mit isolierten Testdaten decken unter anderem Bestätigung, Wiedererkennen, Archivierung und Wiederherstellung ab.

## Vorheriger Stand zur CorvinOS-Probe

6. Dezember 2026 · [CorvinOS in der Werkbank](http://127.0.0.1:4382/#repos/cb4823d0-3dc0-42ba-a84f-9659ccb5d478/score) hat **80/100 für lokales Spieltest-Feedback** erhalten. [Prüfbericht mit Protokoll](http://127.0.0.1:4382/#probe/86afd1ec-c77d-450d-8ceb-dbbcbcf986ba).

1. **Automatische Vorbereitung umgesetzt.** Ohne vorgegebenes Projekt wählt die KI aus bis zu zwölf lokal passenden Kajuto-Beschreibungen maximal drei Projekte. Sie darf für Python deklarierte Pakete, vorhandene Tests und Importpfade wählen. Ein Reparaturversuch ist für Startprobleme und npm-Peer-Konflikte möglich. Bei einem absichtlich fehlenden Importpfad ergänzte Codex `src` und derselbe Test bestand. Fehlgeschlagene Tests bleiben im Bericht.
2. **CorvinOS geprüft.** Beide bisherigen Berichte blieben erhalten. Der neue Lauf auf `4adecb7ef854` wählte `waverace64` und `serverpod_mercynight`. Die isolierte Installation von CorvinOS 2.0.0 gelang im ersten Versuch. 33 ausgewählte Tests bestanden mit einer Warnung. In zwei Runden las die Anwendung jeweils drei synthetische Meldungen mit korrekten IDs, Autoren, Schweregraden und Prioritäten nach Ende des Schreibprozesses. Die KI vergab dreimal 4/5, gewichtet 40 + 20 + 20. Eine echte Spieleinbindung, der vollständige Installer, Discord und das Dashboard bleiben ungeprüft.
3. **Werkbank geprüft.** Nach Neustart führt der Bericht zur aufklappbaren Berechnung. Der Bericht passt bei 390 und 1280 Pixeln Breite. 80 lokale Tests bestanden. Die temporären Docker-Volumes und Testcontainer wurden entfernt.

## Vorheriger Stand zum Ideenpool

6. Dezember 2026 · Im [Ideenpool](http://127.0.0.1:4382/#stars) öffnen der Repositoryname und „Key questions“ den Steckbrief direkt am Stern. Der GitHub-Link führt weiterhin zum Original.

1. **Quellen und Zuordnungen geprüft.** Die neun Fragen verwenden die importierten Angaben, vorhandene Inhaltsanalysen und Berichte. Die App lädt bei Bedarf nur die README des geöffneten Sterns und verlinkt den Commit. Nicht erkannte Angaben bleiben offen. Private Sterne behalten ihre bisherigen Einschränkungen.
2. **Werkbank und Ideenpool verbunden.** Die Vorschläge entsprechen dem lokalen Projektabgleich. Der gewählte Projektfilter hat Vorrang. Ein offener Steckbrief behält beim Abschluss des Abgleichs die endgültigen Treffer. [Forma](http://127.0.0.1:4382/#stars/brief/1481116531) zeigt GameFactory-3A und mcp_ai_server als mögliche Einsätze. [Nakama](http://127.0.0.1:4382/#stars/brief/78869430) zeigt zusätzlich die vorhandene Übungsprobe und die offene Frage zur offiziellen Rangliste.
3. **Geprüft.** 70 Tests und der Browserdurchlauf mit Projektfilter, Tastatur und großer Schrift im mobilen Dunkelmodus bestanden. Live wurden Forma, Nakama, Deskflow und beide privaten Sterne geöffnet. Das Labor enthält weiterhin 1.868 Sterne, vier Werkzeuge und 15 Berichte. Beim Öffnen lief keine neue Probe.

## Vorheriger Stand zur Umbenennung

6. Dezember 2026 · Udi hat den Namen des Prüflabors zu **IsItWorth2Use** korrigiert. Die [Werkbank](http://127.0.0.1:4382/#repos) behält ihre Adresse.

1. **Name geändert.** Oberfläche, Seitentitel, npm-Paket, MCP, GitHub-Anfragen und Startmeldung verwenden den neuen Namen. Das [private Repository](https://github.com/moinsen-dev/IsItWorth2Use) hat nach der Umbenennung dieselbe GitHub-ID.
2. **Bestand erhalten.** Der aktive Projektordner und `LAB_HOME` bleiben an ihren bisherigen Orten. Der neue Docker-Tag verweist auf dasselbe geprüfte Image. Historische Berichte einschließlich der MimVox-Probe behalten den damaligen Tag.
3. **Geprüft.** 67 Tests und der Browserdurchlauf bestanden. Die Namensanzeige passt auf Desktop und Smartphone auch bei großer Schrift im Dunkelmodus. Der Runner startete auf dem M1 unter dem neuen Namen.

## Vorheriger Stand zum Steckbrief

6. Dezember 2026 · Ein Klick auf eine Zeile der [Werkbank](http://127.0.0.1:4382/#repos) öffnet neun W-Fragen, auch direkt nach dem Speichern. Die lokale App läuft mit vier Repositories und den unveränderten 15 Berichten.

1. **Quellen geprüft.** Die Werkbank verlinkt Angaben von GitHub und Auszüge aus der README am untersuchten Commit. Die automatische Auswahl kann Inhalte übersehen. Nicht erkennbare Angaben bleiben offen. Die Lizenz allein belegt keine Betriebskosten.
2. **Steckbrief umgesetzt.** Eigene Prüfungen führen zum jeweiligen Bericht. Auch Fehlschläge sind sichtbar. Beispiele, übersprungene Prüfungen und Projektvorschläge gelten nicht als eigene Tests. Aufklappen startet keine Probe und ändert keinen Score.
3. **Verhalten geprüft.** 67 Tests und der Browserdurchlauf bestanden, einschließlich Speichern ohne Profil und Aufklappen per Tastatur im mobilen Dunkelmodus. Alle vier echten Einträge und die verlinkten Prüfberichte wurden im Browser geprüft. Bei [Nakama für Neon Coil](http://127.0.0.1:4382/#repos/e0c7884a-97fb-45dc-9f1a-49ec12a9d9f0/brief) sind die übereinstimmenden Übungsranglisten belegt. Ob die offizielle Rangliste nach einer gewerteten Partie ohne Bots übereinstimmt, bleibt offen.

## Vorheriger Stand zur Inhaltsanalyse der Sterne

6. Dezember 2026 · Die [53 zusätzlichen Treffer](http://127.0.0.1:4382/#stars/content) verteilen sich auf 48 Projekte. 841 von 1.868 Sternen haben jetzt Vorschläge. Für [1.027 Sterne](http://127.0.0.1:4382/#stars/unmatched) reicht die Evidenz weiterhin nicht aus.

1. **Ausgangslage geprüft.** Alle 1.080 Sterne ohne Vorschlag wurden lokal erneut abgeglichen. Der Vergleich vor und nach der Analyse bestätigte unveränderte Projektlisten für alle 788 bisherigen Treffer. Die drei Werkzeuge und 13 Berichte blieben erhalten.
2. **Inhaltsanalyse eingebaut und ausgeführt.** Die App prüft beim angemeldeten Abgleich neue oder geänderte Sterne ohne Treffer und speichert Ergebnisse gruppenweise. Die Stichproben umfassten 4.975 Dateien, darunter 3.069 Quelldateien. Für 1.038 Repos lagen Struktur, README und Code vor, für 31 nur Struktur und README, für 11 Struktur und Code. Die Dateiverweise führen zum untersuchten Commit. Es wurde kein fremder Code ausgeführt.
3. **Ergebnis geprüft.** 59 Tests und die Browserprüfung bestanden. Nach dem Neustart zeigten beide privaten Einträge Treffer. Die Stichprobe deckte Fehlzuordnungen durch allgemeine Dateinamen auf. Ein einzelner Dateiname begründet keinen Projektbezug mehr. Die Vorschläge dienen zur Auswahl einer Probe und ändern keinen Score.

## Vorheriger Stand zur GitHub-Verbindung

6. Dezember 2026 · Die [GitHub-Verbindung](http://127.0.0.1:4382/#profil) ist im lokalen Labor aktiv. Der [Ideenpool](http://127.0.0.1:4382/#stars) enthält 1.868 eindeutige Repositories, davon [zwei private](http://127.0.0.1:4382/#stars/private). Drei Einträge in der Werkbank und 13 historische Prüfberichte blieben erhalten.

1. **Anmeldung umgesetzt.** Die optionale Verbindung verwendet die GitHub-CLI über Secretariat. Die CLI verwaltet die Zugangsdaten. Die App prüft Konto und Vollständigkeit vor dem Speichern. Ohne Verbindung bleibt der öffentliche Import verfügbar.
2. **Import live geprüft.** Ein vollständiger Abruf und ein Folgeabgleich über die Oberfläche waren erfolgreich. Beim letzten Abruf waren 4.948 von 5.000 GraphQL-Punkten verfügbar. 788 Repositories haben Projektvorschläge. Die beiden privaten Einträge haben bislang keine Treffer. Sie werden lokal abgeglichen und haben keine Aktion zum Auschecken. Trennen entfernt die privaten Einträge aus dem Ideenpool und lässt die CLI angemeldet.
3. **Bedienung und Fehlerfälle geprüft.** 46 automatische Tests und der Browserdurchlauf bestanden. Der Gerätecode, Abbruch und Trennen wurden mit Testdaten geprüft. Der echte Import nutzte eine vorhandene Anmeldung. Ein vorübergehend fehlgeschlagener Abruf ließ den öffentlichen Bestand intakt. Die Statusmeldung steht jetzt beim jeweiligen Vorgang und der Vorschlagszähler bezieht sich auf die gefilterte Liste.

## Vorheriger Stand zum öffentlichen Sterneimport

6. Dezember 2026 · Der [Ideenpool für GitHub-Sterne](http://127.0.0.1:4382/#stars) läuft mit 1.866 öffentlichen Repositories. Die Werkbank enthält weiterhin drei Werkzeuge und 13 Prüfberichte.

1. **Import und Abgleich geprüft.** 19 GitHub-Seiten ergaben 1.866 eindeutige Einträge, davon 178 auf GitHub archiviert. Nach Serverneustart und manuellem Abgleich blieb der Bestand vollständig. Bei laufendem Labor werden neue Sterne alle 30 Minuten abgeholt, der Gesamtbestand nach 24 Stunden. Beim Import wird kein Quellcode geladen oder ausgeführt.
2. **Projektbezug geprüft.** Für 793 Repositories gibt es Hinweise auf insgesamt 169 der 313 vorhandenen Projekte. Berichte und Verknüpfungen stehen vor Vorschlägen aus lokalen Textvergleichen mit MiniLM und Stichwörtern. [Neon Coil](http://127.0.0.1:4382/#stars/8be1430e-af4a-4f50-8a71-b9b2c9538d8b) findet Nakama mit dem Beleg der Übungssaison und Flame als ungetesteten Vorschlag. Die Vorschläge allein erzeugen keinen Score.
3. **Bedienung geprüft.** 40 automatische Tests und der Browserdurchlauf bestanden. Suche, Projektfilter und Abgleich wurden zusätzlich mit den echten Daten geprüft. Ausblenden, Wiederherstellen, Speichern und Probestart liefen in einem getrennten Testlabor. Die mobilen Filter sind einklappbar. Ausblenden wirkt nur lokal.

## Vorheriger Stand zur Nakama-Bewertung

6. Dezember 2026 · [Nakama für Neon Coil in der Werkbank](http://127.0.0.1:4382/#repos/e0c7884a-97fb-45dc-9f1a-49ec12a9d9f0/score) erreicht **90/100 für die Übungssaison**. Die Bewertung gilt für eine Partie im vorbereiteten Labor. Die offizielle Liga bleibt offen.

1. **[Ausgangsprobe](http://127.0.0.1:4382/#probe/2fa23061-1812-4179-95d8-3abdab08c9e9) geprüft.** Der Schnellstart aus Neon Coil übernahm nur dieses Projekt. Fünf Go-Pakete und die Zwei-Client-Demo von Nakama 3.42.0 bestanden. Die passive Prüfung meldete zwei Treffer unter 68 Abhängigkeiten. Der Bericht behält die ursprüngliche Bewertungslücke.
2. **[Übungssaison](http://127.0.0.1:4382/#probe/1c02db3e-81b3-4961-8652-e0bf3eb2a292) bewertet.** Der konfigurierte KI-Anbieter bewertet jetzt die tatsächlich abgeschlossene Saisonprobe. Beide Clients sahen dieselben Ränge und je einen Punkt. Die Einrichtung mit Migration und Zustandsprüfung dauerte 5,1 Sekunden. Codex vergab 5/5 für die Eignung, 4/5 für die Zuverlässigkeit und 4/5 für die Einrichtung. Die Werkbank zeigt 50 + 20 + 20 und verlinkt den Folgebericht.
3. **[Offizielle Liga](http://127.0.0.1:4382/#probe/da31ba45-2a08-4ea5-a0b5-6d4e13f7cb1c) getrennt geprüft.** Zwei Spielclients und zwei Bots, keine Wertung, beide Tabellen leer. Die Liga liefert den jüngsten Befund, der Score gehört zur Übungssaison. 35 automatische Tests, der Chromium-Durchlauf und der Neustart mit den gespeicherten Berichten waren erfolgreich. Ein gewertetes Duell erfordert einen botfreien Raum in Neon Coil.

## Vorheriger Stand zum Schnellstart

5. Dezember 2026 · Die englische [Werkbank](http://127.0.0.1:4382/#repos) ist der Einstieg. GitHub-Link oder `owner/repo` einfügen und Enter drücken. Derselbe Start speichert den Fund, setzt beim ersten Lauf das sichtbare Profil und öffnet den laufenden Bericht. **Save only** speichert ohne Checkout. Beim Wiedereinfügen eines archivierten Links ist der frühere Grund vor dem Start sichtbar.

1. **Einstieg und Navigation umgesetzt.** Desktop-Seitenleiste und mobile Navigation führen zu Werkbank, Verlauf, Projektverzeichnis, Archiv, Speicher und Einstellungen. Auf Unterseiten lässt sich eine weitere Probe über **Try a repository** vorbereiten. Der letzte Befund der Werkzeugzeile öffnet unmittelbar seinen Bericht.
2. **Review umgesetzt.** Der Projekteinstieg zeigt die durchsuchbare Liste. Der Verlauf nummeriert Versuche je Repository und findet Projekte auch mit Leerzeichen, Bindestrich oder Unterstrich. Mobil erscheint der erste echte Befund auf 390 × 844 Pixeln oberhalb der Bildkante. Die Oberfläche folgt dem Hell-/Dunkelmodus des Systems. Frühere freie Einschätzungen, Eingaben und Rohprotokolle tragen weiter ihren Originalwortlaut.
3. **Praktisch geprüft.** 34 Backend-/MCP-Tests, Chromium-Durchlauf vom ersten Speichern bis zur Archiventscheidung und ein zusätzlicher Durchlauf mit lokaler Git-Testquelle und dem konfigurierten Docker-Runner. Ein Start erzeugte ein Repository und einen Bericht mit `1 passed`. Die absichtlich nicht angemeldete Anbieter-CLI wurde im Bericht als fehlendes Urteil ausgewiesen. Es wurde keine neue kostenpflichtige KI-Auswertung durchgeführt.

## Vorheriger Stand zur Werkbank

5. Dezember 2026 · Die [Werkbank](http://127.0.0.1:4382/#repos) ist die zweite Ansicht nach den eigenen Projekten und offenen Fragen.

1. **Sammlung.** Die ganze Werkzeugzeile öffnet ihren Prüfbeleg. Der Score hat einen eigenen Schalter. Fachliche Tags und GitHub-Themen sind direkt anklickbar, über die Auswahlliste vollständig filterbar und mit der Textsuche kombinierbar.
2. **Bewertung.** Eine vollständige Bewertung erklärt die drei Teilwerte, ihre Gewichtung (50/25/25), die Beiträge und den Quellbericht. Fehlende praktische Ergebnisse, fehlende Teilwerte und Beispielberichte erhalten eigene Erklärungen. Neue KI-Aufträge fordern die konkrete Beleglücke an. Bei historischen Berichten bleiben nicht aufgezeichnete Gründe ausdrücklich unbekannt.
3. **Abnahme.** 34 automatische Tests und der erweiterte deutsche/englische Browsertest sind grün. Ein zusätzlicher Durchlauf mit den gespeicherten Berichten von Nakama und MimVox bestätigte die freie Klickfläche, Filter, beide Erklärungen, Quelle und schmale Ansicht. Die Sichtprüfung führte zu getrennten Öffnungsanzeigen, datierten Befunden und expliziter Gewichtung. Der allgemeine mobile Navigationskopf behält das bestehende Layout.

## Vorheriger Stand zur offiziellen Liga

5. Dezember 2026 · Der [Nakama-Übungsbericht](http://127.0.0.1:4382/#probe/4f3b4979-130a-4a35-883f-aa72a19f00de) startet jetzt die nächste Probe zur offiziellen Neon-Coil-Liga. Beide Läufe ergaben denselben Befund. [Prüfbericht der offiziellen Liga](http://127.0.0.1:4382/#probe/3ac964ca-1fab-4b7d-bb29-bed45e8ec8ff)

1. **Echter Spielstand geprüft.** Zwei im Labor vorqualifizierte Konten nahmen das vom originalen Ligadienst angesetzte Duell an. Beide Spielclients und der Server bestätigten das Ende derselben Partie. Im verfügbaren Raum spielten zwei Clients und zwei Bots. Das offizielle Duell blieb angenommen, ohne bestätigte Wertung. Vor und nach der Partie lieferten beide unabhängigen Abfragen der weltweiten Saisonrangliste für `2026-pilot` jeweils null Einträge. Gespielt wurde mit Neon Coil `3796c3192878` auf einem isolierten lokalen Server.
2. **Berichtsfolge geprüft.** Der direkte Start übernimmt Projekt und Frage auch für bereits gespeicherte Übungsberichte. Auf Deutsch und Englisch führen der vorherige Bericht, der Folgeauftrag und der neue Bericht zueinander. Der Check-in und das Partieende erscheinen anhand der Rückmeldungen des Runners. Fehlt die Laufzeitumgebung, bleibt die Frage offen.
3. **Abnahme.** 34 automatische Tests, ein deutsch-englischer Browsertest, zwei vollständige Ligaproben und eine zusätzliche Nakama-Übung als Regressionstest. Nach der Sichtprüfung wurde der leere Stand beider Konten direkt beim Urteil erklärt und die laufende Phase präzisiert. Die allgemeine mobile Navigation behält ihr vorhandenes Layout.

## Erste Folgeproben aus dem Prüfbericht

5. Dezember 2026 · Im Prüfbericht startet **Folgeprobe starten** die gespeicherte Frage mit dem ursprünglichen Projektprofil. Die Ergebnisse sind mit dem Ausgangsbericht verknüpft.

1. **Nakama mit Neon Coil geprüft.** Zwei automatisierte Original-Spielclients beendeten auf einem isolierten Spielserver je eine Dominion-Partie. Ein Laboradapter schrieb den bestätigten Endstand pro Konto in Nakama 3.42.0. Beide Konten lasen unabhängig dieselbe Übungsrangliste. Beim ersten Lauf führten beide Tabellen Alpha und Beta mit je einem Punkt. Beim zweiten stand Alpha mit drei Punkten vor Beta mit einem Punkt. In beiden Läufen blieb die offizielle Liga leer. Der Raum mit zwei Spielerplätzen und zwei Bots ist ungewertet. Die vorhandene Spieloberfläche wurde nicht um Nakama erweitert. [Erste Probe](http://127.0.0.1:4382/#probe/2ac628aa-1ead-4107-aee7-7279839f4ed6) · [Wiederholung](http://127.0.0.1:4382/#probe/4f3b4979-130a-4a35-883f-aa72a19f00de)
2. **Berichtsverlauf geprüft.** Der Start übernimmt die Frage vom Server. Bereits laufende Folgeproben lassen sich wieder öffnen. Ein bewusster erneuter Lauf erhält einen eigenen Bericht. Allgemeine Folgeproben führen im Auftrag benannte Beispiele und Tests des Checkouts gezielt aus. Fehlt ein Nachweis, zeigt der Bericht die Frage als offen.
3. **Abnahme.** 32 automatische Tests, deutsch-englischer Browsertest und zwei über die Oberfläche gestartete Saisonproben. Spielstand `3796c3192878`. Die Dateivorschau erfasste 101 Einträge der zweiten Folgeprobe. Deren Container und internes Netz wurden entfernt. Nach der Sichtprüfung stehen der Geltungsbereich der Übung, der offizielle Ligastatus und bei Punktgleichheit die Bedeutung der Platzierung direkt an der Tabelle. Die Gegenprüfung bestätigte die Lesbarkeit beider Spalten bei großer Schrift auf dem Mobilgerät. Der allgemeine Bericht behält seine bestehenden Spalten für Urteil und Belege.

## Vertiefte Repository-Prüfung

5. Dezember 2026 · Neue Prüfberichte verbinden ausgeführte Funktionen, Projektpflege, Codequalität, passive Sicherheitsprüfung und die Eignung für ausgewählte Projekte. Wiederholungsberichte schließen die Archiventscheidung direkt ab.

1. **Nakama praktisch geprüft.** Zwei neue Proben ergänzen den ursprünglichen Bericht ohne Spiele im Profil. Die jüngste untersuchte den Checkout `0425901138d6` mit fünf bestandenen Go-Pakettests und separat Release 3.42.0. Zwei unabhängige Clients erhielten dieselbe Rangliste (42 und 17 Punkte), traten derselben weitergeleiteten Partie bei und bestätigten Spielnachrichten in beiden Richtungen. Die Startseite der Verwaltungskonsole lieferte HTTP 200. Der vorangegangene Gesamtversuch mit `go test ./...` scheiterte mit Compiler-, Ausführungs- und Vet-Diagnosen. Die vollständige Integrationssuite, Spielphysik, Last und Betriebskosten bleiben offen. [Persönlicher Prüfbericht](http://127.0.0.1:4382/#probe/6a5e817d-fb71-49ce-b117-97ba4dccd157)
2. **Belegte Einschätzung.** GitHub meldete Erstellung am 13. Januar 2017, 13.812 Sterne und 49 Commits im Standardzweig in 90 Tagen. OSV meldete für 68 geprüfte Go-Paketversionen zwei Treffer. Der Bericht hält die Erreichbarkeit im Zielbetrieb offen. Codex empfiehlt einen Prototyp für Neon Coil und benennt konkrete Teilfunktionen für Klystron und die Wettbewerbs-API. Die drei Kajuto-Projekte wurden nur für diese Probe ausgewählt. [Repository](https://github.com/heroiclabs/nakama) · [Release](https://github.com/heroiclabs/nakama/releases/tag/v3.42.0)
3. **Abnahme.** 28 automatische Tests und der deutsch-englische Browsertest sind grün. In einer getrennten MimVox-Kopie enthielt die Dateivorschau nur die neue Probe mit 113,66 MiB. Nach Bestätigung waren Berichtsinhalt, früherer Grund und eigener Export unverändert. Anschließend ließ sich der Fund direkt im Bericht zurückholen. Die Sichtprüfung führte zu deutlicherer Archivaktion, sichtbarem Sicherheits- und Testumfang sowie einer filterunabhängigen Projektzusammenfassung. Eine eigenständige npm-Demo und der Unit-Test desselben Beispielrepos liefen beide im isolierten Container.

## Wiedervorlage im Dashboard

5. Dezember 2026 · Das Dashboard zeigt archivierte Repos mit Änderungen seit der Entscheidung und startet über **Grund erneut testen** eine neue Probe. Beim Wiederöffnen bleiben alter Grund, damaliger Bericht und neuer Befund nachvollziehbar.

1. **Umgesetzt** — Quellenverlinkter Vergleich von Releases und Commits seit dem Archivierungsdatum mit getrenntem Cache pro Entscheidung. Ergebnisse mit möglichem Bezug zum Hindernis stehen zuerst. Vergleich und Probe lassen sich getrennt anstoßen.
2. **Praktisch geprüft** — In isolierten Archiven mit Beispielgründen lieferte GitHub einen passenden Commit zur parallelen Python-Installation unter macOS. Zwei über das Dashboard gestartete MimVox-Proben reproduzierten den Fehler bei der Cliplänge. Der zweite Lauf führte beide im alten Bericht identifizierten pytest-Fälle zusätzlich auf dem M1 aus. Soll 1,5 ± 0,1 Sekunden, gemessen 2,249 Sekunden. Beide Archivberichte blieben lesbar.
3. **Automatisch geprüft** — 22 Tests einschließlich Datumsgrenze, fehlender früherer Probe, Cache nach erneuter Archivierung, Zitaten aus dem aktuellen Protokoll und unpassenden thematischen Treffern. Der Browsertest deckt den deutschen und englischen Dashboard-Einstieg, den echten Start-Endpunkt und einen nicht beantwortbaren Grund nach abgebrochenem Checkout ab.

## Archiv und Laborspeicher

5. Dezember 2026 · Variante A ist in der lokalen App umgesetzt. Die Dateivorschau führt direkt zur ausdrücklich bestätigten Archivierung und zum Abräumen. Öffentliche Repo-Links bleiben wiedererkennbar. Beim Wiederbesuch stehen der frühere Grund, das damalige Testergebnis und der aktuelle GitHub-Vergleich zusammen.

1. **Umgesetzt** — Deutsche und englische Navigation mit Sammlung, Archiv und Speicher. Prüfberichte und Entscheidungen liegen getrennt vom löschbaren Testmaterial. Ein Filter ändert nur die angezeigten Pfade. Die Bestätigung nennt weiterhin die Gesamtzahl. Veränderte Vorschauen verfallen.
2. **Praktisch geprüft** — Eine Kopie des tatsächlichen MimVox-Prüflaufs enthielt 1.342 Dateien und Verweise sowie 212 Ordner mit 119.185.408 belegten Bytes. Nach dem Abräumen war das gespeicherte Berichts-JSON bytegenau identisch. Ein eigener Export blieb im Prüfverzeichnis. Die persönliche Instanz enthält weiterhin 313 Kajuto-Projekte und fünf MimVox-Vorschläge. Für deren importierten Bericht beträgt die Vorschau 0 B.
3. **Automatisch geprüft** — 18 Tests einschließlich Parallelzugriff, veralteter Vorschau, Hardlinks, Symlinks und Neustart. Der Browsertest deckt Vorschau, Abbruch, Bestätigen, Wiedererkennen und Wiederaufnahme ab. [Prüflabor](http://127.0.0.1:4382/#repos) · [Test und Betrieb](README.md).

## Kajuto-Übernahme

5. Dezember 2026 · Das lokale Labor hat 313 Projekte aus Kajuto übernommen. Für das gespeicherte MimVox liegen fünf begründete Einsatzvorschläge mit Projektquelle, Prüfbeleg und Vergleichsaufgabe vor. Die persönlichen Inhalte liegen in der lokalen Labordatenbank.

1. **Übernommen und geprüft** — 310 Projekte mit Kurzbeschreibung, drei mit Namen und Status. Drei gleichnamige Paare bleiben unterscheidbar. Ein zweiter Abgleich über den Browser meldete null neue und null veränderte Einträge. Alle 313 Projektkennungen blieben stabil.
2. **Umgesetzt und geprüft** — Suchbare Projektliste und wechselseitige Verweise zwischen Projekt und Repository. Vorschläge lassen sich ausdrücklich zuordnen. Das Prüfprofil hält manuelle Projekte, ausgewählte Zuordnungen und den optionalen gesamten Kajuto-Bestand auseinander. Der ursprüngliche MimVox-Bericht bleibt erhalten.
3. **Prüfstand** — 14 automatische Tests, MCP-Aufrufe und Chromium-Abnahme bei 1280 und 390 Pixel Breite. Die Vorschläge beruhen auf den vorhandenen Prüfbelegen und den jeweiligen Projektunterlagen. Eine MimVox-Sprachausgabe oder Integration in ein persönliches Projekt wurde dabei nicht durchgeführt.

## Projektzentrale

5. Dezember 2026 · Die Startseite **Meine Projekte** stellt offene Fragen voran. **Gespeicherte Repos** führt Funde, frühere Proben, Projektzuordnungen und Änderungen seit dem letzten ausgeführten Test zusammen.

1. **Umgesetzt** — Projekte und Fragen lassen sich vor dem Prüfprofil anlegen, mit GitHub-Funden verknüpfen, beantworten und wieder öffnen. Bei einer eigenen Probe erhält die gewählte CLI die offenen Fragen im Profilschnappschuss.
2. **Geprüft** — Ein Altdatenbestand mit Profil und Prüflauf wurde migriert und erneut geöffnet. Doppelte URLs bleiben ein Repository. Der Verlauf behält alte Ergebnisse und Profile, auch nach Umbenennen eines Projekts. Das Beispielprofil wird als solches gekennzeichnet.
3. **Geprüft** — Automatisierte Vergleiche decken neue Releases und Commits, Vorabversionen, auseinanderlaufende Historien, fehlende Vergleichscommits und Abruffehler ab. Bei MimVox meldete GitHub am 5. Dezember 2026 denselben Commit wie in der gespeicherten Beispielprobe und keine spätere Veröffentlichung. Chromium prüfte Projekteinstieg, Zuordnung, Frage beantworten und wieder öffnen, Ergebnisverlauf, Neuigkeiten und mobile Breite. Der reale Vergleich des älteren Tags v0.9.1 fand fünf neuere Commits und den Release v0.9.2. Zwölf automatische Tests sowie die Browserabnahme sind grün. Ein echter MCP-Client las den Live-Vergleich mit der Revision 2026-07-28. MCP stellt neun Werkzeuge bereit.
4. **Offen** — Udis persönliche Projektauswahl und Fragen. GitHub wird beim Öffnen oder manuell abgerufen. Ein dauerhafter Hintergrunddienst, automatische Wiederholungsprüfungen und Benachrichtigungen sind kein Teil dieses Ausbaus.

## Erste Laborversion

5. Dezember 2026 · Lokales Prüflabor mit deutscher Weboberfläche, Node-Backend, SQLite und stdio-MCP. Fachliches Ziel ist, einen GitHub-Fund an den eigenen Interessen und Projekten zu messen. Profil und Projektliste konfiguriert der Nutzer im Browser oder per MCP.

1. **Umgesetzt und geprüft** — Eingabe, CLI-Auswahl, getrennte Checkouts und gespeicherter Berichtsverlauf. Der Erststart auf Port 4382 hat ein leeres Profil. Die separate Browser-Abnahme nutzte ein fiktives Projekt.
2. **Umgesetzt und geprüft** — MimVox wurde auf dem Büro-M1 mit begrenzten Linux-Containern getestet. Der Commit und das überprüfbare Ergebnis stehen im [Beispielbericht](examples/mimvox.json). Die deutsche Textvorlage blieb vollständig erhalten. 567 Python-Tests bestanden, zwei Videoexporttests verfehlten die erwartete Dauer und drei Tests wurden übersprungen.
3. **Umgesetzt und geprüft** — Claude Code, Codex und Google Antigravity lieferten jeweils ein strukturiertes Urteil aus denselben Testbelegen. Bei Anbieterfehlern bleibt das Originalprotokoll erhalten. SDK-v2-Client mit erzwungener MCP-Revision 2026-07-28 geprüft. Profil, Beispieldetail und echter Berichtsverlauf im Browser bei 1280 und 390 Pixel Breite abgenommen. Eine Node-Probe mit öffentlicher Lockfile-Abhängigkeit lief offline im Container.
4. **Offen** — Udis persönliches Profil und die erste Bewertung für seine tatsächlichen Projekte. Modellbasierte Sprachsynthese, Stimmähnlichkeit und Desktopinstallation von MimVox wurden nicht geprüft. Die Sprachqualität bleibt offen. Go/Rust benötigen ihre jeweiligen Toolchain-Images und lokal verfügbare Abhängigkeiten, eine Abnahme dieser Sprachen steht aus.

## Betrieb

[Start und MCP-Konfiguration](README.md) · [Gestaltung](DESIGN.md). In diesem Checkout steht der Prüfbereich auf dem externen Laufwerk MacM4-1TB. Der Docker-Kontext zeigt auf den M1. Die lokale Konfiguration ist in der ignorierten Datei `.env` hinterlegt. Die primäre Instanz ist unter http://127.0.0.1:4382 erreichbar, solange der Prozess läuft.
