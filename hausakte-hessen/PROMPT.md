# Prompt: Hausakte Hessen

Bau mir in diesem Ordner eine Hausakte für eine Adresse in Hessen, aus offenen Daten des Landes Hessen und des Bundes. Einzige Ausnahme ist das Solar-Kataster Hessen (siehe unten). Eine einzige Seite hausakte.html und ein Skript, das die Daten holt (Node ab Version 20 oder Python, ohne zusätzliche Pakete).
Die Adresse: Römerberg 23, 60311 Frankfurt am Main (per Aufruf änderbar: `node hausakte.mjs "Straße Nr, PLZ Ort"`).

Hol dir zuerst den Adresspunkt aus den Hauskoordinaten Hessen (HVBG), dann Gebäude und Flurstücke aus ALKIS Hessen (vereinfacht, HVBG). Dann am Gebäude:
- Hochwasser bei HQ100 und HQextrem: Überflutungsflächen und Hochwassergefahrenkarten (Überflutungshöhe) des HLNUG,
- Starkregen: Hinweiskarte Starkregengefahren des BKG (Hessen-Ebenen, außergewöhnliches und extremes Ereignis),
- Lärm: Umgebungslärmkartierung Hessen 2022 des HLNUG,
- Solar: Solar-Kataster Hessen (LandesEnergieAgentur Hessen / GPM), standardmäßig immer an (nur für Sonderfälle abschaltbar mit `--ohne-solar`). Das Kataster kennt keine Gebäude-ID und wertet ein einzelnes Polygon aus; übergib den Außenring des größten Teilpolygons aus dem ALKIS-Umring des Gebäudes (Gebäude-ID aus ALKIS) und gib Eignung, mittlere Globalstrahlung, Neigung, Ausrichtung, Modulfläche, möglichen Stromertrag und ausgewertete Grundfläche aus.

Zusätzlich für die Grundlagen der Wertermittlung (ImmoWertV 2021):
- Bodenrichtwert: BORIS Hessen (HVBG, WMS GetFeatureInfo) zu den Stichtagen 01.01.2026 und 01.01.2024 mit Zone, Entwicklungszustand, beitragsrechtlichem Zustand, Art der Nutzung, WGFZ, Fläche des Richtwertgrundstücks, Sanierungs-/Entwicklungsgebiet, zuständigem Ausschuss und Link zu den Erläuterungen. Stell Grundstück und Richtwertgrundstück gegenüber, rechne aber keinen angepassten Bodenwert.
- Planungsrecht: alle Bebauungspläne und Satzungen, deren Geltungsbereich die Flurstücke unter dem Gebäude tatsächlich schneidet (Anteil an der Flurstücksfläche ausweisen), chronologisch mit Rechtskraft-, Satzungs- und Auslegungsdatum, Art der Nutzung, Links zu Planzeichnung und Begründung. Quellen: Landkreis Fulda (WFS BPLKFD, CC0), Vogelsbergkreis (WFS je Gemeinde ds_plu_bplan_<Kürzel>, CC0); sonst Suche im Katalog des Geoportals Hessen nach dem Gemeindenamen und Nutzung nur bei offener Lizenz, sonst „kein Eintrag“ mit Katalogbefund. Gib die voraussichtlich maßgebliche BauNVO-Fassung nach dem Auslegungsdatum an (§§ 25, 25a, 25c BauNVO); ist nur Satzungs- oder Rechtskraftdatum bekannt, kennzeichne die Ableitung und Grenzfälle.
- GRZ/GFZ laut Plan: OCR der Plan-PDF (pdftoppm 200 dpi, Tesseract deu; externe Programme, optional). Jeder Wert erscheint als „OCR-Lesung, ungeprüft“ mit Fundzeile; ohne Treffer „kein Eintrag (OCR ohne Treffer – Planzeichnung prüfen)“. Überschreiben mit --grz/--gfz („vom Nutzer eingetragen“). Weise auf jüngere Pläne über dem Flurstück hin.
- Ist-Werte: Ist-GRZ aus ALKIS-Gebäudegrundflächen auf den Flurstücken unter dem Gebäude, getrennt „Hauptgebäude“ und „mit Garagen/Nebengebäuden“; Ist-GFZ nur mit Geschosszahl aus ALKIS oder --geschosse, gekennzeichnet als Geschosse, nicht Vollgeschosse; keine Schätzung aus Gebäudehöhen. Rahmen nach § 19 Abs. 4 Satz 2 BauNVO nur bei BauNVO ab 1990.
- Schutz und Denkmal: DenkXweb (LfDH, dl-de/by-2-0; Kartierung nicht flächendeckend), Überschwemmungsgebiete nach HWG mit STATUS, Wasser- und Heilquellenschutzgebiete (HLNUG, CC BY 4.0), abgefragt mit Innenpunkten der Flurstücke.

Regeln:
- Ein Haus kann auf mehreren Flurstücken stehen. Nimm alle Flurstücke, die das Gebäude berühren, und unterscheide „Gebäude steht darauf“ von „berührt nur die Grenze“.
- Schreib zu jeder Zahl die Einheit, die Quelle und die Lizenz dazu. Achte auf die Einheiten: Hochwasser (HLNUG) und Starkregen (BKG) kommen aus verschiedenen Modellen mit eigenen Klassen und dürfen nicht vermengt werden.
- Das Solar-Kataster Hessen ist nicht offen lizenziert („alle Rechte vorbehalten“). Frag es trotzdem immer ab, kennzeichne den Abschnitt aber in der Akte (Überschrift und Lizenzspalte) und im Seitenkopf als „keine offene Lizenz“. Alle übrigen Quellen nur mit offener Lizenz (dl-de/zero, dl-de/by, CC BY); eine nicht belegte Lizenz gilt als nicht offen.
- Keine Euro-Zahl – einzige Ausnahme: der Bodenrichtwert in EUR/m² – und keine Wörter wie Gutachten, Verkehrswert oder hochwasserfrei. Fehlt ein Wert, schreib „kein Eintrag“ und nie „sicher“. Ist ein Abruf fehlgeschlagen, kennzeichne das („kein Eintrag (Abruf fehlgeschlagen)“), statt es als fehlenden Wert zu tarnen.
- Keine Wohnfläche, die steht nicht in den offenen Daten.

Wörter aus Quelltexten (Plan-OCR, Denkmalnamen), die gegen die Wortregel verstoßen würden, werden als „[…]“ ausgeblendet.

Am Ende schick zehn zufällige Adressen aus Hessen durch dasselbe Skript und sag mir je Zeile der Akte, bei wie vielen von zehn sie gefüllt ist.
