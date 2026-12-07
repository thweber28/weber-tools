# Plan: Hausakte Hessen als Grundlage für Carmens Wertermittlung

Stand: 07.12.2026 · Status: **Plan, noch nicht umgesetzt** (Stopp vor der Umsetzung, siehe Abschnitt 6)

## 1. Rolle der Akte

Carmen erstellt Verkehrswertermittlungen nach § 194 BauGB und der ImmoWertV 2021. Die Hausakte liefert dafür **Daten zum Grundstückszustand** im Sinne von § 2 Abs. 3 ImmoWertV, also Lage, tatsächliche Eigenschaften und rechtliche Gegebenheiten. Sie ersetzt weder die Ortsbesichtigung noch die Auskünfte aus Grundbuch, Bauakte und Baulastenverzeichnis. Eine Wertaussage enthält sie nicht.

Quelle: ImmoWertV vom 14.07.2021, BGBl. I S. 2805, §§ 2, 3, 5, 13, 40 (https://www.gesetze-im-internet.de/immowertv_2022/).

## 2. Was die Akte heute liefert und wofür

Grundstücksmerkmale nach § 2 Abs. 3 ImmoWertV und die passenden Zeilen der Akte:

| Merkmal (§ 2 Abs. 3 Nr.) | Zeile der Akte | Verwendung und Grenze |
|---|---|---|
| 3 tatsächliche Nutzung | Gebäudefunktion (ALKIS) | Vorinformation; beim Ortstermin prüfen |
| 5 Lagemerkmale, Umwelteinflüsse (§ 5 Abs. 4) | Lärm 2022, Hochwasser HQ100/HQextrem, Starkregen | Gefahren- und Lärmkarten sind **Hinweise, keine Rechtsfeststellung**; die Lärmkartierung ist lückenhaft |
| 7 Grundstücksgröße | amtliche Flurstücksflächen (ALKIS) | **Flurstück ≠ Grundstück im Rechtssinne**: Das Buchgrundstück kann mehrere Flurstücke umfassen → Abgleich mit dem Bestandsverzeichnis des Grundbuchs |
| 8 Grundstückszuschnitt | Flurstücke (Liste aller berührten Flurstücke) | Zuschnitt heute nur indirekt; Erweiterung möglich (Breite, Tiefe, Straßenfront aus der Geometrie) |
| 10 a, c Art und Größe der baulichen Anlagen | Gebäudefunktion, Umringfläche | Umringfläche ist **keine BGF und keine Nutzfläche**; Geschosszahl fehlt in Hessen meist |
| 10 d energetische Eigenschaften (nur Teilaspekt) | Solar-Kataster Hessen | Nur Potenzial der Dachfläche, **kein Energieausweis**; nicht offen lizenziert (siehe Abschnitt 5) |

## 3. Weitere frei zugängliche Quellen

Geprüft am 07.12.2026 im Geoportal Hessen, bei HVBG, LfDH, HLNUG und Destatis. „Live getestet“ heißt: Für eine Hessen-Adresse kam eine Antwort mit Daten.

| Prio | Quelle (Stelle) | Liefert für § 2 Abs. 3 ImmoWertV | Lizenz | Stand der Prüfung |
|---|---|---|---|---|
| 1 | **BORIS Hessen**, Bodenrichtwerte (HVBG), WMS `ogc-free-maps.ows`, Ebenen `hboris_feature` (Stichtag 01.01.2026) und `hboris2024_feature` | Bodenrichtwert (§ 13, § 40), Entwicklungszustand (Nr. 1, § 3), beitragsrechtlicher Zustand der Zone (Nr. 4, § 5 Abs. 2), Nutzungsart, WGFZ, Fläche des Richtwertgrundstücks, zuständiger Gutachterausschuss mit Link zu den Erläuterungen | dl-de/zero-2-0 (Geoportal: „WMS HE Karten“, ID 2114). Nutzungsbedingungen des WMS: „Jede Nutzung der Geobasisdaten, der Bodenrichtwerte … ist ohne Einschränkung oder Bedingung erlaubt“ (§ 18 HVGG, § 17 Abs. 4 BauGB-AV), kostenfrei nach § 24 HVGG. Die Fußnote 3 der HVBG-Open-Data-Tabelle („nicht für den Stichtag 01.01.2026“) betrifft nur die Bereitstellung über Shop und WFS | Live getestet, Künzell: 250 EUR/m² (01.01.2026; Fläche des Richtwertgrundstücks 770 m²), 220 EUR/m² (01.01.2024; Fläche „-“), baureifes Land, erschließungsbeitragsfrei, Wohnbaufläche. Zusätzlich verfügbar: Feld `VERF_KLART` (Sanierungs- oder Entwicklungsgebiet, vgl. § 16 Abs. 2 ImmoWertV) |
| 1 | **Immobilienmarktberichte, Vergleichsfaktoren, generalisierte Bodenwerte, regionale Mietwertkalkulatoren** (HVBG, Download-Center) | Sonstige erforderliche Daten nach §§ 12, 18–21 (Indexreihen, Umrechnungskoeffizienten, Vergleichsfaktoren, Liegenschaftszinssätze, Sachwertfaktoren) | laut HVBG-Open-Data-Tabelle kostenfrei; Lizenztext je Dokument prüfen | Nur Dokumente je Gutachterausschuss, keine Abfrage je Adresse; Akte kann den passenden Link liefern |
| 1 | **Denkmalschutz Hessen** (LfDH, DenkXweb), WFS `geodienste.denkx.de`, Ebenen `baudenkmal`, `flaechendenkmal`, `archaeologischesDenkmal`, `welterbe`, `pufferzone` | Rechte und Belastungen (Nr. 12), Bauweise und Baugestaltung (Nr. 10 b) | dl-de/by-2-0 | Live getestet: am Römer liefert der WFS 3 Baudenkmal-Objekte. Vorbehalt laut Dienst: Bau- und Flächendenkmale decken nicht die gesamte Landesfläche ab → fehlender Treffer heißt nicht „kein Denkmal“ |
| 1 | **Überschwemmungsgebiete HQ100 nach HWG** (HLNUG, INSPIRE-Ebene 3 „Ueberschwemmungsgebiete_HQ100_nach_HWG“, im bereits genutzten Dienst) | Rechte und Belastungen (Nr. 12); in festgesetzten Gebieten gelten die baulichen Schutzvorschriften des § 78 WHG | CC BY 4.0 | Ebene vorhanden; Feld STATUS unterscheidet „festgesetzt“ (320 Objekte) und „Arbeitskarte“ (5 Objekte) → STATUS immer mit ausgeben |
| 1 | **Wasser- und Heilquellenschutzgebiete** (HLNUG, `hydgeo/wsg` bzw. INSPIRE Bewirtschaftungsgebiete) | Rechte und Belastungen (Nr. 12) | CC BY 4.0 (Geoportal) | Dienst vorhanden, Ebenen WSG, HQS, TWS |
| 2 | **3D-Gebäudemodell LoD2** (HVBG) | Größe und Bauweise (Nr. 10 b, c): Dachform, Gebäudehöhe, Grundlage für eine Kubatur-Schätzung | dl-de/by-2-0 (Geoportal-Datensatz 1902); WFS laut HVBG-Tabelle | Endpunkt noch nicht getestet |
| 2 | **DGM1 / DOM1, Luftbild DOP20** (HVBG) | Lage (Nr. 5): Hanglage, Geländehöhe; Luftbild zur Vorbereitung des Ortstermins | dl-de/zero-2-0 (DOP-WMS), DGM laut HVBG kostenfrei | WMS DOP vorhanden |
| 2 | **Zensus 2022, Gitterzellen 100 m** (Destatis) | Lage (Nr. 5) und allgemeine Wertverhältnisse (§ 2 Abs. 2): Baualtersklassen, Leerstand, Eigentümerquote, durchschnittliche Nettokaltmiete der Zelle | dl-de/by-2-0 (zensus2022.de) | Lizenz belegt; Abruf noch nicht gebaut (Download, kein Punktdienst) |
| 2 | **Mietspiegel der Städte** (z. B. qualifizierter Mietspiegel Frankfurt), **Immobilienpreis- und Mietpreis-Kalkulator** (HVBG, Shop kostenfrei), **Landesgrundstücksmarktbericht** (ZGGH) | Ertragsverhältnisse (Nr. 6, § 5 Abs. 3): marktüblich erzielbare Erträge | je Herausgeber verschieden; Kalkulatoren laut HVBG-Tabelle kostenfrei | Keine Abfrage je Adresse; Akte kann Links liefern |
| 2 | **Lärmschutzbereich und Siedlungsbeschränkungsbereich Flughafen Frankfurt**; **Lärmkartierung Schiene des Eisenbahn-Bundesamts** | Lagemerkmale, Umwelteinflüsse (Nr. 5) und Belastungen (Nr. 12) | noch nicht geprüft | Dienste und Lizenzen vor Einbau prüfen |
| 2 | **Gemeindestatistik** (Hessisches Statistisches Landesamt) | allgemeine Wertverhältnisse (§ 2 Abs. 2): Bevölkerung, Wanderung, Bautätigkeit | noch nicht geprüft | Ergänzung zum Zensus |
| 3 | **Geogefahren** (HLNUG, `geologie/geogefahren`): Erdbebenzonen nach DIN 4149, setzungsempfindliche Schichten, Rutschungen, Erdfälle und Karst, InSAR-Bodenbewegung | Bodenbeschaffenheit, Eignung als Baugrund (Nr. 9, § 5 Abs. 5) | **nicht belegt**: Dienst nennt nur „© HLNUG“, kein Geoportal-Eintrag gefunden | Wie beim Starkregen-Viewer erst nach Klärung beim HLNUG verwenden |
| 3 | **Radon** (HLNUG/BfS, `geologie/radon`): Radonpotenzial, Bodenluftprognose | Bodenbeschaffenheit (Nr. 9) | **nicht belegt** (gleicher Fall) | Klärung nötig |
| 3 | **Bebauungspläne / Flächennutzungspläne** (Kommunen, Regionalverband FrankfurtRheinMain) | Art und Maß der baulichen Nutzung (Nr. 2, § 5 Abs. 1) | **uneinheitlich** je Kommune: cc-zero, dl-de/by, ohne Angabe, teils cc-by-nc | Nur dort nutzbar, wo offen; sonst Link auf die Kommune |
| 3 | **Naturschutz-Schutzgebiete** (HLNUG) | Rechte und Belastungen (Nr. 12) | im Geoportal **ohne Lizenzangabe** | Klärung nötig |

**Nicht frei zugänglich, bleibt Carmens Recherche:**
- Grundbuch (Bestandsverzeichnis, Abt. II und III)
- Baulastenverzeichnis
- Bauakte mit Baujahr, Plänen und Genehmigungen
- Altlastenkataster (ALTIS, nur auf Antrag)
- Erschließungs- und Anliegerbeitragsauskunft der Gemeinde für das konkrete Grundstück
- Energieausweis
- Miet- und Pachtverträge
- Kaufpreissammlung (§ 195 BauGB): geführt vom Gutachterausschuss; Auskünfte nach § 195 Abs. 5 BauGB bei berechtigtem Interesse nach Maßgabe des Landesrechts
- Kampfmittelauskunft (Kampfmittelräumdienst beim RP Darmstadt, auf Antrag)
- Altbergbau (Bergbehörde, auf Anfrage)

## 4. Arbeitsablauf für Carmen

1. **Stichtage festlegen.** Wertermittlungsstichtag und Qualitätsstichtag (§ 2 Abs. 4 und 5 ImmoWertV) gehören in den Auftrag.
2. **Akte erzeugen und ablegen.** Aufruf: `node hausakte.mjs "Straße Nr, PLZ Ort"`. HTML mit Abrufdatum zur Handakte nehmen. Das Abrufdatum ist der Datenstand. Er kann vom Qualitätsstichtag abweichen, und die Aktualität der ALKIS-Objekte steht je Zeile dabei.
3. **Bodenrichtwert ziehen** (nach Umsetzung von Prio 1). Zone, Stichtag und Merkmale des Richtwertgrundstücks übernehmen. Die Abweichungen des Bewertungsobjekts behandelt Carmen selbst über § 26 Abs. 2 in Verbindung mit § 9 Abs. 1 ImmoWertV und die Umrechnungskoeffizienten des Gutachterausschusses. „Erschließungsbeitragsfrei“ in der Zone betrifft nur den Erschließungsbeitrag nach BauGB; Beiträge nach dem Kommunalabgabengesetz und der Stand für das konkrete Grundstück kommen aus der Gemeindeauskunft.
4. **Ortstermin vorbereiten.** Gebäudeumring, Luftbild und LoD2 mit der tatsächlichen Bebauung vergleichen (Anbauten, Garagen, Abrisse). Gefahrenhinweise wie Starkregentiefe, Hochwasserkategorie und Denkmal gezielt vor Ort prüfen.
5. **Lücken schließen.** Die nicht offenen Quellen aus Abschnitt 3 anfordern. Die Flurstücke der Akte mit dem Bestandsverzeichnis des Grundbuchs abgleichen.
6. **In die Grundstücksbeschreibung übernehmen.** Je Merkmal Quelle, Lizenz und Abrufdatum zitieren. Für dl-de/by- und CC-BY-Daten ist die Namensnennung Pflicht. Die Daten aus dem Solar-Kataster nur als eigene Information nutzen und nicht ohne Erlaubnis der LEA abdrucken.

## 5. Blindspots

| Was | Warum es Carmen erwischt | Satz für den Auftrag |
|---|---|---|
| Flurstück ≠ Grundstück | Die Fläche der Akte kann vom Buchgrundstück abweichen | „Flurstücke der Akte immer mit dem Bestandsverzeichnis abgleichen.“ |
| Bodenrichtwert gilt für das Richtwertgrundstück | Die Merkmale der Zone (Fläche, beitragsfrei) beschreiben nicht das Bewertungsobjekt (§§ 13, 16) | „BRW-Merkmale als Zonenmerkmale kennzeichnen, nicht als Objektmerkmale.“ |
| Bereitstellungsweg der BRW 2026 | Die HVBG-Fußnote „nicht für den Stichtag 01.01.2026“ betrifft Shop und WFS; leicht als Lizenzsperre misszuverstehen | „BRW 2026 über den WMS mit Quellenvermerk übernehmen; die Kanalfrage Shop/WFS bei der HVBG nur klären, wenn der WFS gebraucht wird.“ |
| Euro-Regel der Akte | Die Akte schließt bisher jede Euro-Zahl aus, der BRW ist aber eine Euro-Zahl | „Euro-Zahlen nur im getrennten Anhang Marktdaten, die Hausakte bleibt euro-frei.“ (Vorschlag, Entscheidung in Abschnitt 6) |
| Gefahrenkarte ≠ Festsetzung | Hochwasser-Gefahrenkarte und festgesetztes Überschwemmungsgebiet haben verschiedene Rechtsfolgen; nicht jedes HWG-Gebiet im Dienst ist festgesetzt | „Überschwemmungsgebiete mit STATUS getrennt von Gefahrenkarten ausweisen; ‚festgesetzt‘ nur, wenn STATUS es sagt.“ |
| Denkmal-Lücke | DenkXweb ist nicht flächendeckend | „Kein Denkmaltreffer als ‚kein Eintrag in DenkXweb‘ ausgeben, nie als ‚kein Denkmal‘.“ |
| Umringfläche ≠ Flächenkennzahl | Verwechslung mit BGF oder Nutzfläche | Beschriftung beibehalten: „nicht amtlich, aus Umring berechnet“ |
| Datenstand | Die ALKIS-Aktualität kann Jahre zurückliegen (Künzell: Gebäudeobjekt 2010) | „Datenstand je Zeile prüfen, bei Abweichung Ortstermin maßgeblich.“ |
| Haftungsausschluss der Fachdienste | HLNUG: „keine rechtsverbindliche Auskunft“ | „Gefahrenangaben als Hinweis zitieren, nicht als Feststellung.“ |
| Nicht offene Quelle (Solar) | Abdruck ist ohne Erlaubnis urheberrechtlich heikel | „Solar-Werte nur intern nutzen oder Erlaubnis der LEA einholen.“ |

## 6. Umsetzung: Reihenfolge und Stopp

**Stopp: Vor der Umsetzung brauche ich deine Entscheidung zu diesen Punkten.**

1. **Euro-Zahlen.**
   - Variante A (empfohlen): Die Hausakte bleibt euro-frei. Ein neuer, getrennt erzeugter Anhang `marktdaten.html` enthält BRW und Marktbericht-Links.
   - Variante B: Die Euro-Regel wird für den BRW aufgehoben.
2. **Welche Quellen.** Vorschlag: zuerst Prio 1, dann Prio 2. Prio 3 erst nach Lizenzklärung.
3. **Lizenzklärung.** Darf ich eine Anfrage an das HLNUG zu Geogefahren, Radon und Schutzgebieten formulieren? Für die BRW 2026 ist keine Klärung nötig, der WMS erlaubt die Nutzung.

Danach würde ich so umsetzen:

1. BORIS über den WMS (aktueller Stichtag 01.01.2026 und Vorstichtag, mit `VERF_KLART`)
2. Überschwemmungsgebiete nach HWG mit STATUS, Wasserschutzgebiete
3. Denkmalschutz
4. Links zu Marktbericht und Erläuterungen des Gutachterausschusses
5. LoD2, DGM und DOP
6. Zensus-Gitter
7. Zuschnitt aus der Flurstücksgeometrie

Nach jedem Schritt laufen die Stichprobe mit zehn Adressen und die Prüfung durch den Prüfer-Agenten.
