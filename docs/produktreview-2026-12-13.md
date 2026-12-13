# IsItWorth2Use · Produktreview und Gap-Analyse

13. Dezember 2026 · Lokale Werkbank 0.1.8 · untersuchter [Quellstand 5b384c0](https://github.com/moinsen-dev/IsItWorth2Use/tree/5b384c0) · Empfehlung zur Diskussion

**Wenn ich am Freitagabend fünf GitHub-Links einfüge, will ich am Samstag wissen, welchem davon ich eine halbe Stunde geben sollte.** Dafür brauche ich pro Kandidat eine kurze Antwort, was er mir abnimmt, welches Beispiel funktioniert hat, wie teuer der Einstieg war und welche Einschränkung gegen ihn spricht. Ein sauber begründetes „für diese Aufgabe ungeeignet“ spart genauso Arbeit wie ein Treffer.

**Urteil.** Die Werkbank nimmt mir schon viel Arbeit bei Beschaffung, isolierter Ausführung, Dokumentation und Wiederfinden ab. Die aufwendigste Denkarbeit bleibt häufig bei mir. Ich muss herausfinden, welche echte Aufgabe sich zum Ausprobieren eignet, den Versuch ergänzen und entscheiden, ob sein Ergebnis den versprochenen Nutzen belegt. Genau diese Schleife sollte das nächste Produktziel sein.

**Empfehlung.** Zuerst eine kleine Aufgabe vom Vorschlag bis zum überprüften Ergebnis automatisieren. Die KI schlägt einen Versuch vor. Die Werkbank legt vor dem Start fest, was herauskommen muss, und vergleicht es unabhängig mit dem tatsächlichen Ergebnis. Die KI erklärt anschließend Reichweite, Aufwand und Grenzen. Projekte bleiben freiwillig. Jede Oberfläche zeigt denselben Befund.

[Was geplant war](#auftrag) · [Echte Proben](#praxis) · [Gegenproben](#gegenproben) · [Lücken je Funktion](#luecken) · [Bedienung](#bedienung) · [Architektur](#architektur) · [Prioritäten](#plan) · [Wirksamkeit](#messung) · [Prüfprotokoll](#pruefung)

<a id="auftrag"></a>
## 1 · Wie sich der Auftrag entwickelt hat

Die früheren Wünsche ergänzen sich, haben aber unterschiedliche Priorität. Maßgeblich sind der aktuelle Wunsch nach Entlastung und die zuletzt vereinbarten Entscheidungen. Die rechte Spalte bewertet die Umsetzung. Die folgenden Vorschläge sind noch keine beschlossenen Funktionen.

| Entwicklung | Gewolltes Ergebnis | Stand und Konsequenz |
| --- | --- | --- |
| 5. Dezember · [Erste Laborversion und Projektzentrale](../STATE.md#projektzentrale) | Repo einmal übergeben, Quelle lesen, installieren, prüfen, für eigene Fragen bewerten. | Checkout, Profile, lokale Historie, Projekte und Fragen sind vorhanden. Projektdaten dürfen den ersten Versuch nicht erschweren. |
| 5.–7. Dezember · [Archiv](../STATE.md#archiv-und-laborspeicher), [Bedienungsreview](bedienung-2026-12-07.md), [Praxisvergleich](neon-coil-backends-2026-12-07.md) | Wenige Klicks, Sterne als Ideenpool, ehrliche W-Fragen, Wertung mit Gründen. Verwerfen, aufräumen und gezielt zurückholen. | Gute Grundlage für eine langfristige Sammlung. Die aussagekräftigsten Vergleiche beruhen auf speziell gebauten Versuchen. |
| 7.–10. Dezember · [Agenten](../README.md#mcp-integration), [Community](../README.md#community-pool), [Installation](../README.md#install-the-public-workbench) | Eigene Zugänge, Automatisierung über CLI und MCP, gemeinsames technisches Wissen bei privaten Entscheidungen. | Lokal weit entwickelt. Der öffentliche Installer und die Schnittstellen bilden verschiedene Teile davon ab. |
| 10.–11. Dezember · [Eigenständiger Nutzen](../README.md#open-from-a-development-checkout), [VM-Labor](../README.md#disposable-local-vms) | Ohne Projekt verstehen, installieren, Nutzen messen und bei Unklarheit direkt weiterfragen. | Es gibt Messvorschläge, separate Messungen, VM-Berichte und Folgefragen. Die erste Standardprobe liefert noch keinen durchgängigen Nutzennachweis. |
| 12. Dezember · [Teamentscheidung](DECISIONS.md), [Oberflächenkonzept](../DESIGN.md) | Ein früher getestetes Werkzeug über seine Aufgabe finden. Ergebnis und Grenze sofort sehen. | In der lokalen Version umgesetzt. Eine Suche nach Tippfehlern findet Tachyon. Die Aussage gilt für die getesteten Orte. Ein größerer Datensatz steht noch aus. |

**Was heute Vorrang hat.** Jedes öffentliche Repo lässt sich zunächst für sich betrachten. Ein persönlicher Bedarf kann die Aufgabe schärfen. Kajuto und persönliche Wertung kommen dort hinzu, wo der Nutzer das möchte. Die Oberfläche bleibt englisch. Die vorhandene deutsche und englische Aufgabensuche erleichtert den Einstieg.

<a id="praxis"></a>
## 2 · Was reale Proben über die Automatisierung verraten

Am 13. Dezember wurden fünf gespeicherte Repository-Verläufe in einer lokalen Installation schreibgeschützt ausgewertet. Drei Standardläufe und zwei VM-Läufe sind die Grundgesamtheit dieser Momentaufnahme. Hinzu kommen zwei ergänzende Messungen für dasselbe Werkzeug und eine VM-Folgeprobe. Sie zählen nicht als zusätzliche Repositories. Die historischen Läufe stammen aus mehreren Entwicklungsständen. Es handelt sich um eine kleine Anlassstichprobe, **keinen Benchmark von 0.1.8**.

| Werkzeug und getesteter Stand | Direkt beobachtet | Welche Entscheidung trägt das? |
| --- | --- | --- |
| Magnitude · `3cfc213a23` | Das Docker-Image fehlte. Gespeicherter Gesamtstatus `fertig`, Test `ungeprüft`, Urteil offen. | Umgebung vorbereiten. Über die Qualität des Werkzeugs sagt der Versuch nichts aus. Die aktuelle Vorbereitung kann fehlende Images vor dem Test abfangen. |
| SleepyToken · `4637277172` | Rust fand offline das Paket `anyhow` nicht. Erst eine separate Prüfung des Releases 1.0.4 fand zwei von drei Ideen. Ein weiterer Vergleich prüfte eine kleine CSV-Aufgabe. | Für diese kleine Aufgabe direkt mit Codex arbeiten. Der Nutzen eines längeren, unbeaufsichtigten Nachtlaufs bleibt offen. Release und lokal unvollständiger Build sind getrennte Befunde. |
| Hindsight · `33f51b28e4` | Acht Importfehler beim Einsammeln der Python-Tests. Kein ausgeführter Funktionsnachweis und kein Codex-Urteil. Die aktuelle Werkbank erkennt den blockierten Test. | Zuerst das richtige Teilpaket mit seinen Importpfaden isolieren. Danach eine Testinformation speichern und gezielt wiederfinden. Gegenwärtig keine Produkteinschätzung. |
| MDN-Beispielseite · `ce5b1ceef4` | Die Demo in der VM beantwortete den HTTP-Aufruf. | Erreichbarkeit belegt. Für einen Bediennachweis müsste der Browser ein sichtbares Sollverhalten prüfen. |
| Tachyon · `92d08459fb` | 38 Integrationstests, eigener CSV-Versuch, anschließend in derselben VM zwei exakte Kontrollen und sechs Schreibfehler. Alle acht ersten Treffer hatten den erwarteten Namen und die richtigen Koordinaten. | Für die getestete Ortssuche ausprobieren. Der Umfang beträgt **zwei künstliche Orte**. Ähnlich benannte Nachbarn, größere Datenmengen und Laufzeitverhalten sind offen. Der konkrete Versuch wurde zugeschnitten. |

**Drei Standardläufe, zwei abgeschlossene Auswertungen und kein erfolgreich ausgeführtes Nutzenszenario.** Bei allen dreien fehlte ein bestätigter Bedarf. Dass keine persönliche Punktzahl entstand, entspricht den Regeln. In keinem der drei gespeicherten Standardberichte liegen die heutigen strukturierten Felder für einen Nutzenplan samt Beobachtung vor. Ältere Berichte entstanden teilweise vor Einführung dieser Felder. Daraus lässt sich keine Fehlerquote der heutigen KI ableiten.

### Warum SleepyToken mehr sagt als ein grüner Test

| Messung für dieselbe kleine Aufgabe | Codex direkt | SleepyToken mit Codex |
| --- | ---: | ---: |
| Verstrichene Minuten | 0,14 | 1,35 |
| CSV im ersten Anlauf korrekt | ja | ja |
| Korrekturen und Nacharbeit | 0 · 0 Minuten | 0 · 0 Minuten |
| Eingabe- und Ausgabetokens einschließlich Cache | 78.974 | 252.438 |

Der Umweg dauerte 1,21 Minuten länger und zählte rund 3,2-mal so viele Tokens. Je Variante gab es einen Lauf. Exakte Kosten, Kontingentverbrauch und aktive Aufmerksamkeit wurden nicht gemessen. Die Werkbank kann diesen Vergleich bereits speichern. Die Versuchsanordnung kam separat hinzu. **Genau diese Art von Vergleich sollte die Werkbank für Sparversprechen selbst vorbereiten.**

### Was aus dem Spielevergleich übertragbar ist

Der [Neon-Coil-Vergleich](neon-coil-backends-2026-12-07.md) dokumentiert 90, 75 und 70 Punkte für Nakama, SpacetimeDB und Supabase im begrenzten Übungsszenario. Das war eine eigene Untersuchung. Zwei übereinstimmende leere Ranglisten würden auch bei einer nie gewerteten Partie gleich aussehen. Erst ein nachgewiesener Eintrag, überprüfte Spieler und zwei unabhängige Lesevorgänge machen die Aussage belastbar. Dieses Muster ist wiederverwendbar. Die Punkte lassen sich nicht auf die offizielle Liga, Lastfestigkeit oder beliebige andere Spiele übertragen.

<a id="gegenproben"></a>
## 3 · Wo die Werkbank heute zu viel oder zu wenig sagt

Die folgenden Eingaben sind synthetische, lokal ausgeführte Gegenproben auf dem untersuchten Quellstand. Sie greifen weder auf fremde Repositories noch auf einen KI-Anbieter zu. Sie prüfen die Regeln der Werkbank. Es gibt keinen Beleg dafür, dass ein realer Nutzer bereits eine falsche KI-Empfehlung erhalten hat.

| Eingabe | Reproduziertes Verhalten | Bedeutung und Abnahmekriterium |
| --- | --- | --- |
| VM-Folgeprobe erwartet 2/2 Treffer. Befehl endet mit Code 0 und meldet 0/2. | [reportEvidence](../src/report-advisor.js#L23) liefert `Check passed`. | **Höchste Priorität.** Der Prozess war erfolgreich. Der fachliche Vergleich ist negativ. Fehlt ein verlässlicher Vergleich, muss der Nutzen offen bleiben. |
| Eine Bewertung behauptet `resolved` und zitiert wörtlich „0/2 correct first hits“. | [checkedReason](../src/assess.js#L76) akzeptiert den Text im Testprotokoll und behält `resolved`. | Ein echtes Zitat kann der Schlussfolgerung widersprechen. Eine KI darf einen fehlgeschlagenen Soll-Ist-Vergleich nicht überschreiben. |
| Ein Repo besitzt ausschließlich eine abgeschlossene VM-Probe. | In der isolierten Testdatenbank zeigt `store.workspace()` eine VM. [MCP-Repository-Kontext](../src/mcp-library.js#L22) hat null jüngste Läufe und kein VM-Feld. [CLI](../src/cli.js#L69) liefert null Standardläufe. | Agenten können eine schon beantwortete Frage erneut testen. Abnahme durch identische Versuchskennung, Aussage und Grenze in Browser, CLI und MCP. Der allgemeine Workspace und der gezielte Kontext sind verschiedene Zugriffe. |
| Repo-Wurzel enthält Python-, npm- und Rust-Manifeste mit npm-Testskript. | [recipe](../src/trial.js#L12) wählt Python. | Eine Prioritätsliste kennt die gesuchte Funktion nicht. Bei mehreren Paketen den gewählten Einstiegspunkt begründen und ungetestete Komponenten nennen. Das belegt keine konkrete Fehlerursache bei Hindsight. |
| Ein neuer VM-HTTP-Test folgt auf eine ältere Messung mit 8/8. Eine weitere Ausgabe endet nach „2/2 ok“ mit „Finished.“ | [latestVM und measuredLine](../public/trial-evidence.js#L7) bevorzugen im ersten Fall den jüngeren VM-Lauf. Im zweiten bleibt die Kurzkennzahl leer. | Die Historie bleibt erhalten. Der stärkste passende Beleg sollte direkt neben dem neuesten Versuch sichtbar sein. Kennzahlen brauchen eigene Felder. |

Die VM-Auswertung kennt bereits Sonderfälle für leere Testläufe, verlangt Quellen und weist die KI an, den Befehlsstatus kritisch zu hinterfragen. [Das Antwortschema](../src/report-advisor.js#L163) erlaubt bei `Check passed` und `Check failed` weiterhin alle drei Empfehlungen. Eine fehlgeschlagene Erwartung kann durchaus ein aussagekräftiger Gegenbeleg sein. Die belastbare Grenze muss auf Ebene der geprüften Aussage liegen.

**Zwei weitere Stellen erklären, warum sich das Verhalten uneinheitlich anfühlt.** Im [Standardlauf](../src/evaluate.js#L14) bedeutet `fertig`, dass die Auswertung gespeichert ist. In der [VM](../src/vm-lab.js#L195) kann `ready` auch nach einem fehlgeschlagenen Test bedeuten, dass der Gast für weitere Versuche bereitsteht. Bei Python erkennt [pytestNotRun](../src/trial.js#L234) inzwischen auch das vorzeitige Ende mit Code 1 beim Sammeln der Tests. Beim [Rückblick auf frühere Startprobleme](../src/automation.js#L50) werden nur die Codes 2, 3 und 4 berücksichtigt. Der gespeicherte Hindsight-Fall würde dort übergangen. Die Reparatur im laufenden Versuch hat eigene Regeln. Ein erneuter Hindsight-Lauf wurde nicht durchgeführt.

<a id="luecken"></a>
## 4 · Lücken entlang des gesamten Arbeitsablaufs

**Lesart.** „Trägt“ bedeutet, dass der konkrete Teilzweck im untersuchten Stand nachvollziehbar erfüllt ist. „Teilweise“ kennzeichnet einen verbleibenden manuellen Schritt oder eingeschränkte Abdeckung. „Offen“ bezeichnet fehlenden Nachweis für das Produktziel. Die Prioritäten richten sich nach dem Risiko einer Fehlentscheidung und vermeidbarer Handarbeit.

| Ziel | Was heute trägt | Lücke und Folge |
| --- | --- | --- |
| Fund sofort aufnehmen | **Trägt.** [Direkteingabe, Tags und ganze Zeile](../public/workbench.js), speichern oder testen, archivierte Entscheidungen wiedererkennen. | Der Nutzer wählt früh zwischen Standard- und VM-Probe. Ein gemeinsamer Start sollte den günstigsten erlaubten Weg vorschlagen. |
| Interessante Sterne finden | **Teilweise.** [GitHub-Anmeldung und Abgleich](../README.md#star-inbox), private Sterne je nach Zugriff, [Inhaltsanalyse](../src/star-content.js) und [Projektvorschläge](../src/star-matches.js). | Zuordnung und Reife belegen keine Eignung. Private Sterne bleiben vom öffentlichen Prüflauf getrennt. Eine große Liste sollte zunächst mit vorhandenen Informationen vorsortiert werden. |
| Vor dem Start verstehen | **Trägt für die Orientierung.** [Neun W-Fragen](../public/repository-brief.js) trennen dokumentiert, hier getestet und offen. Der Standardbericht kann die Installation mit Quellbeleg zeigen. | Der dokumentierte Installationsweg kann vom tatsächlich erfolgreichen Weg abweichen. Beides mit Plattform, Version, Eingriffen und Dauer nebeneinander zeigen. |
| Pflege, Code und Risiken bewerten | **Teilweise.** [GitHub-Signale](../src/github.js), Testdateien, Workflows, [passive Prüfung](../src/engineering.js) von bis zu 100 fixierten Paketversionen und zwölf Containerkonfigurationen. | Die Stichprobe belegt keine allgemeine Sicherheit oder Wartbarkeit. Abdeckung, unbekannte Anteile, Lizenz, Plattformgrenzen, Abhängigkeiten von Diensten und konkrete Betriebsfolgen ausweisen. Popularität rechtfertigt einen genaueren Blick. |
| Installieren und Fehler reparieren | **Teilweise.** [Vorbereitung](../src/trial-environment.js), [Python-Planung und begrenzte npm-Korrektur](../src/automation.js), isolierte Container, [Lima-Gäste](../src/vm-lab.js). | Ein Offline-Fehler, ein falscher Paketpfad und ein echter Programmfehler erfordern unterschiedliche Reaktionen. Bereits bekannte Startfehler über alle Pfade gleich klassifizieren. |
| Einen realen Nutzen testen | **Offen als allgemeiner Standard.** [Projekt- und README-Tests](../src/trial.js), Sonderfälle für MimVox, Nakama und [CorvinOS](../src/automation.js#L168), eigene VM-Befehle. | Der Nutzentest entsteht oft nach der ersten Probe. Eine bestandene Testsuite belegt die konkrete Aufgabe nur dann, wenn Eingabe, Soll und Ergebnis dazu passen. |
| Bericht und Folgefrage | **Teilweise.** [VM-Beurteilung, Chat und Folgeprobe](../src/report-advisor.js), [Standard-Folgeprobe](../src/followup.js). Die vorherige Empfehlung bleibt erhalten. | Ein erfolgreicher Prozess ist zu schwach als Nachweis. Chat und VM-Planung verwenden Codex, auch wenn ein anderer Anbieter für die Beurteilung dient. Kosten und Anbieter vorab erkennbar machen. |
| Persönlich bewerten | **Trägt für bestätigten Bedarf.** [Regeln](../public/scoring.js) gewichten Aufgabeneignung mit 50 %, Zuverlässigkeit und Einrichtung mit je 25 %. [Neubewertung](../src/reevaluation.js) hat eine Vorschau und erhält die Historie. | VM-Befunde und separate Messungen fließen nicht automatisch ein. Ein fehlender persönlicher Score darf die technische Aussage nicht verdecken. Eine Neuberechnung erzeugt keine neue Messung. |
| Projekte und Alternativen vergleichen | **Teilweise.** [Kajuto](../src/kajuto.js), offene Fragen, bestätigter Bedarf, [vergleichbare Praxisberichte](../src/practice.js). | Die drei Backends waren ein Sonderfall. Für Vergleichbarkeit brauchen alle Kandidaten dieselbe Aufgabe, Datenbasis und Erfolgsschwelle. Unterschiedliche Reichweiten markieren. |
| Wiederfinden und erneut prüfen | **Teilweise.** [Aufgabensuche](../public/trial-evidence.js), [Wiedervorlage](../public/revisit.js), archivierte Gründe und Änderungsvergleich. | Wortschatz und Aktualität ersetzen keine fachliche Zuordnung. Wenn eine Änderung den Ablehnungsgrund berührt, den damaligen Versuch mit identischen Prüfwerten anbieten. |
| Maschine sauber halten | **Trägt für einzelne Bereiche.** [Vorschau, Prüfung und Beleg für lokale Dateien](../src/archive.js), separate VM-Vorschau, Bericht bleibt nach Entfernung lesbar. | Checkout, VM, gemeinsam genutzte Images und Caches getrennt bilanzieren. Eine gemeinsame Abschlussansicht sollte zeigen, was verbleibt. Tatsächlich frei gewordener Platz kann von der Schätzung abweichen. |
| Über Agenten delegieren | **Teilweise.** [CLI mit JSON-Hilfe](../src/cli-help.js), [MCP-Werkzeuge](../src/mcp.js), Skills, [Tasks](../src/mcp-tasks.js) und Abbruch. | Der gezielte Repository-Abruf übersieht VM-Befunde. Der MCP-Start nimmt URL und Projekt-IDs entgegen. Eine konkrete neue Prüffrage lässt sich so nicht in einem Schritt übergeben. Der laufende lokale Dienst ist Voraussetzung. |
| Community und eigene Zugänge | **Teilweise.** Je Person lokales Labor, eigener GitHub-Zugang und KI-Anbieter. Nach Aktivierung gehen geeignete technische Ergebnisse automatisch in den [begrenzten Pool](../src/community-protocol.js#L20). | Das Format umfasst höchstens zwei standardisierte Containerprüfungen pro Beitrag. Freie VM-Ausgaben und persönliche Messungen bleiben privat. Erst normierte, reproduzierbare Prüffälle erweitern. |
| Andere Nutzer erreichen | **Versionslücke.** Lokal und im frisch geprüften Paket liegt 0.1.8 vor. [Öffentliche Installationsseite](https://isitworth2use.moinsen.dev/install) und [Installationsskript](https://isitworth2use.moinsen.dev/install.sh) verwiesen am 13. Dezember auf 0.1.2. | CLI-Erweiterung, neue Nutzenansicht, VM-Labor, Berichtschat und Aufgabensuche kamen später. Vor öffentlichen Tests die ausgelieferte Version sichtbar abgleichen und mit frischer Installation abnehmen. |

<a id="bedienung"></a>
## 5 · Wie sich eine gute Probe anfühlen sollte

**Vorschlag für die englische Werkbank, hier auf Deutsch erläutert.** Für einen normalen Versuch reichen nach der Ersteinrichtung ein Link und eine Startaktion. Die Werkzeugzeile, die W-Fragen und die Trennung von Speichern und Ausführen bleiben erhalten.

1. **Einfügen.** Der vorhandene Bericht oder frühere Ablehnungsgrund erscheint sofort. Ohne Auftrag zum Start gibt es weder Installation noch KI-Aufruf. Bei einem neuen Repo zeigt die Werkbank aus verfügbaren Angaben einen typischen Anwendungsfall. Eine freiwillige Zeile „Was möchtest du damit schaffen?“ verfeinert ihn.
2. **Ausprobieren.** Ein Start umfasst im erlaubten Rahmen Vorbereitung, kleinste aussagekräftige Aufgabe, Bewertung und dokumentierte Ablage. Das System zeigt den gewählten Weg, Datenzugriff, Zeit- und Platzgrenze. Nur bei entscheidender Mehrdeutigkeit oder zusätzlicher Freigabe fragt es nach. Man kann den Plan vorab bearbeiten.
3. **Entscheiden.** Oben stehen Einsatz, Urteil, stärkster Beleg, wichtigste Grenze und genau eine empfohlene Aktion. Darunter folgen geprüfte Installation, Aufwand, Alternativen, Reife und Risiken. Protokolle, Chat und persönliche Punkte bleiben erreichbar.
4. **Abschließen.** Behalten, für eine Bedingung beobachten oder mit Grund archivieren. Die Vorschau zeigt Dateien, erwartete Freigabe und verbleibende Daten. Das Löschen braucht eine eindeutige Bestätigung. Beim Wiedersehen steht der frühere Grund neben der relevanten Änderung.

### Drei Antworten, die sich bereits aus den vorhandenen Daten schreiben lassen

| Erste Zeile | Beleg und Grenze | Passende Aktion |
| --- | --- | --- |
| **Tachyon · Für die kleine Ortssuche ausprobieren** | 6/6 Schreibfehler und 2/2 Kontrollen korrekt. Zwei Orte, keine ähnlich benannten Alternativen im Index. | Mit ähnlich benannten Orten prüfen |
| **SleepyToken · Bei dieser kurzen CSV-Aufgabe direkt mit Codex arbeiten** | Gleiches Ergebnis ohne Nacharbeit. Der Umweg dauerte 1,21 Minuten länger. Ein Durchlauf je Weg. | Nur bei Bedarf längere Stapelaufgabe vergleichen |
| **Hindsight · Nutzen noch offen** | Die Testumgebung konnte acht Importe nicht auflösen. Das Speichern und Wiederfinden von Informationen wurde nicht geprüft. | Teilpaket prüfen und denselben Versuch fortsetzen |

Eine belegte Ablehnung gilt für eine konkrete Verwendung. Wer persönlich keinen Bedarf hat, kann sofort archivieren. Damit spart die Werkbank im besten Fall sogar die gesamte Installation.

### Wie gut ist das Werkzeug selbst?

Für eine belastbare technische Einschätzung würde ich vier Aussagen mit jeweils einem Beleg und einer Grenze verlangen. Eine fehlende Beobachtung bleibt offen. Der vorhandene persönliche Score kann danach wie bisher die Eignung für den eigenen Bedarf ausdrücken.

| Frage | Was die Werkbank konkret liefern sollte |
| --- | --- |
| Funktioniert der versprochene Kern? | Eine typische Eingabe, das tatsächlich erzeugte Ergebnis und einen kontrollierten Grenzfall. |
| Ist es zuverlässig einsetzbar? | Wiederholung mit frischem Zustand, Verhalten bei falscher Eingabe, Unterschiede zwischen dokumentierter und erfolgreicher Installation. |
| Wie aufwendig ist der Betrieb? | Benötigte Dienste, lokale Ressourcen, Zugangsdaten, Folgekosten und ein nachvollziehbarer Weg zur vollständigen Entfernung. |
| Wie gut ist es zu verantworten? | Lizenzhinweis mit Quelle, jüngste Pflege relevanter Komponenten, Testabdeckung des tatsächlich berührten Pfads, konkrete Abhängigkeitsbefunde und verbleibende Ungewissheit. Alter und Sterne als Kontext anzeigen. |

<a id="architektur"></a>
## 6 · Architekturvorschlag

**Den lokalen Node-Dienst mit SQLite beibehalten.** Der Engpass liegt in den unterschiedlichen Bedeutungen von „Probe“ und „bestanden“. Ein weiterer Dienst würde diese Frage weiterhin offenlassen. Browser, CLI und MCP sollten auf denselben Anwendungsfall zugreifen. Docker und Lima bleiben Ausführungswege mit unterschiedlichen Berechtigungen.

```text
GitHub-Link oder Stern  +  freiwillige Aufgabe  +  vorhandenes Wissen
                                │
             Schon beantwortet? Archiviert? Was ist neu?
                                │
          Versuchsplan mit Beispieldaten, Soll und Grenzen
                                │
         Erlaubte Umgebung wählen und Voraussetzungen prüfen
                   ┌────────────┴────────────┐
            Container / offline       VM / eigener Gast
                   └────────────┬────────────┘
                                │
         Eingaben und Ausgaben unabhängig mit Soll vergleichen
                                │
         Beleg speichern → Regeln anwenden → KI erklärt Grenzen
                                │
            Eine Ergebnisansicht für Browser, CLI und MCP
                    ┌───────────┴───────────┐
           Entscheidung / Archiv       gezielte Folgeprobe
           Speicherfreigabe             mit gleichem Maßstab
```

### Was an den bestehenden Modulen geändert werden sollte

| Schritt | Wo heute | Empfohlene Änderung |
| --- | --- | --- |
| Aufgabe planen | [evaluate](../src/evaluate.js#L53) führt den Versuch vor [assess](../src/assess.js#L152) aus. [automation](../src/automation.js) plant bereits Teile der Einrichtung und Testauswahl. | Vor der Installation eine konkrete Behauptung in Eingabe, Sollwert, unabhängige Prüfung und Grenze übersetzen. Falls die Funktion unklar bleibt, die unsichere Behauptung kennzeichnen und genau eine entscheidende Rückfrage anbieten. |
| Ausführung steuern | [Container](../src/trial.js), [VM](../src/vm-lab.js), [Standard-Folgeprobe](../src/followup.js) haben eigene Zustände. | Gemeinsame Schritte für Vorbereitung, Einrichtung, Aufgabe, Prüfung und Abschluss. Bestehende Ausführer kapseln. Je Schritt Abbruch, Laufzeit, Artefakte und wiederaufnehmbaren Zustand speichern. Ein abgebrochener oder mehrfach abgerufener Auftrag darf keinen doppelten Prüflauf verursachen. |
| Ergebnis prüfen | [Zitatprüfung](../src/assess.js#L76), [VM-Auswertung](../src/report-advisor.js#L23), [Kurztext](../public/trial-evidence.js#L7) verwenden unterschiedliche Signale. | Strukturierte Einzelbeobachtungen unabhängig von der Konsolenausgabe bewerten. Prüfling, KI und Vergleichsregel trennen. Die KI darf die Aussage präzisieren oder einschränken. Aufwerten braucht einen neuen Beleg. |
| Ergebnisse lesen | [Store](../src/store.js#L90) ergänzt Labordaten, [Server](../src/server.js#L398) und [MCP-Kontext](../src/mcp-library.js#L22) greifen teils direkt auf die Bibliothek zu. | Eine gemeinsame Abfrage nach Repo, Aufgabe und Revision liefert jüngsten Versuch, stärksten passenden Beleg, Gegenbelege und offene Frage. Bereits gespeicherte Versuche lesbar lassen. Eine ältere Messung behält ihren damaligen Umfang. |
| Bewerten und aufräumen | [Bedarf](../src/need.js#L108), [Regeln](../src/reevaluation.js), [Archiv](../src/archive.js) und [VM-Speicher](../src/vm-lab.js) lösen Teilaufgaben. | Persönliche Entscheidungen separat speichern. Neue Messungen zunächst zur Übernahme vorschlagen. Ein gemeinsames Verzeichnis pro Versuch führt Ressourcen und ihren Besitzer. Nur eindeutig zugeordnete Ressourcen nach Vorschau freigeben. |

### Vier unabhängige Aussagen pro Bericht

| Aussage | Mögliche Werte | Wer entscheidet? |
| --- | --- | --- |
| Ist der Ablauf beendet? | wartet, läuft, beendet, unterbrochen | Auftragssteuerung |
| Lief die vorgesehene Prüfung? | ausgeführt, blockiert, übersprungen | Ausführungsprotokoll |
| Erfüllt das Werkzeug diese Aufgabe? | belegt, widerlegt, offen | Vorher festgelegter Soll-Ist-Vergleich samt Kontrollen |
| Lohnt es sich für mich? | ausprobieren, zurückstellen, beobachten, offen | Nutzerbedarf, Vergleich zum bisherigen Weg, Aufwand und persönliche Entscheidung |

**Beispiel.** Der Suchprozess endet regulär. Die Eingabedatei wurde eingelesen. Zwei geprüfte Treffer sind falsch. Wenn die Kontrollabfrage und die Auswertung funktionieren, ist die Erwartung widerlegt. Misslang schon das Einlesen oder ist das Format unklar, bleibt die Frage offen. Ein kaputtes Messverfahren darf dem Werkzeug keine Minuspunkte einbringen.

Für jeden neuen Versuch genügen zunächst die vorhandene SQLite-Datenbank und ein versionierter Datensatz. Er enthält Aufgabe, Herkunft des Plans, Revision oder Release samt Prüfsumme, Umgebung, Eingabedaten oder deren Fingerabdruck, Sollwerte, Istwerte, Vergleichsregel, Quellen, Eingriffe, Dauer, Abbruchgrund und verbleibende Ressourcen. Die KI-Beurteilung verweist auf diese Daten. Eine geänderte Frage oder ein anderer Versionsstand erhält einen neuen Versuch mit Verweis auf den Vorgänger. Unbekannte Werte bleiben ausdrücklich unbekannt.

### Welche Aufgaben lassen sich praktisch automatisieren?

| Typ | Geeigneter erster Versuch | Gegenkontrolle |
| --- | --- | --- |
| Kommandozeilenwerkzeug | Kleine Datei verarbeiten und Ergebnis mit unabhängiger Referenz vergleichen. | Eine falsche oder leere Ausgabe muss auch bei Exit 0 auffallen. |
| Bibliothek | Ein minimales fremdes Beispiel gegen die installierte Bibliothek ausführen. | Mit abweichender Eingabe muss die Ausgabe erwartbar variieren. |
| Dienst oder API | Einen eindeutig markierten Datensatz anlegen und von einem zweiten Client lesen. | Vorher fehlt die Markierung. Eine leere Antwort gilt nie als Bestätigung. |
| Webanwendung | Im Browser eine Kernaktion ausführen und nach Neuladen ihren sichtbaren Effekt prüfen. | Eine erreichbare Startseite allein lässt den Nutzen offen. |
| Produktivitätswerkzeug | Gleiche Aufgabe, identische Abnahmeregeln, bisheriger Weg gegen Werkzeug, aktive Zeit und Nacharbeit messen. | Ohne gleichwertiges Ergebnis entfällt der Geschwindigkeitsvergleich. |
| Spezialhardware, Login oder bezahlter Dienst | Voraussetzungen und konkrete Restfrage dokumentieren. Einen zulässigen Teilversuch anbieten. | Ein simulierter Dienst belegt keine echte Integration. |

### Betriebsgrenzen für eine glaubwürdige Automatik

- **Autonomie eingrenzen.** Vorab erlaubte Aufgaben innerhalb eines Zeit-, Platz- und Anbieterbudgets ausführen. Keine stillen Wechsel von offline zu online, vom Gast zum Host oder zu bezahlten Diensten. Ein vorgeschlagenes freies Gastkommando bleibt prüfbar und bestätigungspflichtig. Im ersten Ausbau nur begrenzte, deklarative Prüfschritte automatisch starten.
- **Fehler gezielt behandeln.** Bei fehlender Voraussetzung höchstens einen begründeten Reparaturversuch im vereinbarten Rahmen vornehmen. Gleiche Aufgabe, identisches Soll, beide Versuche sichtbar. Bei inhaltlichem Fehlschlag keine Abschwächung der Aufgabe. Ein ausgefallener KI-Anbieter lässt den regelbasierten Befund lesbar.
- **Vertrauliches lokal halten.** Repository-Inhalte und Ausgaben als fremde Daten behandeln. Keine Zugangsdaten oder unbeteiligten Projektdateien an den Gast geben. Vor KI-Nutzung Anbieter und übertragene Ausschnitte erkennbar machen. In den Community-Pool nur freigegebene standardisierte Ergebnisse mit Version und Umgebung aufnehmen. Widersprüche zwischen Maschinen sichtbar halten.
- **Kosten ehrlich bilanzieren.** Verstrichene Zeit, aktive Handarbeit, Nacharbeit, belegten Speicher und gemeldete Nutzung separat erfassen. Tokens mit Cache ergeben ohne Abrechnungsdaten keine verlässlichen Kosten. Bei unbekanntem Preis keine Null anzeigen.

<a id="plan"></a>
## 7 · Empfohlene Reihenfolge

**Variante A wird empfohlen.** Zuerst eine belastbare Entscheidung für einen häufigen Werkzeugtyp ermöglichen. Variante B wäre, sofort weitere Sprachen, Installationspfade und VM-Umgebungen abzudecken. B würde mehr Repositories starten können, lässt den nachgewiesenen Fehler „0/2 und trotzdem bestanden“ jedoch bestehen. Erst nach einer belastbaren Messung lässt sich beurteilen, welche zusätzliche Umgebung wirklich Arbeit spart.

| Reihenfolge | Lieferumfang | Prüfkriterium für den Abschluss |
| --- | --- | --- |
| 1 · Aussage absichern | Prozess, geprüfte Wirkung und persönliche Eignung trennen. Einheitlichen Lesezugriff für alle Oberflächen schaffen. | 0/2 trotz erfolgreichem Befehl erzeugt kein positives Urteil. Ein fehlender Import bleibt blockiert. Ein Werkzeug mit reiner VM-Probe und eines mit separater Messung zeigen überall dieselben Belege. |
| 2 · Eine vollständige erste Probe | Dateibasiertes Kommandozeilenwerkzeug, vom Link über eine selbst gewählte Beispielaufgabe bis zu einer nachvollziehbaren Empfehlung und Speichervorschau. Ohne Projekt. | Tachyon mit ähnlichen Ortsnamen und zusätzlich ein vorher ungesehenes Werkzeug desselben Typs. Keine handgeschriebenen Spezialbefehle beim Abnahmelauf. Die Referenzwerte kennt die prüfende Instanz vorab. |
| 3 · Die häufigsten Blockaden beseitigen | Paketwahl in Mehrpaket-Repos, reproduzierbare Installation und Wiederaufnahme. Gemeinsame Liste für Minuten, Eingriffe und Speicher. | Hindsight gezielt im passenden Teilpaket prüfen oder die konkret fehlende Voraussetzung benennen. Offline fehlende Pakete ergeben kein Qualitätsurteil. Nach Abbruch bleiben Bericht und Aufräumvorschau erhalten. |
| 4 · Nutzen vergleichbar machen | Zweiten Werkzeugtyp nach den tatsächlichen Funden wählen. Gleiche Versuche für Alternativen, frühere Versionen und den bisherigen Arbeitsweg wiederverwenden. | SleepyToken-Vergleich mit gleicher Ergebnisprüfung und getrennter aktiver Zeit. Bei erneutem Import eines abgelehnten Repos dieselbe offene Frage und den Änderungsgrund zeigen. |
| 5 · Breiter verteilen | Nach Freigabe den öffentlichen Installer angleichen. Bewährte Prüffälle für die Community standardisieren. | Frische Installation und Update erhalten Historie und Entscheidungen. Ein Testbeitrag enthält keine privaten Eingaben. Eine fremde erfolgreiche Probe wird klar als solche gekennzeichnet. |

**Bewusst zurückstellen.** Einen pauschalen Qualitätsscore, eine erneute vollständige Neugestaltung der Oberfläche, Performance-Ranglisten aus nicht vergleichbaren Versuchen und automatisches Ausführen aller Sterne. Sie erhöhen die Gefahr teurer oder irreführender Ergebnisse. Als unmittelbare Verbesserung der Bedienung reicht die gemeinsame Entscheidungsansicht.

<a id="messung"></a>
## 8 · Wie wir belegen, dass die Werkbank Arbeit spart

**Hauptmaß ist die aktive Arbeitszeit bis zu einer belastbaren Entscheidung.** Dazu gehören Einrichten, Eingriffe, Lesen, Korrekturen und Aufräumen. Reine Wartezeit separat erfassen. Der bisherige Datenbestand liefert dafür keine belastbare Ausgangszahl. Auch die 146 bestandenen Softwaretests beantworten diese Produktfrage nicht.

**Vorgeschlagener Pilot.** Vor dem Ausbau 20 bisher nicht auf das System zugeschnittene öffentliche Repositories aus dem normalen Entdeckungsstrom festlegen. Pro Werkzeugtyp vier Fälle aus CLI, Bibliothek, Dienst, Web und Produktivität. Vorab die Aufgaben, die unabhängige Ergebnisprüfung und das Zeitbudget festhalten. Die bekannten Beispiele aus diesem Review zusätzlich als Regressionstests verwenden. Nach jedem Ausbau denselben Maßstab auf unverbrauchten Fällen prüfen.

| Was messen? | Wie auswerten? | Vorgeschlagene Zielmarke, noch unbestätigt |
| --- | --- | --- |
| Tatsächlich gesparte Handarbeit | Je Aufgabe manuell, mit dem üblichen direkten KI-Auftrag und mit der Werkbank vergleichen. Gleiche Revisionen und Ressourcen, Reihenfolge wechseln, frische Umgebungen. Aktive Minuten paarweise auswerten. | Mindestens 50 % geringere mediane aktive Zeit gegenüber dem üblichen KI-Auftrag bei vergleichbarer Entscheidungsqualität. |
| Selbstständigkeit | Anzahl verlässlich beantworteter Fragen ohne fremde Befehle oder manuelle Nacharbeit geteilt durch alle begonnenen Aufgaben. Blockaden, Abbrüche und offene Fälle gesondert sichtbar halten. | Im ersten vollständig unterstützten Typ mindestens drei von vier. Auch die Quote über alle 20 zeigen. |
| Fehlentscheidungen | Vorab definierte Kontrollen und unabhängige fachliche Prüfung der Antworten. Protokollierte Ja-, Nein- und offene Entscheidungen getrennt zählen. | Keine positive Empfehlung bei widerlegter Erwartung oder blockiertem Test. Keine pauschale Ablehnung durch einen Umgebungsfehler. |
| Restaufwand | Eingriffe, Wandzeit, KI-Nutzung, belegte und freigegebene Bytes sowie verbleibende Dateien je Versuch. Einmalige Einrichtung gesondert ausweisen. | Alle Versuche hinterlassen einen lesbaren Bericht und eine Bilanz. Nicht messbare Werte als unbekannt kennzeichnen. |

Eine nachweislich falsche Empfehlung zählt als Fehler, auch wenn sie schnell kam. Für Zeitvergleiche nur Paare mit gleichwertigen Antworten heranziehen und den verbleibenden Anteil unbedingt daneben veröffentlichen. So kann eine große Zahl abgebrochener Versuche den Zeitgewinn nicht schönrechnen. Die Pilotgröße dient der Richtungsentscheidung. Sie rechtfertigt keine allgemeinen Werbeversprechen.

<a id="pruefung"></a>
## 9 · Prüfprotokoll und Grenzen

**Quellen.** Produktverlauf und frühere Entscheidungen in [STATE.md](../STATE.md), [DESIGN.md](../DESIGN.md) und [Teamempfehlungen](DECISIONS.md), [README](../README.md), Versionsgeschichte und die oben verlinkten Ausführungspfade. Nicht alle historischen Versuche liegen im selben lokalen Labor. Die gespeicherten Befunde wurden gelesen und nicht neu erzeugt.

| Ausgeführt am 13. Dezember 2026 | Ergebnis | Beweiskraft |
| --- | --- | --- |
| `npm test` | 146 bestanden, 0 fehlgeschlagen, 0 übersprungen | Bestehende Regeln und Regressionen |
| `npm run test:ui` | Bestanden | [Isolierter Browserablauf](../checks/browser.js) mit großen und kleinen Ansichten, Testdaten, Archiv und gespeicherter VM-Evidenz |
| `npm run test:installer` | Bestanden · Paketbau und Prüfung rund 0,07 Minuten · 0.1.8 · SHA-256 beginnt mit `4bc15c5a2783` | [Lokales Paket](../checks/installer.js), Neuinstallation, CLI, MCP, Browser, erneute Installation und Fehlerfälle. Keine Veröffentlichung |
| Lokaler Datenbestand, lesend | Drei Standardberichte, zwei VM-Berichte, zwei Zusatzmessungen, eine VM-Folgeprobe | Echte Ergebnisse und Grenzen, keine repräsentative Erfolgsquote |
| Isolierte Gegenproben auf Modulebene | Die fünf Befunde aus Abschnitt 3 waren reproduzierbar | Keine simulierte KI-Antwort wurde als reale Anbieterleistung gewertet |
| Laufender Dienst und öffentlicher Einstieg | Lokaler Dienst beim Abruf nicht erreichbar. Die öffentlichen Installationsverweise zeigten 0.1.2. | Die bestehende Werkbank wurde für den Review nicht gestartet. CLI und MCP wurden in den isolierten Testläufen geprüft. |

**Reproduzierbare Minimalprobe.** Im untersuchten Checkout mit installierten Abhängigkeiten über `node --input-type=module` ausführen. Die ersten beiden Rückgaben zeigen die zu schwache Prüfung. Das sind Beobachtungen des alten Verhaltens, keine gewünschten Sollwerte.

```js
import { reportEvidence } from './src/report-advisor.js'
import { checkedReason } from './src/assess.js'
import { recipe } from './src/trial.js'
import { latestVM, measuredLine } from './public/trial-evidence.js'

const output = '0/2 correct first hits'
const check = { key: 'one', question: 'Both hits correct?', command: 'search',
  criterion: '2/2 correct first hits', state: 'complete', code: 0, output }
console.log(reportEvidence('vm', { steps: [], followups: [check] }).outcome)
console.log(checkedReason({ outcome: 'resolved', source: 'trial', quote: output },
  { state: 'bestanden', log: output }).outcome)
console.log(recipe(new Set(['pyproject.toml', 'package.json', 'Cargo.toml']),
  { 'package.json': '{"scripts":{"test":"npm-test"}}' }).title)
console.log(latestVM({ vmTrial: { testedAt: '2026-12-10', outcome: 'HTTP demo responded' },
  history: [{ measurements: [{ testedAt: '2026-12-09', result: '8/8 correct' }] }] }).outcome)
console.log(JSON.stringify(measuredLine({ output: '2/2 ok\nFinished.' })))
```

Erhalten wurden nacheinander `Check passed`, `resolved`, `Python tests`, `HTTP demo responded` und `""`. Für den Schnittstellenvergleich wurde zusätzlich in einem temporären Labor mit `openStore` ein Beispiel-Repo mit genau einem fertigen Datensatz in `vm_trials` und leerer Standardhistorie angelegt. Verglichen wurden `store.workspace().vmTrials`, `repositoryContext(url, store.library.workspace(), [])`, `store.library.repository(id).history` und `store.list()`.

**Grenzen.** Keine neue Installation fremder Repositories, keine neue KI- oder Live-VM-Probe, keine erneute GitHub-Synchronisierung, kein vollständiges Sicherheitsaudit und keine Befragung externer Nutzer. Dieses Review bewertet das Produkt und seine Entscheidungslogik. Die vorgeschlagenen Änderungen, der Pilot und ein öffentliches Update stehen aus.
