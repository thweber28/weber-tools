---
name: hausakte-hessen
description: Erstellt eine Hausakte (hausakte.html) für eine Adresse in Hessen ausschließlich aus offenen Geodaten – Adresspunkt, Gebäude und Flurstücke (ALKIS), Hochwasser HQ100/HQextrem (HLNUG), Starkregen (BKG), Umgebungslärm, Solar-Kataster, Bodenrichtwert (BORIS), Bebauungspläne mit GRZ/GFZ per OCR, Ist-GRZ/GFZ, Denkmal- und Schutzgebiete – je Zahl mit Einheit, Quelle und Lizenz. Verwenden, wenn jemand eine Hausakte, Grundstücksdaten, Lagedaten, Bodenrichtwert, B-Plan-Werte (GRZ/GFZ) oder Grundlagen für eine Wertermittlung nach ImmoWertV zu einer hessischen Adresse haben möchte, auch ohne das Wort „Hausakte“.
---

# Hausakte Hessen

Erzeugt eine einzige HTML-Seite zu einer hessischen Adresse aus offenen Daten des Landes, der Kreise und des Bundes. Grundlage für die Vorbereitung einer Verkehrswertermittlung (§ 194 BauGB, ImmoWertV 2021) – die Akte selbst bewertet nicht.

## Ablauf

1. Voraussetzungen prüfen: Node ≥ 20. Für die OCR der Bebauungspläne optional `pdftoppm` (poppler-utils) und `tesseract` mit Sprache `deu`; fehlen sie, läuft die Akte ohne OCR und vermerkt das.
2. Adresse im Format „Straße Nr, PLZ Ort“ übernehmen.
3. Skript ausführen (schreibt `hausakte.html` neben das Skript):
   ```
   node scripts/hausakte.mjs "Weyherser Weg 44, 36093 Künzell"
   ```
   Optionen:
   - `--grz 0,4` / `--gfz 0,7`: Planwerte aus der Planzeichnung (überschreiben die OCR-Lesung, Kennzeichnung „vom Nutzer eingetragen“)
   - `--geschosse 2`: Geschosszahl vom Ortstermin für die Ist-GFZ
   - `--ohne-ocr`, `--ohne-solar`
   - `--stichprobe 10 --seed 2026`: zehn Zufallsadressen, schreibt `stichprobe.md` mit Füllgrad je Zeile
4. Ergebnis zusammenfassen: wichtigste Werte je Abschnitt, OCR-Werte immer als „ungeprüft“, offene Punkte (jüngere Pläne, fehlende Geschosszahl, abgelehnte Dienste).
5. Vor der Lieferung prüft ein separater Agent ohne Vorwissen die Akte gegen `references/REGELN.md` und `references/PROMPT.md`.

## Regeln (Kurzfassung, vollständig in references/REGELN.md)

- Jede Zahl mit Einheit, Quelle und Lizenz. Hochwasser (HLNUG) und Starkregen (BKG) nie vermengen.
- Keine Euro-Zahlen – einzige Ausnahme der Bodenrichtwert in EUR/m². Keine Wörter Gutachten, Verkehrswert, hochwasserfrei, sicher; keine Wohnfläche.
- Fehlt ein Wert: „kein Eintrag“; ist ein Abruf fehlgeschlagen: „kein Eintrag (Abruf fehlgeschlagen)“.
- Nur offene Lizenzen; Ausnahme Solar-Kataster (gekennzeichnet „keine offene Lizenz“, nur zur eigenen Information – vor dem Weitergeben an Dritte mit `--ohne-solar` erzeugen).
- B-Plan-Werte per OCR gelten nie als feststehend: immer „OCR-Lesung, ungeprüft“ mit Fundzeile; maßgebliche BauNVO-Fassung nach dem Auslegungsdatum (§§ 25, 25a, 25c BauNVO); Rahmen nach § 19 Abs. 4 Satz 2 BauNVO nur ab BauNVO 1990.
- Dienste, die automatisierte Abrufe ablehnen (z. B. HTTP 403), nicht umgehen – Befund nennen.
- Das Skript bricht ab (Exit 2), wenn die Ausgabe verbotene Wörter oder Euro außerhalb des Bodenrichtwerts enthält.

## Abdeckung

- B-Plan-Dienste fest eingebunden: Landkreis Fulda (CC0), Vogelsbergkreis (CC0, Dienst je Gemeinde). Übrige Gemeinden: Katalog des Geoportals Hessen, nur mit offener Lizenz.
- Nicht in offenen Daten: Grundbuch, Baulasten, Bauakte, Altlasten, Erschließungsbeitragsauskunft, Kaufpreissammlung, Miet- und Pachtverträge.

## Dateien

- `scripts/hausakte.mjs` – das Skript (nur Node-Bordmittel)
- `references/PROMPT.md` – vollständiger Auftrag
- `references/REGELN.md` – dauerhafte Regeln und Entscheidungen
- `references/PLAN-bplan.md` – Plan und Blindspots zum B-Plan-Teil
- `references/PLAN-wertermittlung.md` – Nutzung für die Wertermittlung, weitere Quellen
