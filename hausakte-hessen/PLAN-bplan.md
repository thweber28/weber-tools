# Plan: Planungsrecht und Maß der baulichen Nutzung in der Hausakte Hessen

Stand 2026-12-07 · Entscheidungen des Auftraggebers: OCR im Skript, OCR-Werte als „ungeprüft“, LK Fulda + Geoportal-Katalog, Ist-GFZ nur aus ALKIS oder `--geschosse`.

## 1. Verbesserter Auftrag (Prompt-Ergänzung)

> Ergänze die Hausakte um einen Abschnitt „Planungsrecht und Maß der baulichen Nutzung“.
> 1. **Pläne finden:** Frag für die Flurstücke der Akte alle Bebauungspläne ab, deren Geltungsbereich ein Flurstück schneidet (echte Verschneidung, nicht nur Ausdehnungsrechteck). Quelle Stufe 1: B-Plan-WFS Landkreis Fulda (BPLKFD, cc-zero). Stufe 2: Suche im Katalog des Geoportals Hessen nach einem B-Plan-WFS der Gemeinde; nutze ihn nur bei belegter offener Lizenz, sonst „kein Eintrag (kein offener B-Plan-Dienst gefunden)“ mit Link zum Geoportal.
> 2. **Pläne listen:** Je Plan Name, Art (Ursprung/Änderung), Rechtsdatum, Art der Nutzung laut Dienst, Links zu Planzeichnung und Begründung, chronologisch. Gib zu jedem Plan die nach Datum maßgebliche BauNVO-Fassung an. Übernimm keine Zahl ohne Hinweis auf spätere Änderungen und deren Geltungsbereich.
> 3. **Planwerte per OCR:** Lade die Plan-PDFs, rendere sie (pdftoppm, 200 dpi) und lies sie mit Tesseract (deu). Suche GRZ, GFZ, Zahl der Vollgeschosse und Bauweise. Jeder Treffer erscheint als „OCR-Lesung, ungeprüft“ mit Fundzeile, Plan und Datum. Ohne Treffer: „kein Eintrag (OCR ohne Treffer – Planzeichnung prüfen)“. Fehlt Tesseract oder pdftoppm, läuft die Akte ohne OCR und vermerkt das. Carmen kann mit `--grz`, `--gfz` überschreiben; dann steht „vom Nutzer eingetragen“.
> 4. **Ist-Werte:** Ist-GRZ = Summe der ALKIS-Gebäudegrundflächen auf den Flurstücken ÷ Flurstücksfläche, getrennt nach Hauptgebäuden und Garagen/Nebengebäuden (§ 19 Abs. 4 BauNVO). Kennzeichnung: „aus ALKIS-Gebäudegrundflächen; Zufahrten, Stellplätze und befestigte Flächen nicht enthalten; Flurstück, nicht Buchgrundstück“. Ist-GFZ nur, wenn ALKIS Geschosse enthält oder `--geschosse` gesetzt ist; sonst „kein Eintrag“. Keine Schätzung aus Gebäudehöhen.
> 5. **Gegenüberstellung:** Planwert und Ist-Wert nebeneinander, dimensionslos, mit Quelle und Lizenz je Zeile; keine Bewertung („zulässig“, „Überschreitung“), nur Zahlen und Hinweise.
> 6. **Kein Plan gefunden:** „kein Eintrag – Zulässigkeit ggf. nach § 34/§ 35 BauGB prüfen“, nie „unbeplant“ als Tatsache. Ob der Plan wirksam ist, belegt nur die Gemeinde.
> 7. **Flächennutzungsplan:** Nur die Darstellung (z. B. „W“), wenn ein offener Dienst existiert; der FNP setzt keine GRZ/GFZ fest.
> 8. Alle bisherigen Regeln gelten weiter (Wortverbote, keine Euro-Zahlen, „kein Eintrag“, Quelle/Lizenz je Zahl). Die Stichprobe (10 Adressen) erhält neue Zeilen: Plan gefunden, OCR-Treffer GRZ/GFZ, Ist-GRZ, Ist-GFZ.
>
> **STOPP:** Erst nach Freigabe dieses Plans umsetzen.

## 2. Blindspots

| Was | Warum es Carmen erwischt | Satz für den Auftrag |
|---|---|---|
| Mehrere Planänderungen übereinander | Werte aus dem Ursprungsplan von 1968 können durch Änderungen 1993/2017 ersetzt sein, Änderungen gelten oft nur für einen Teilbereich („Die Ergänzungen gelten nur für den neuen Geltungsbereich“, OCR Plan 2017) | Schritt 2 |
| BauNVO-Fassung nach Planbeschluss | Nebenanlagen zählen erst ab BauNVO 1990 zur GRZ (§ 19 Abs. 4); Pläne vor 1990 anders zu lesen | Schritt 2 |
| Ist-GRZ ohne Pflasterflächen | ALKIS enthält keine befestigten Flächen → Ist-GRZ zu niedrig | Schritt 4 |
| Flurstück ≠ Buchgrundstück | Bezugsfläche kann im Grundbuch größer sein | Schritt 4 |
| OCR-Lesefehler | 0,4/0,6, „GFZ“/„GRZ“ verwechselbar; alte Scans unlesbar (Plan 1968) | Schritt 3 |
| Keine landesweite Quelle, Lizenzen je Kommune | außerhalb LK Fulda evtl. kein offener Dienst | Schritt 1 |
| BBOX-Abfrage liefert Nachbarpläne | WFS-BBOX traf 6 Pläne, nicht alle schneiden das Flurstück | Schritt 1 (echte Verschneidung) |
| Rechtswirksamkeit | Dienst-Status ≠ Wirksamkeit (§§ 214, 215 BauGB) | Schritt 6 |

## 3. Machbarkeitsbelege (Weyherser Weg 44, Künzell)

- WFS LK Fulda: Planumringe, `PLAN_NAME`, `NUTZFREI`, `DAT_RECHT`, `LINK_SONST`, `LINK_BEGRUENDUNG`; keine Felder für GRZ/GFZ.
- PDFs: reine Scans (pdftotext 1–6 Zeichen). OCR Tesseract 5.3.4 (deu, 200 dpi): Plan 2017 → „Grundflächenzahl GRZ: 0,4“, „GFZ für 1-geschossige Bauweise: 0,4“, „… 2-geschossige Bauweise: 0,7“; Plan 1968 → unbrauchbar.
- Ist-GRZ Hauptgebäude: 211,4 m² ÷ 1.208 m² ≈ 0,17 (Nebengebäude noch nicht addiert).

## 4. Quellen

- BauNVO §§ 16, 17, 19, 20; BauGB §§ 5, 30, 34, 35, 214, 215 – https://www.gesetze-im-internet.de/baunvo/ , https://www.gesetze-im-internet.de/bbaug/
- B-Plan-WFS LK Fulda: https://gmsck09.kc-systemhaus.de/geoserver/BPLKFD/wfs (Lizenz cc-zero laut Geoportal Hessen)
- ALKIS vereinfacht, HVBG, dl-de/zero-2-0
- Geoportal-Hessen-Katalog: https://www.geoportal.hessen.de/mapbender/php/mod_callMetadata.php
- Offen: Kommentarliteratur zur Anwendung älterer BauNVO-Fassungen (z. B. Ernst/Zinkahn/Bielenberg/Krautzberger, BauNVO) – bitte bereitstellen, falls verfügbar.
