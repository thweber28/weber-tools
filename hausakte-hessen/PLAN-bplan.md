# Plan: Planungsrecht und Maß der baulichen Nutzung in der Hausakte Hessen

Stand 2026-12-07 · Entscheidungen des Auftraggebers: OCR im Skript, OCR-Werte als „ungeprüft“, LK Fulda + Geoportal-Katalog, Ist-GFZ nur aus ALKIS oder `--geschosse`.

## 1. Verbesserter Auftrag (Prompt-Ergänzung)

> Ergänze die Hausakte um einen Abschnitt „Planungsrecht und Maß der baulichen Nutzung“.
> 1. **Pläne finden:** Frag für die Flurstücke der Akte alle Bebauungspläne ab, deren Geltungsbereich ein Flurstück schneidet (echte Verschneidung, nicht nur Ausdehnungsrechteck). Quelle Stufe 1: B-Plan-WFS Landkreis Fulda (BPLKFD, cc-zero). Stufe 2: Suche im Katalog des Geoportals Hessen nach einem B-Plan-WFS der Gemeinde; nutze ihn nur bei belegter offener Lizenz, sonst „kein Eintrag (kein offener B-Plan-Dienst gefunden)“ mit Link zum Geoportal.
> 2. **Pläne listen:** Je Plan Name, Art (Ursprung/Änderung), Rechtsdatum, Art der Nutzung laut Dienst, Links zu Planzeichnung und Begründung, chronologisch. Gib zu jedem Plan die voraussichtlich maßgebliche BauNVO-Fassung an. Maßgeblich ist der Zeitpunkt der öffentlichen Auslegung des Planentwurfs (§§ 25, 25a, 25c BauNVO), nicht das Rechtsdatum. Kennt der Dienst nur das Rechtsdatum, kennzeichne die Fassung als „aus Rechtsdatum abgeleitet – Auslegungsdatum prüfen“. Übernimm keine Zahl ohne Hinweis auf spätere Änderungen und deren Geltungsbereich.
> 3. **Planwerte per OCR:** Lade die Plan-PDFs, rendere sie (pdftoppm, 200 dpi) und lies sie mit Tesseract (deu). Suche GRZ, GFZ, Zahl der Vollgeschosse und Bauweise. Jeder Treffer erscheint als „OCR-Lesung, ungeprüft“ mit Fundzeile, Plan, Datum und Lizenzangabe. Für die Plan-PDFs gilt die Lizenz des WFS nicht automatisch: ohne eigene Lizenzangabe steht „Lizenz der Plan-PDF nicht belegt“. Ohne Treffer: „kein Eintrag (OCR ohne Treffer – Planzeichnung prüfen)“. Fehlt Tesseract oder pdftoppm, läuft die Akte ohne OCR und vermerkt das. Carmen kann mit `--grz`, `--gfz` überschreiben; dann steht „vom Nutzer eingetragen“.
> 4. **Ist-Werte:** Weise zwei Ist-Werte aus: „Ist-GRZ Hauptanlagen“ (Hauptgebäude) und „Ist-GRZ mit Garagen/Nebengebäuden“, je Summe der ALKIS-Gebäudegrundflächen auf den Flurstücken ÷ Flurstücksfläche. Stell dem Plan-GRZ bei BauNVO ab 1990 den zweiten Wert gegenüber, mit Hinweis auf die zulässige Überschreitung nach § 19 Abs. 4 Satz 2 BauNVO (bis 50 %, höchstens GRZ 0,8, soweit der Plan nichts anderes festsetzt). Bei älteren Fassungen stell den ersten Wert gegenüber. Kennzeichnung: „aus ALKIS-Gebäudegrundflächen; Stellplätze, Zufahrten, Nebenanlagen ohne Gebäude und unterirdische Anlagen nicht enthalten; Flurstück, nicht Buchgrundstück“. Ist-GFZ nur, wenn ALKIS Geschosse enthält oder `--geschosse` gesetzt ist; sonst „kein Eintrag“. Kennzeichne sie als „aus Geschosszahl, nicht aus Vollgeschossen nach Landesrecht (§ 20 Abs. 1 BauNVO, HBO)“. Keine Schätzung aus Gebäudehöhen.
> 5. **Gegenüberstellung:** Planwert und Ist-Wert nebeneinander, dimensionslos, mit Quelle und Lizenz je Zeile; keine Bewertung („zulässig“, „Überschreitung“), nur Zahlen und Hinweise.
> 6. **Kein Plan gefunden:** „kein Eintrag – Zulässigkeit ggf. nach § 34/§ 35 BauGB prüfen“, nie „unbeplant“ als Tatsache. Ob ein Plan wirksam ist, belegt nur die Gemeinde. Der Eintrag im Dienst beweist das nicht; umgekehrt bleiben Verfahrensfehler nach §§ 214, 215 BauGB oft unbeachtlich.
> 7. **Flächennutzungsplan:** Nur die Darstellung (z. B. „W“), wenn ein offener Dienst existiert; der FNP setzt keine GRZ/GFZ fest.
> 8. Alle bisherigen Regeln gelten weiter (Wortverbote, keine Euro-Zahlen, „kein Eintrag“, Quelle/Lizenz je Zahl). Die Stichprobe (10 Adressen) erhält neue Zeilen: Plan gefunden, OCR-Treffer GRZ/GFZ, Ist-GRZ, Ist-GFZ.
>
> 9. **Zweck für die Wertermittlung:** Das Maß der baulichen Nutzung ist ein Zustandsmerkmal des Grundstücks (§ 5 Abs. 1 ImmoWertV 2021). Maßgeblich ist grundsätzlich das planungsrechtlich zulässige Maß. Wird in der Umgebung regelmäßig abgewichen, kann das tatsächlich realisierbare Maß maßgeblich sein (§ 5 Abs. 1 Satz 2 ImmoWertV). Die Akte liefert dafür Plan- und Ist-Werte, aber keine Würdigung.

## 2. Blindspots

| Was | Warum es Carmen erwischt | Satz für den Auftrag |
|---|---|---|
| Mehrere Planänderungen übereinander | Werte aus dem Plan von 1968 können durch die Änderungen von 1993 und 2017 ersetzt sein. Änderungen gelten oft nur für einen Teilbereich (OCR, Plan 2017: „Die Ergänzungen gelten nur für den neuen Geltungsbereich“). | „Liste alle Pläne und Änderungen chronologisch und weise bei jedem Wert auf spätere Änderungen und deren Geltungsbereich hin.“ |
| Maßgebliche BauNVO-Fassung | Es gilt die Fassung zum Zeitpunkt der öffentlichen Auslegung (§ 25c BauNVO für die Grenze 27.01.1990). Nebenanlagen zählen erst ab der Fassung 1990 zur GRZ. | „Gib je Plan die BauNVO-Fassung nach Auslegungsdatum an; ist nur das Rechtsdatum bekannt, kennzeichne die Ableitung.“ |
| Ist-GRZ ohne befestigte Flächen | ALKIS enthält keine Stellplätze und Zufahrten, also ist die Ist-GRZ zu niedrig (§ 19 Abs. 4 Satz 1 BauNVO). | „Kennzeichne die Ist-GRZ als ‚ohne Stellplätze, Zufahrten und unterirdische Anlagen‘.“ |
| Geschosse sind nicht Vollgeschosse | Die GFZ zählt Vollgeschosse nach Landesrecht (§ 20 BauNVO), ALKIS und Ortstermin zählen Geschosse. | „Kennzeichne die Ist-GFZ als ‚aus Geschosszahl, nicht aus Vollgeschossen‘.“ |
| Flurstück ist nicht Buchgrundstück | Die Bezugsfläche (§ 19 Abs. 3 BauNVO) kann laut Grundbuch größer sein. | „Rechne mit den Flurstücken der Akte und vermerke den Abgleich mit dem Grundbuch als offen.“ |
| OCR-Lesefehler | Werte wie 0,4 und 0,6 sowie GFZ und GRZ werden leicht verwechselt; alte Scans sind unlesbar (Plan 1968). | „Zeig jeden OCR-Wert als ‚OCR-Lesung, ungeprüft‘ mit Fundzeile; bestätigt wird nur über --grz/--gfz.“ |
| Lizenz der Plan-PDFs | Die Lizenz des WFS (cc-zero) deckt die verlinkten PDFs nicht automatisch ab. | „Nenne je OCR-Wert die Lizenz der PDF oder ‚Lizenz der Plan-PDF nicht belegt‘.“ |
| Keine landesweite Quelle, Lizenzen je Kommune | Außerhalb des LK Fulda gibt es eventuell keinen offenen Dienst. | „Nutze andere B-Plan-Dienste nur mit belegter offener Lizenz, sonst ‚kein Eintrag‘ mit Geoportal-Link.“ |
| BBOX-Abfrage liefert Nachbarpläne | Die WFS-BBOX traf 6 Pläne; nicht alle schneiden das Flurstück. | „Werte nur Pläne aus, deren Geltungsbereich ein Flurstück der Akte tatsächlich schneidet.“ |
| Wirksamkeit | Ein Eintrag im Dienst belegt keine Wirksamkeit; Fehler können nach §§ 214, 215 BauGB unbeachtlich sein. | „Übernimm den Status aus dem Dienst und verweise für die Wirksamkeit auf die Gemeinde.“ |

## 3. Machbarkeitsbelege (Weyherser Weg 44, Künzell)

- WFS LK Fulda: Planumringe, `PLAN_NAME`, `NUTZFREI`, `DAT_RECHT`, `LINK_SONST`, `LINK_BEGRUENDUNG`; keine Felder für GRZ/GFZ.
- PDFs: reine Scans (pdftotext 1–6 Zeichen). OCR Tesseract 5.3.4 (deu, 200 dpi): Plan 2017 → „Grundflächenzahl GRZ: 0,4“, „GFZ für 1-geschossige Bauweise: 0,4“, „… 2-geschossige Bauweise: 0,7“; Plan 1968 → unbrauchbar.
- Ist-GRZ Hauptgebäude: 211,4 m² ÷ 1.208 m² = 0,175 (Nebengebäude noch nicht addiert).

## 4. Quellen

- BauNVO §§ 16, 17, 19, 20, 25, 25a, 25c (§§ 19 Abs. 4, 20, 25c am 2026-12-07 im Wortlaut geprüft); ImmoWertV 2021 § 5 Abs. 1 – https://www.gesetze-im-internet.de/immowertv_2022/ ; BauGB §§ 5, 30, 34, 35, 214, 215 – https://www.gesetze-im-internet.de/baunvo/ , https://www.gesetze-im-internet.de/bbaug/
- B-Plan-WFS LK Fulda: https://gmsck09.kc-systemhaus.de/geoserver/BPLKFD/wfs (Lizenz cc-zero laut Geoportal Hessen)
- ALKIS vereinfacht, HVBG, dl-de/zero-2-0
- Geoportal-Hessen-Katalog: https://www.geoportal.hessen.de/mapbender/php/mod_callMetadata.php
- Offen: Kommentarliteratur zur Anwendung älterer BauNVO-Fassungen (z. B. Ernst/Zinkahn/Bielenberg/Krautzberger, BauNVO) – bitte bereitstellen, falls verfügbar.

## 5. STOPP

Noch nichts umgesetzt. Bitte gib den Auftrag in Abschnitt 1 frei oder korrigiere ihn; erst danach baue ich den Abschnitt ins Skript ein und lasse die Stichprobe laufen.
