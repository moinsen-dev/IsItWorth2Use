# Welches Multiplayer-Backend lohnt sich für Neon Coil?

**7. Dezember 2026 · Empfehlung**

Die vorhandene City League behalten. Sie konnte das gewertete Duell selbst abwickeln und beiden Clients dieselbe Rangliste liefern. **Nakama** hat als Ergänzung für mehrere Spiele den größten Nutzen, wenn eine gemeinsame Spielerverwaltung, Spielersuche oder weitere Ranglisten gebraucht werden. Für die heutige Rangliste allein lohnt sich der zusätzliche Betrieb aus meiner Sicht noch nicht.

## Ergebnis in der Reihenfolge der Eignung

| Platz | Kandidat aus den GitHub-Sternen | Praktisch belegt | Aufwand und Grenze |
| --- | --- | --- | --- |
| 1 | [Nakama](https://github.com/heroiclabs/nakama) | Zwei Spielkonten, Nachrichten in beide Richtungen und eine gemeinsame Übungsrangliste nach einer Partie. **90/100** in der Werkbank. | Eigener Ergebnisadapter, zusätzlicher Dienst und PostgreSQL. Die Wertung gilt nur für die Übungsrangliste. |
| 2 | [SpacetimeDB](https://github.com/clockworklabs/SpacetimeDB) | Zwei Leser sahen die gleichen Saisonpunkte. Beide WebSocket-Abonnenten erhielten auch die nächste Änderung automatisch. | Attraktiv für Live-Anzeigen und Zuschauer. Saisonregeln, Berechtigungen und doppelte Meldungen mussten wir selbst behandeln. |
| 3 | [Supabase](https://github.com/supabase/supabase) | Zwei getrennte Spielerzugänge lasen über PostgREST dieselben Saisonpunkte. Nur die Serverrolle konnte schreiben. | Geeignet für dauerhafte Ligadaten und Abfragen. Die Simulation und die Spielräume blieben bei Colyseus. Supabase Realtime und Auth wurden nicht geprüft. |

Die Reihenfolge ist eine Empfehlung für Neon Coil. Entscheidend waren der Mehrwert gegenüber Colyseus und SQLite, die Übereinstimmung beider Clients und der zusätzliche Betriebsaufwand.

### [Vergleich in der Werkbank](http://127.0.0.1:4382/#repos/compare)

Am 7. Dezember 2026 wurden die gespeicherten Zusatzmessungen als eigene Berichte übernommen. Die ursprünglichen Versuche bleiben unverändert. Die Punkte gelten ausschließlich für die Übungsrangliste.

| Prüfbericht | Aufgabe / 50 | Zuverlässigkeit / 25 | Einrichtung / 25 | Gesamt / 100 |
| --- | ---: | ---: | ---: | ---: |
| [Nakama](http://127.0.0.1:4382/#probe/c1f6a203-35c0-4743-98ab-b6acd7a5d126) | 50 | 20 | 20 | **90** |
| [SpacetimeDB](http://127.0.0.1:4382/#probe/2a986ea0-fff9-426d-a691-5149ab828eb3) | 40 | 20 | 15 | **75** |
| [Supabase](http://127.0.0.1:4382/#probe/28046932-5a44-48f7-abe7-3be627efc044) | 40 | 20 | 10 | **70** |

Nur Nakama belegte auch Plätze und Spielerkonten. Bei allen drei fehlen Last- und Wiederverbindungstests. Für SpacetimeDB musste ein eigenes Modul kompiliert werden. Supabase erforderte zusätzlich die Abstimmung von zwei Diensten, Rollen und signierten Zugangsdaten. Die Einrichtung ist eine Einschätzung dieses konkreten Aufwands. Die beiden ursprünglichen Startprobleme geben keinen Punktabzug.

## Woher die Auswahl kommt

Der lokale GitHub-Import enthielt 1.868 Sterne. Davon waren 1.688 öffentlich, sichtbar und auf GitHub nicht archiviert. Codex hat über den eingerichteten MCP-Server `isitworth2use` den Suchablauf geladen, nach Multiplayer-Backends für Neon Coil gesucht, den gespeicherten Kontext geprüft und die erste Nakama-Probe gestartet. Die beiden weiteren Hauptproben liefen über denselben Server. Die zwei Folgeproben starteten über die Labor-API.

Die bestehende Projektzuordnung allein hätte SpacetimeDB und Supabase übersehen. Deshalb floss auch die Suche in den gespeicherten Beschreibungen, Themen und README-Auszügen ein. Nakama und SpacetimeDB passten direkt zum Spielbetrieb. Supabase kam als Alternative für den serverseitigen Ligastand hinzu. Eine weitere reine Nachrichtenverbindung wie Socket.IO hätte die vorhandenen Spielräume weitgehend gedoppelt. Nur die drei ausgewählten Kandidaten wurden gestartet.

## Was im Test passiert ist

Alle drei Übungsproben nutzten denselben Neon-Coil-Stand `fbedd18` und die Saison `2026-pilot`. Je zwei automatisierte Spielclients verbanden sich mit dem echten lokalen Dominion-Server, sendeten Eingaben und verglichen das Spielende mit dem Serverereignis. Die Simulation lief beschleunigt. Der Testadapter übermittelte die Punkte für die zwei Spieler an das jeweilige Backend. Jeder erhielt die eigenen Rundenpunkte plus einen Teilnahmepunkt. Die offizielle Ligawertung blieb davon getrennt.

| Probe | Partie | Ergebnis auf beiden Clients |
| --- | --- | --- |
| [Nakama 3.42.0](http://127.0.0.1:4382/#probe/c1f6a203-35c0-4743-98ab-b6acd7a5d126) | Ende bei Tick 7.278 | Alpha und Beta je 1 Punkt, identische Plätze 1 und 2 einschließlich Spielerkonten und Partie. |
| SpacetimeDB 2.17.0 | Ende bei Tick 8.585, zwei Bots | Alpha und Beta je 1 Punkt. Beide Abonnenten erhielten dieselben zwei Einträge. |
| Supabase PostgreSQL 17.11.0.018 und PostgREST 16.5 | Ende bei Tick 9.594, zwei Bots | Alpha und Beta je 1 Punkt. Beide unabhängigen REST-Abfragen stimmten überein. |

Bei SpacetimeDB und Supabase haben wir zusätzlich das Ergebnis der Nakama-Partie in jeweils einer leeren Testumgebung erneut eingespielt. Sowohl beim Nachspielen als auch bei der frischen Partie lieferte eine zweite Meldung derselben Partie keine weiteren Punkte. Eine gefälschte Spielermeldung scheiterte in SpacetimeDB mit „server required“ und bei PostgREST mit HTTP 403. Ein künstliches Folgeergebnis erhöhte nur Betas Stand auf 3. Beide Leser sahen die Änderung. Wir haben diese Regeln mit einem eigenen Modul nach der [TypeScript-Anleitung von SpacetimeDB](https://spacetimedb.com/docs/quickstarts/typescript/) und einer SQL-Funktion mit [Zugriffsregeln für die Supabase-API](https://supabase.com/docs/guides/api/securing-your-api) umgesetzt. Geprüft wurde je eine Saison mit zwei Testnamen. Gleichzeitige Wiederholungen und ein Saisonwechsel sind offen.

### Erste Auswertung vor der Übernahme der Zusatzmessungen

- [Nakama-Grundprobe](http://127.0.0.1:4382/#probe/1da31fb0-8a64-4001-89e4-6ff0f9e730e4) · Fünf Go-Pakete bestanden. Zwei angemeldete Spieler sahen 42 und 17 Punkte, tauschten Spielnachrichten aus. Die Startseite der Verwaltungsoberfläche lieferte HTTP 200. Erst die [Neon-Coil-Folgeprobe](http://127.0.0.1:4382/#probe/c1f6a203-35c0-4743-98ab-b6acd7a5d126) beantwortete die konkrete Frage. 50/50 für die Aufgabe, 20/25 für Zuverlässigkeit und 20/25 für Einrichtung ergeben 90/100. Ein einzelnes Spiel belegt weder Dauerbetrieb noch Wiederverbindungen. Der Adapter verursacht zusätzlichen Aufwand.
- [SpacetimeDB-Grundprobe](http://127.0.0.1:4382/#probe/5bcfaa36-5ee0-44ac-9b74-e33551415984) · Im Labor fehlte `pnpm` für den Test des Quellcodes. Der separate Versuch mit dem veröffentlichten Server und einem eigenen Modul gelang. Der Werkbank-Score bleibt offen.
- [Supabase-Grundprobe](http://127.0.0.1:4382/#probe/218956ab-80e9-40d3-8369-eb1c48620da0) · Der Quellbaum umfasste rund 803 MiB bei einem Limit von 400 MiB. Die separate Probe verwendete zwei lokale Supabase-Komponenten. Der vollständige Stack und der Werkbank-Score bleiben offen.

### Kontrollprobe mit der bestehenden City League

Im [gewerteten Duell](http://127.0.0.1:4382/#probe/88fa15c1-fc5e-48eb-a058-cf7096060000) spielten zwei automatisierte Clients ohne Bots. Beta gewann 4 zu 2. Der Spielserver meldete das Ergebnis genau einmal und speicherte es. Beide unabhängigen Abfragen ergaben Beta auf Platz 1 mit 1.662,31 und Alpha auf Platz 2 mit 1.337,69 Wertungspunkten. Beide Konten hatten genau eine gewertete Partie. Das war die lokale City League von Neon Coil. Keines der drei fremden Backends hat diese Wertung übernommen.

## Belege und Grenzen

Die fünf ursprünglichen Berichte und zwei Zusatzberichte liegen im persönlichen [Labor](http://127.0.0.1:4382/#repos). Die Rohdaten liegen im Laborordner unter `vergleiche/neon-coil-2026-12-07/`. Dort enthalten `space-live.json` und `supabase-live.json` die frischen Partien, die beiden Dateien mit der Endung `-proof.json` die Wiederholung und `city.json` die gekürzte Kontrollprobe. Adapter und Testskripte liegen daneben. Die Zusatzberichte enthalten die geprüften Messwerte und Prüfsummen.

Die Testcontainer und ihre internen Netze wurden entfernt. Die Labor-Checkouts und Berichte blieben erhalten. Es gab keine Änderung am Spiel oder an einer produktiven Rangliste. Kein Lasttest, kein vollständiges Sicherheitsaudit und kein Nachweis, dass ein anderes Backend den Colyseus-Spielserver ersetzen könnte.
