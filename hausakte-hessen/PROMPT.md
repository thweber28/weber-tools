# Prompt: Hausakte Hessen

Bau mir in diesem Ordner eine Hausakte für eine Adresse in Hessen, aus offenen Daten des Landes Hessen und des Bundes. Einzige Ausnahme ist das Solar-Kataster Hessen (siehe unten). Eine einzige Seite hausakte.html und ein Skript, das die Daten holt (Node ab Version 20 oder Python, ohne zusätzliche Pakete).
Die Adresse: Römerberg 23, 60311 Frankfurt am Main (per Aufruf änderbar: `node hausakte.mjs "Straße Nr, PLZ Ort"`).

Hol dir zuerst den Adresspunkt aus den Hauskoordinaten Hessen (HVBG), dann Gebäude und Flurstücke aus ALKIS Hessen (vereinfacht, HVBG). Dann am Gebäude:
- Hochwasser bei HQ100 und HQextrem: Überflutungsflächen und Hochwassergefahrenkarten (Überflutungshöhe) des HLNUG,
- Starkregen: Hinweiskarte Starkregengefahren des BKG (Hessen-Ebenen, außergewöhnliches und extremes Ereignis),
- Lärm: Umgebungslärmkartierung Hessen 2022 des HLNUG,
- Solar: Solar-Kataster Hessen (LandesEnergieAgentur Hessen / GPM), standardmäßig immer an (nur für Sonderfälle abschaltbar mit `--ohne-solar`). Das Kataster kennt keine Gebäude-ID und wertet ein einzelnes Polygon aus; übergib den Außenring des größten Teilpolygons aus dem ALKIS-Umring des Gebäudes (Gebäude-ID aus ALKIS) und gib Eignung, mittlere Globalstrahlung, Neigung, Ausrichtung, Modulfläche, möglichen Stromertrag und ausgewertete Grundfläche aus.

Regeln:
- Ein Haus kann auf mehreren Flurstücken stehen. Nimm alle Flurstücke, die das Gebäude berühren, und unterscheide „Gebäude steht darauf“ von „berührt nur die Grenze“.
- Schreib zu jeder Zahl die Einheit, die Quelle und die Lizenz dazu. Achte auf die Einheiten: Hochwasser (HLNUG) und Starkregen (BKG) kommen aus verschiedenen Modellen mit eigenen Klassen und dürfen nicht vermengt werden.
- Das Solar-Kataster Hessen ist nicht offen lizenziert („alle Rechte vorbehalten“). Frag es trotzdem immer ab, kennzeichne den Abschnitt aber in der Akte (Überschrift und Lizenzspalte) und im Seitenkopf als „keine offene Lizenz“. Alle übrigen Quellen nur mit offener Lizenz (dl-de/zero, dl-de/by, CC BY); eine nicht belegte Lizenz gilt als nicht offen.
- Keine Euro-Zahl und keine Wörter wie Gutachten, Verkehrswert oder hochwasserfrei. Fehlt ein Wert, schreib „kein Eintrag“ und nie „sicher“. Ist ein Abruf fehlgeschlagen, kennzeichne das („kein Eintrag (Abruf fehlgeschlagen)“), statt es als fehlenden Wert zu tarnen.
- Keine Wohnfläche, die steht nicht in den offenen Daten.

Am Ende schick zehn zufällige Adressen aus Hessen durch dasselbe Skript und sag mir je Zeile der Akte, bei wie vielen von zehn sie gefüllt ist.
