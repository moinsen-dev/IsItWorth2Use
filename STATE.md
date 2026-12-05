# ItIsWorth2Use

## Übergabe

5. Dezember 2026 · Lokales Prüflabor mit deutscher Weboberfläche, Node-Backend, SQLite und stdio-MCP. Fachliches Ziel ist, einen GitHub-Fund an den eigenen Interessen und Projekten zu messen. Profil und Projektliste konfiguriert der Nutzer im Browser oder per MCP.

1. **Umgesetzt und geprüft** — Eingabe, CLI-Auswahl, getrennte Checkouts und gespeicherter Berichtsverlauf. Der Erststart auf Port 4382 hat ein leeres Profil. Die separate Browser-Abnahme nutzte ein fiktives Projekt.
2. **Umgesetzt und geprüft** — MimVox wurde auf dem Büro-M1 mit begrenzten Linux-Containern getestet. Der Commit und das überprüfbare Ergebnis stehen im [Beispielbericht](examples/mimvox.json). Die deutsche Textvorlage blieb vollständig erhalten. 567 Python-Tests bestanden, zwei Videoexporttests verfehlten die erwartete Dauer und drei Tests wurden übersprungen.
3. **Umgesetzt und geprüft** — Claude Code, Codex und Google Antigravity lieferten jeweils ein strukturiertes Urteil aus denselben Testbelegen. Bei Anbieterfehlern bleibt das Originalprotokoll erhalten. SDK-v2-Client mit erzwungener MCP-Revision 2026-07-28 geprüft. Profil, Beispieldetail und echter Berichtsverlauf im Browser bei 1280 und 390 Pixel Breite abgenommen. Eine Node-Probe mit öffentlicher Lockfile-Abhängigkeit lief offline im Container.
4. **Offen** — Udis persönliches Profil und die erste Bewertung für seine tatsächlichen Projekte. Modellbasierte Sprachsynthese, Stimmähnlichkeit und Desktopinstallation von MimVox wurden nicht geprüft. Die Sprachqualität bleibt offen. Go/Rust benötigen ihre jeweiligen Toolchain-Images und lokal verfügbare Abhängigkeiten, eine Abnahme dieser Sprachen steht aus.

## Betrieb

[Start und MCP-Konfiguration](README.md) · [Gestaltung](DESIGN.md). In diesem Checkout steht der Prüfbereich auf dem externen Laufwerk MacM4-1TB. Der Docker-Kontext zeigt auf den M1. Die lokale Konfiguration ist in der ignorierten Datei `.env` hinterlegt. Die primäre Instanz ist unter http://127.0.0.1:4382 erreichbar, solange der Prozess läuft.
