# Dauerhafte Regeln (Korrekturen des Auftraggebers)

1. 2026-12-07: Das Solar-Kataster Hessen (LEA/GPM, „alle Rechte vorbehalten“) wird trotz fehlender offener
   Lizenz abgefragt. In der Akte ist es immer als „keine offene Lizenz“ gekennzeichnet; abschaltbar mit `--ohne-solar`.
   Alle übrigen Quellen bleiben ausschließlich offene Daten.

## B-Plan-Werte per OCR (Entscheidung 2026-12-07)
- GRZ/GFZ aus Bebauungsplänen werden im Skript per OCR (Tesseract, Sprache deu) aus den Plan-PDFs gelesen. Das ist eine bewusste Ausnahme von „ohne zusätzliche Pakete“: Tesseract und pdftoppm (poppler-utils) sind externe Programme, keine npm-/pip-Pakete. Fehlen sie, läuft die Akte ohne OCR und vermerkt das.
- Machbarkeitstest Künzell (Weyherser Weg 44): Plan 2017 (2. Änderung „Beim Kreuz“) per OCR lesbar (GRZ 0,4; GFZ 0,4 bei 1-geschossiger, 0,7 bei 2-geschossiger Bauweise; Hinweis „Die Ergänzungen gelten nur für den neuen Geltungsbereich“). Plan 1968 (Scan): OCR unbrauchbar.

## Euro-Regel: Ausnahme Bodenrichtwert (Entscheidung 2026-12-07)
- Euro-Zahlen sind ausschließlich für den Bodenrichtwert (BORIS Hessen, € je m², mit Stichtag, Zone und Lizenz dl-de/zero-2-0) erlaubt. Alle anderen Euro-Zahlen bleiben verboten; die Wortverbote (Gutachten, Verkehrswert, hochwasserfrei, sicher) gelten unverändert.

## B-Plan-Quellen und Umfang (Entscheidung 2026-12-07)
- Freigegeben: Auftrag aus PLAN-bplan.md Abschnitt 1; Bodenrichtwert direkt in der Akte (Stichtage 01.01.2026 und 01.01.2024); Abweichungen zum Richtwertgrundstück nur auflisten; Quellen Prio 1 vor Prio 2; Stichprobe um die neuen Zeilen erweitert.
- B-Plan-Dienste: Landkreis Fulda und Vogelsbergkreis fest eingebunden (CC0); übrige Gemeinden über den Katalog des Geoportals Hessen nur mit offener Lizenz.
- Dienste, die automatisierte Abrufe ablehnen (z. B. HTTP 403), werden nicht umgangen; die Akte nennt den Befund.

## Solar-Kataster für Carmen (Korrektur 2026-12-07)
- Carmen gehört zum Büro und ist keine Dritte. Akten und Mails für sie immer **mit** Solar-Kataster, auch die Ablagekopie unter S:\Projekte\<Nr>\Wertermittlung.
- `--ohne-solar` nur für Fassungen, die an Auftraggeber oder andere Dritte gehen (keine offene Lizenz).

## Desktop-App „Hausakte Hessen“ (2026-12-08)
- Carmen bedient die App am Rechner des Inhabers (dessen Claude-Konto); kein Teilen nötig. Artefakt: https://claude.ai/artifact/RzCq6JkmohsXLLxkPYQrN6 (privat, `full-access`).
- Die App bettet hausakte.mjs ein. Nach jeder Änderung am Skript: `app/bauen.sh` ausführen und app/hausakte-app.html neu veröffentlichen, sonst läuft in der App der alte Programmstand (Anzeige im Kopf: Datum · sha256-Präfix).
- Akten landen unter ~/Hausakte/Akten/<Datum>_<Uhrzeit>_<Adresse>.html; Projektablage nach S:\Projekte\<Nr>\Wertermittlung nur per Klick und nur, wenn der Ordner existiert.
