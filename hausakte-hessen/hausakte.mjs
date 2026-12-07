#!/usr/bin/env node
// Hausakte Hessen – holt offene Daten zu einer Adresse und schreibt hausakte.html.
// Node >= 20, keine zusätzlichen npm-Pakete. Optional für die OCR der Bebauungspläne: pdftoppm (poppler-utils) und tesseract (deu).
//   Optionen: --grz 0,4  --gfz 0,8  --geschosse 2 (Werte der Nutzerin/des Nutzers)  --ohne-ocr  --ohne-solar
//
//   node hausakte.mjs "Römerberg 23, 60311 Frankfurt am Main"
//   node hausakte.mjs --stichprobe 10 [--seed 2026]
//
// Ablauf: Adresspunkt (Hauskoordinaten Hessen) -> Gebäude + Flurstücke (ALKIS vereinfacht)
// -> am Gebäude: Hochwasser HQ100/HQextrem (HLNUG), Starkregen (BKG),
//    Umgebungslärm 2022 (HLNUG), Solar-Kataster Hessen (LEA; NICHT offen lizenziert, auf ausdrücklichen
//    Wunsch abgefragt; abschalten mit --ohne-solar).

import { writeFile, readFile, mkdir, mkdtemp, readdir, rm } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const DEFAULT_ADRESSE = 'Römerberg 23, 60311 Frankfurt am Main';
const KE = 'kein Eintrag';

const MIT_SOLAR = !process.argv.includes('--ohne-solar');
// Optionen: --grz 0,4  --gfz 0,8  --geschosse 2  --ohne-ocr
const optWert = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; };
const zahl = (s) => (s == null ? undefined : Number(String(s).replace(',', '.')));
const OPT = { grz: zahl(optWert('--grz')), gfz: zahl(optWert('--gfz')), geschosse: zahl(optWert('--geschosse')), ohneOcr: process.argv.includes('--ohne-ocr') };

// ---------------------------------------------------------------- Quellen
const Q = {
  hako: {
    name: 'Hauskoordinaten Hessen (WFS HE Koordinate HK Flst Lage, Layer hako)',
    stelle: 'Hessische Verwaltung für Bodenmanagement und Geoinformation (HVBG)',
    url: 'https://www.gds-srv.hessen.de/cgi-bin/lika-services/ogc-free-data.ows',
    lizenz: 'Datenlizenz Deutschland – Zero – 2.0 (§ 18 HVGG: Nutzung ohne Einschränkung oder Bedingung; § 24 HVGG: kostenfrei)',
    lizenzUrl: 'https://www.govdata.de/dl-de/zero-2-0',
  },
  alkis: {
    name: 'ALKIS Hessen vereinfacht (WFS HE ALKIS Vereinfacht: GebaeudeBauwerk, Flurstueck)',
    stelle: 'Hessische Verwaltung für Bodenmanagement und Geoinformation (HVBG)',
    url: 'https://www.gds.hessen.de/wfs2/aaa-suite/cgi-bin/alkis/vereinf/wfs',
    lizenz: 'Datenlizenz Deutschland – Zero – 2.0 (§ 18 HVGG: Nutzung ohne Einschränkung oder Bedingung; § 24 HVGG: kostenfrei)',
    lizenzUrl: 'https://www.govdata.de/dl-de/zero-2-0',
  },
  hwFlaeche: {
    name: 'Gebiete naturbedingter Risiken Hessen (INSPIRE), Überflutungsflächen HQ100 / HQextrem, HWRM-Pläne',
    stelle: 'Hessisches Landesamt für Naturschutz, Umwelt und Geologie (HLNUG)',
    url: 'https://geodienste-umwelt.hessen.de/arcgis/rest/services/inspire/gebiete_naturbedingter_risiken/MapServer',
    lizenz: 'CC BY 4.0 – „Darstellung auf der Grundlage von Daten des HLNUG“',
    lizenzUrl: 'https://creativecommons.org/licenses/by/4.0/deed.de',
  },
  hwTiefe: {
    name: 'Hochwassergefahrenkarten Hessen – Überflutungshöhen HQ100 / HQextrem (Stand Dezember 2019)',
    stelle: 'Hessisches Landesamt für Naturschutz, Umwelt und Geologie (HLNUG)',
    url: 'https://geodienste-umwelt.hessen.de/arcgis/rest/services/hwrm/gefahrenkarten/MapServer',
    lizenz: 'CC BY 4.0 – „Darstellung auf der Grundlage von Daten des HLNUG“ (Lizenz des HWRM-Datenbestands laut Geoportal Hessen; der Dienst selbst nennt keine)',
    lizenzUrl: 'https://creativecommons.org/licenses/by/4.0/deed.de',
  },
  srBkg: {
    name: 'Hinweiskarte Starkregengefahren (wms_starkregen, Ebenen he_tiefe_agw / he_tiefe_extrem)',
    stelle: 'Bundesamt für Kartographie und Geodäsie (BKG)',
    url: 'https://sgx.geodatenzentrum.de/wms_starkregen',
    lizenz: '© BKG (2026) dl-de/by-2-0, Datenquellen: https://sgx.geodatenzentrum.de/web_public/gdz/datenquellen/datenquellen_hwk_srg.pdf – Daten verändert (Punktabfragen, Maximum gebildet)',
    lizenzUrl: 'https://www.govdata.de/dl-de/by-2-0',
  },
  laerm: {
    name: 'Umgebungslärmkartierung Hessen 2022 (laerm_oden)',
    stelle: 'Hessisches Landesamt für Naturschutz, Umwelt und Geologie (HLNUG)',
    url: 'https://geodienste-umwelt.hessen.de/arcgis/rest/services/laerm/laerm_oden/MapServer',
    lizenz: 'CC BY 4.0 – „Darstellung auf der Grundlage von Daten des HLNUG“',
    lizenzUrl: 'https://creativecommons.org/licenses/by/4.0/deed.de',
  },
  solar: {
    name: 'Solar-Kataster Hessen (Abfrage solareignung_abfrage.php mit dem ALKIS-Gebäudeumring)',
    stelle: 'LandesEnergieAgentur Hessen GmbH (LEA) mit GPM',
    url: 'https://solar-kataster-hessen.de/appsk2/pv/',
    abfrage: 'https://solar-kataster-hessen.de/appsk2/pv/solareignung_abfrage.php',
    lizenz: 'KEINE offene Lizenz – © LandesEnergieAgentur Hessen GmbH und GPM, „alle Rechte vorbehalten“; auf ausdrücklichen Wunsch abgefragt, nur zur eigenen Information',
    lizenzUrl: 'https://solar-kataster-hessen.de/appsk2/pv/form/impressum.html',
  },
  boris: {
    name: 'BORIS Hessen – Bodenrichtwerte (WMS HE Karten, Ebenen hboris_feature, Stichtag 01.01.2026, und hboris2024_feature, Stichtag 01.01.2024)',
    stelle: 'Hessische Verwaltung für Bodenmanagement und Geoinformation (HVBG); Bodenrichtwerte der zuständigen Gutachterausschüsse für Immobilienwerte',
    url: 'https://www.gds-srv.hessen.de/cgi-bin/lika-services/ogc-free-maps.ows',
    lizenz: 'Datenlizenz Deutschland – Zero – 2.0 (§ 18 HVGG: Nutzung ohne Einschränkung oder Bedingung; § 24 HVGG: kostenfrei)',
    lizenzUrl: 'https://www.govdata.de/dl-de/zero-2-0',
  },
  denkmal: {
    name: 'DenkXweb – Kulturdenkmäler in Hessen (WFS denkx: Baudenkmal, Flächendenkmal, archäologisches Denkmal, Welterbe)',
    stelle: 'Landesamt für Denkmalpflege Hessen (LfDH)',
    url: 'https://geodienste.denkx.de/geoserver/denkx/wfs',
    lizenz: 'Datenlizenz Deutschland – Namensnennung – 2.0, Quelle: Landesamt für Denkmalpflege Hessen',
    lizenzUrl: 'https://www.govdata.de/dl-de/by-2-0',
  },
  uesg: {
    name: 'Überschwemmungsgebiete HQ100 nach HWG (INSPIRE Gebiete naturbedingter Risiken, Ebene 3, Feld STATUS)',
    stelle: 'Hessisches Landesamt für Naturschutz, Umwelt und Geologie (HLNUG)',
    url: 'https://geodienste-umwelt.hessen.de/arcgis/rest/services/inspire/gebiete_naturbedingter_risiken/MapServer/3',
    lizenz: 'CC BY 4.0 – „Darstellung auf der Grundlage von Daten des HLNUG“',
    lizenzUrl: 'https://creativecommons.org/licenses/by/4.0/deed.de',
  },
  wsg: {
    name: 'Wasser- und Heilquellenschutzgebiete Hessen (hydgeo/wsg, Ebenen WSG und HQS)',
    stelle: 'Hessisches Landesamt für Naturschutz, Umwelt und Geologie (HLNUG)',
    url: 'https://geodienste-umwelt.hessen.de/arcgis/rest/services/hydgeo/wsg/MapServer',
    lizenz: 'CC BY 4.0 – „Darstellung auf der Grundlage von Daten des HLNUG“ (Lizenz laut Geoportal Hessen)',
    lizenzUrl: 'https://creativecommons.org/licenses/by/4.0/deed.de',
  },
  bplanFd: {
    name: 'Bebauungspläne Landkreis Fulda (WFS BPLKFD, Typ BP_LKFD)',
    stelle: 'Landkreis Fulda, Bauleitplanung der kreisangehörigen Gemeinden',
    url: 'https://gmsck09.kc-systemhaus.de/geoserver/BPLKFD/wfs',
    lizenz: 'CC0 1.0 (Geoportal Hessen: cc-zero; Dienst: Fees/AccessConstraints NONE)',
    lizenzUrl: 'https://creativecommons.org/publicdomain/zero/1.0/deed.de',
  },
  bplanVb: {
    name: 'Bebauungspläne und sonstige Satzungen der Gemeinden im Vogelsbergkreis (WFS ds_plu_bplan_<Gemeinde>)',
    stelle: 'Vogelsbergkreis, Geoportal Vogelsberg',
    url: 'https://www.geoportal-vogelsberg.de/ws/wfs/ds_plu_bplan_{k}/ows.wfs',
    lizenz: 'CC0 1.0 – laut Dienst: „Dieser Datensatz darf gemäß der Creative Commons CC0 1.0 Universal (Public Domain Dedication) genutzt werden“',
    lizenzUrl: 'https://creativecommons.org/publicdomain/zero/1.0/deed.de',
  },
  katalog: {
    name: 'Katalog des Geoportals Hessen (Suche nach B-Plan-WFS der Gemeinde)',
    stelle: 'Geoportal Hessen (HVBG); Daten der jeweiligen Gemeinde bzw. des Kreises',
    url: 'https://www.geoportal.hessen.de/mapbender/php/mod_callMetadata.php',
    lizenz: 'je Dienst laut Katalog; nur offene Lizenzen verwendet',
    lizenzUrl: 'https://www.geoportal.hessen.de',
  },
  ocr: {
    name: 'Texterkennung dieses Skripts (pdftoppm 200 dpi, Tesseract, Sprache deu) aus der Plan-PDF',
    stelle: 'dieses Skript; Planinhalt: die planaufstellende Gemeinde',
    url: '',
    lizenz: 'Lizenz der Plan-PDF nicht belegt – die Lizenz des Plan-Dienstes gilt nicht automatisch für verlinkte Dokumente',
    lizenzUrl: 'https://www.geoportal.hessen.de',
  },
  nutzer: {
    name: 'Eingabe beim Aufruf (--grz, --gfz, --geschosse)',
    stelle: 'Nutzer des Skripts',
    url: '',
    lizenz: '–',
    lizenzUrl: '',
  },
  rechnung: {
    name: 'Eigene Berechnung aus den ALKIS-Umringen (Gauß-Fläche bzw. Rasterauszählung 0,25–1 m)',
    stelle: 'dieses Skript',
    url: '',
    lizenz: 'abgeleitet aus ALKIS Hessen, dl-de/zero-2-0',
    lizenzUrl: 'https://www.govdata.de/dl-de/zero-2-0',
  },
};

// ---------------------------------------------------------------- HTTP
const UA = 'hausakte-hessen/1.0 (offene Daten, Node)';
async function get(url, { tries = 4, timeout = 60000 } = {}) {
  let last;
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(timeout) });
      if (!r.ok) { const e = new Error(`HTTP ${r.status}`); e.endgueltig = [401, 403, 404].includes(r.status); throw e; }
      return await r.text();
    } catch (e) {
      last = e;
      if (e.endgueltig) break; // Ablehnung nicht durch Wiederholen umgehen
      await new Promise((res) => setTimeout(res, 800 * (i + 1) ** 2));
    }
  }
  throw new Error(`${url.slice(0, 120)}… – ${last?.message}`);
}
const getJson = async (url, o) => JSON.parse(await get(url, o));
const qs = (base, p) => base + '?' + new URLSearchParams(p).toString();

async function pool(items, n, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); }
  }));
  return out;
}

// ---------------------------------------------------------------- XML/GML (ohne Parser-Paket)
const unesc = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const tag = (xml, name) => { const m = xml.match(new RegExp(`<(?:\\w+:)?${name}(?:\\s[^>]*)?>([^<]*)</(?:\\w+:)?${name}>`)); return m ? unesc(m[1].trim()) : ''; };
function members(xml, type) {
  const re = new RegExp(`<(?:\\w+:)?${type}[\\s>][\\s\\S]*?</(?:\\w+:)?${type}>`, 'g');
  return xml.match(re) || [];
}
// Polygone als [[ring außen],[loch]...]; Ringe als [[x,y],...]
function polygons(xml) {
  const polys = [];
  for (const p of xml.match(/<gml:Polygon[\s\S]*?<\/gml:Polygon>/g) || []) {
    const rings = [];
    for (const part of p.match(/<gml:(exterior|interior)>[\s\S]*?<\/gml:\1>/g) || []) {
      // Ein Ring kann aus mehreren Segmenten bestehen (curveMember / LineStringSegment / Arc): alle aneinanderhängen
      const ring = [];
      for (const pl of part.matchAll(/<gml:(?:posList|pos)[^>]*>([^<]+)</g)) {
        const n = pl[1].trim().split(/\s+/).map(Number);
        for (let i = 0; i + 1 < n.length; i += 2) {
          const l = ring[ring.length - 1];
          if (!l || l[0] !== n[i] || l[1] !== n[i + 1]) ring.push([n[i], n[i + 1]]);
        }
      }
      if (ring.length >= 3) rings.push(ring);
    }
    if (rings.length) polys.push(rings);
  }
  return polys;
}

// ---------------------------------------------------------------- Geometrie (EPSG:25832, Meter)
function ringArea(r) { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j][0] + r[i][0]) * (r[j][1] - r[i][1]); return a / 2; }
const polysArea = (ps) => ps.reduce((s, p) => s + Math.abs(ringArea(p[0])) - p.slice(1).reduce((t, h) => t + Math.abs(ringArea(h)), 0), 0);
function inRing(x, y, r) { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; }
const inPolys = (x, y, ps) => ps.some((p) => inRing(x, y, p[0]) && !p.slice(1).some((h) => inRing(x, y, h)));
function bbox(ps) { let a = [Infinity, Infinity, -Infinity, -Infinity]; for (const p of ps) for (const [x, y] of p[0]) a = [Math.min(a[0], x), Math.min(a[1], y), Math.max(a[2], x), Math.max(a[3], y)]; return a; }
function segDist(px, py, [ax, ay], [bx, by]) { const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy; let t = l ? ((px - ax) * dx + (py - ay) * dy) / l : 0; t = Math.max(0, Math.min(1, t)); return Math.hypot(px - ax - t * dx, py - ay - t * dy); }
function distToPolys(x, y, ps) { if (inPolys(x, y, ps)) return 0; let d = Infinity; for (const p of ps) for (const r of p) for (let i = 1; i < r.length; i++) d = Math.min(d, segDist(x, y, r[i - 1], r[i])); return d; }
function minEdgeDist(a, b) { let d = Infinity; for (const p of a) for (const [x, y] of p[0]) d = Math.min(d, distToPolys(x, y, b)); for (const p of b) for (const [x, y] of p[0]) d = Math.min(d, distToPolys(x, y, a)); return d; }

// Überdeckungsfläche Gebäude ∩ Flurstück per Rasterauszählung
function overlapAreas(geb, parcels) {
  const [x0, y0, x1, y1] = bbox(geb);
  const step = Math.max(0.25, Math.sqrt(((x1 - x0) * (y1 - y0)) / 60000));
  const areas = parcels.map(() => 0);
  const bbs = parcels.map((p) => bbox(p.geom));
  for (let x = x0 + step / 2; x < x1; x += step) for (let y = y0 + step / 2; y < y1; y += step) {
    if (!inPolys(x, y, geb)) continue;
    for (let k = 0; k < parcels.length; k++) { const b = bbs[k]; if (x < b[0] || x > b[2] || y < b[1] || y > b[3]) continue; if (inPolys(x, y, parcels[k].geom)) { areas[k] += step * step; break; } }
  }
  return { areas, step };
}

// Prüfpunkte am Gebäude: innen (Raster, max. 9) + Ring 2 m außerhalb (alle ~Umfang/28 m)
function samplePoints(geb, offset = 2, maxRing = 28) {
  const pts = [];
  const [x0, y0, x1, y1] = bbox(geb);
  for (let i = 1; i <= 3; i++) for (let j = 1; j <= 3; j++) { const x = x0 + ((x1 - x0) * i) / 4, y = y0 + ((y1 - y0) * j) / 4; if (inPolys(x, y, geb)) pts.push({ x, y, lage: 'innen' }); }
  let umfang = 0; for (const p of geb) { const r = p[0]; for (let i = 1; i < r.length; i++) umfang += Math.hypot(r[i][0] - r[i - 1][0], r[i][1] - r[i - 1][1]); }
  const sp = Math.max(3, umfang / maxRing);
  for (const p of geb) {
    const r = p[0]; let carry = 0;
    for (let i = 1; i < r.length; i++) {
      const [ax, ay] = r[i - 1], [bx, by] = r[i], L = Math.hypot(bx - ax, by - ay); if (!L) continue;
      const nx = -(by - ay) / L, ny = (bx - ax) / L;
      for (let s = carry; s < L; s += sp) {
        const x = ax + ((bx - ax) * s) / L, y = ay + ((by - ay) * s) / L;
        let q = [x + nx * offset, y + ny * offset]; if (inPolys(q[0], q[1], geb)) q = [x - nx * offset, y - ny * offset];
        if (!inPolys(q[0], q[1], geb)) pts.push({ x: q[0], y: q[1], lage: 'außen' });
      }
      carry = (carry - L) % sp; if (carry < 0) carry += sp;
    }
  }
  if (!pts.length) { const c = [(x0 + x1) / 2, (y0 + y1) / 2]; pts.push({ x: c[0], y: c[1], lage: 'Mitte' }); }
  return pts;
}
const esriPoly = (geb) => JSON.stringify({ rings: geb.flatMap((p) => p), spatialReference: { wkid: 25832 } });

// ---------------------------------------------------------------- 1. Adresse -> Adresspunkt
function parseAdresse(s) {
  const m = s.trim().match(/^(.+?)\s+(\d+)\s*([a-zA-Z]?)\s*(?:[-–\/]\s*\d+\s*[a-zA-Z]?)?\s*,\s*(\d{5})?\s*(.+)$/);
  if (!m) throw new Error(`Adresse nicht lesbar: "${s}" – erwartet "Straße Nr, PLZ Ort"`);
  return { strasse: m[1].trim(), nr: m[2], zusatz: m[3].toLowerCase(), plz: m[4] || '', ort: m[5].trim() };
}
const like = (s) => s.replace(/[!*?]/g, '!$&').replace(/[^\x20-\x7e]/g, '?');
// Suchmuster (PropertyIsLike) für die Straße: exakt, dann „Str.“/„Straße“/„Strasse“ beliebig
const strVarianten = (s) => [...new Set([like(s), like(s.replace(/([sS])tr(?:\.|aße|asse)$/, '$1tr')) + (/([sS])tr(?:\.|aße|asse)$/.test(s) ? '*' : '')])];
const fesEq = (p, v) => `<fes:PropertyIsEqualTo><fes:ValueReference>ms:${p}</fes:ValueReference><fes:Literal>${v}</fes:Literal></fes:PropertyIsEqualTo>`;
const fesLike = (p, v) => `<fes:PropertyIsLike wildCard="*" singleChar="?" escapeChar="!"><fes:ValueReference>ms:${p}</fes:ValueReference><fes:Literal>${v}</fes:Literal></fes:PropertyIsLike>`;

function hakoParse(xml) {
  return members(xml, 'hako').map((m) => {
    const pos = m.match(/<gml:pos[^>]*>([^<]+)</)[1].trim().split(/\s+/).map(Number);
    return { id: tag(m, 'HA_ID'), strasse: tag(m, 'HA_STR'), nr: tag(m, 'HA_HAUSNR'), zusatz: tag(m, 'HA_HAUSNRZU'), gemeinde: tag(m, 'GD_GDBEZ'),
      ags: '06' + tag(m, 'HA_BEZIRK') + tag(m, 'HA_KREIS') + tag(m, 'HA_GEMEINDE'), qual: tag(m, 'HA_QUAL'), plz: tag(m, 'HA_PLZ'), x: pos[0], y: pos[1] };
  });
}
async function adresspunkt(a) {
  for (const str of strVarianten(a.strasse)) {
    for (const ortF of [fesLike('GD_GDBEZ', like(a.ort)), fesLike('GD_GDBEZ', like(a.ort.split(/[\s(,]/)[0]) + '*'), '']) {
      const f = `<fes:Filter xmlns:fes="http://www.opengis.net/fes/2.0"><fes:And>${fesLike('HA_STR', str)}${fesEq('HA_HAUSNR', a.nr)}${ortF}</fes:And></fes:Filter>`;
      const xml = await get(qs(Q.hako.url, { SERVICE: 'WFS', VERSION: '2.0.0', REQUEST: 'GetFeature', TYPENAMES: 'ms:hako', FILTER: f, SRSNAME: 'urn:ogc:def:crs:EPSG::25832', COUNT: '50' }));
      let hits = hakoParse(xml).filter((h) => (h.zusatz || '').toLowerCase() === a.zusatz);
      if (hits.length > 1 && !ortF) hits = hits.filter((h) => h.gemeinde.toLowerCase().includes(a.ort.toLowerCase().split(' ')[0]));
      if (hits.length) return { treffer: hits[0], mehrdeutig: hits.length > 1 ? hits.map((h) => `${h.strasse} ${h.nr}${h.zusatz}, ${h.gemeinde}`) : [] };
    }
  }
  return null;
}

// ---------------------------------------------------------------- 2. Gebäude + Flurstücke
async function alkis(typ, bb) {
  const xml = await get(qs(Q.alkis.url, { SERVICE: 'WFS', VERSION: '2.0.0', REQUEST: 'GetFeature', TYPENAMES: `ave:${typ}`,
    BBOX: `${bb.join(',')},urn:ogc:def:crs:EPSG::25832`, SRSNAME: 'urn:ogc:def:crs:EPSG::25832' }));
  return members(xml, typ).map((m) => ({ xml: m, geom: polygons(m) }));
}
function lageEnthaelt(lagebez, str, nr, zusatz) {
  const norm = (s) => s.toLowerCase().replace(/straße$|str\.$|strasse$/, 'str').replace(/\s+/g, ' ').trim();
  for (const teil of (lagebez || '').split(';')) {
    const m = teil.trim().match(/^(.*?)\s+(\d.*)$/); if (!m) continue;
    if (norm(m[1]) !== norm(str)) continue;
    if (m[2].split(',').map((x) => x.trim().toLowerCase()).includes(`${nr}${zusatz}`.toLowerCase())) return true;
  }
  return false;
}
async function gebaeude(pkt) {
  const r = 40;
  const alle = (await alkis('GebaeudeBauwerk', [pkt.x - r, pkt.y - r, pkt.x + r, pkt.y + r]))
    .map((g) => ({ ...g, oid: tag(g.xml, 'oid'), art: tag(g.xml, 'gebnutzbez'), funktion: tag(g.xml, 'funktion'), name: tag(g.xml, 'name'),
      geschosse: tag(g.xml, 'anzahlgs'), lage: tag(g.xml, 'lagebeztxt'), rellage: tag(g.xml, 'rellage'), aktualit: tag(g.xml, 'aktualit').replace(/Z$/, ''),
      gfk: tag(g.xml, 'gfkzshh') }))
    .filter((g) => g.geom.length && !/unter der Erdoberfläche/i.test(g.rellage));
  const passt = (g) => lageEnthaelt(g.lage, pkt.strasse, pkt.nr, pkt.zusatz || '');
  const drin = alle.filter((g) => inPolys(pkt.x, pkt.y, g.geom));
  let g = drin.find(passt), weg = 'Adresspunkt liegt im Gebäude, Lagebezeichnung des Gebäudes nennt die Adresse';
  if (!g && drin.length) { g = drin.find((x) => x.art === 'Gebäude') || drin[0]; weg = 'Adresspunkt liegt im Gebäude'; }
  if (!g) { const c = alle.filter(passt).sort((a, b) => distToPolys(pkt.x, pkt.y, a.geom) - distToPolys(pkt.x, pkt.y, b.geom)); if (c.length) { g = c[0]; weg = `nächstes Gebäude mit dieser Adresse in der Lagebezeichnung (${distToPolys(pkt.x, pkt.y, g.geom).toFixed(1)} m vom Adresspunkt)`; } }
  if (!g) { const c = alle.filter((x) => x.art === 'Gebäude').sort((a, b) => distToPolys(pkt.x, pkt.y, a.geom) - distToPolys(pkt.x, pkt.y, b.geom)); if (c.length && distToPolys(pkt.x, pkt.y, c[0].geom) <= 10) { g = c[0]; weg = `nächstes Gebäude ≤ 10 m vom Adresspunkt (${distToPolys(pkt.x, pkt.y, g.geom).toFixed(1)} m), Lagebezeichnung nennt die Adresse nicht`; } }
  if (!g) return null;
  delete g.xml;
  return { ...g, auswahl: weg, flaecheUmring: polysArea(g.geom) };
}
async function flurstuecke(geb) {
  const [x0, y0, x1, y1] = bbox(geb.geom);
  const alle = (await alkis('Flurstueck', [x0 - 1, y0 - 1, x1 + 1, y1 + 1])).map((f) => ({
    geom: f.geom, kennz: tag(f.xml, 'flstkennz'), gemarkung: tag(f.xml, 'gemarkung'), gemaschl: tag(f.xml, 'gemaschl'), flur: tag(f.xml, 'flur'),
    zaehler: tag(f.xml, 'flstnrzae'), nenner: tag(f.xml, 'flstnrnen'), flaeche: tag(f.xml, 'flaeche'), lage: tag(f.xml, 'lagebeztxt'),
    nutzung: tag(f.xml, 'tntxt'), gemeinde: tag(f.xml, 'gemeinde'), kreis: tag(f.xml, 'kreis'), aktualit: tag(f.xml, 'aktualit').replace(/Z$/, '') }));
  const { areas, step } = overlapAreas(geb.geom, alle);
  const out = [];
  alle.forEach((f, k) => {
    const ueb = areas[k];
    if (ueb >= 0.5) out.push({ ...f, ueberdeckung: ueb, art: 'Gebäude steht darauf' });
    else if (ueb > 0) out.push({ ...f, ueberdeckung: ueb, art: 'Grenzlage: Überdeckung unter 0,5 m²' });
    else if (minEdgeDist(geb.geom, f.geom) <= 0.05) out.push({ ...f, ueberdeckung: ueb, art: 'Gebäude berührt die Grenze' });
  });
  out.sort((a, b) => b.ueberdeckung - a.ueberdeckung);
  return { liste: out, raster: step };
}

// ---------------------------------------------------------------- 3. Fachdaten am Gebäude
const KLASSE_HW = ['1–50 cm', '51–100 cm', '101–200 cm', '201–400 cm', 'über 400 cm'];
const KAT = { 0: 'Kategorie 0: ungeschützter Bereich', 1: 'Kategorie 1: geschützt hinter Verkehrsverwallungen (Straßen/Schienen)', 2: 'Kategorie 2: geschützt hinter Hochwasserschutzdeichen' };
async function identify(url, layers, x, y) {
  const d = await getJson(qs(url + '/identify', { geometry: JSON.stringify({ x, y }), geometryType: 'esriGeometryPoint', sr: '25832', layers: `all:${layers}`,
    tolerance: '0', mapExtent: `${x - 50},${y - 50},${x + 50},${y + 50}`, imageDisplay: '100,100,96', returnGeometry: 'false', f: 'json' }));
  if (d.error || !Array.isArray(d.results)) throw new Error(`Dienstfehler: ${d.error?.message || 'keine results'}`);
  return d.results;
}
async function polyCount(url, layer, geb) {
  const d = await getJson(qs(`${url}/${layer}/query`, { geometry: esriPoly(geb), geometryType: 'esriGeometryPolygon', inSR: '25832', spatialRel: 'esriSpatialRelIntersects', returnCountOnly: 'true', f: 'json' }));
  if (typeof d.count !== 'number') throw new Error('Abfrage ohne Zählwert');
  return d.count;
}
async function hochwasser(geb, pts) {
  const flaeche = { hq100: await polyCount(Q.hwFlaeche.url, 1, geb.geom), hqex: await polyCount(Q.hwFlaeche.url, 2, geb.geom) };
  const res = await pool(pts, 6, (p) => identify(Q.hwTiefe.url, '5,6,7,9,10,11', p.x, p.y));
  const tiefe = { hq100: null, hqex: null };
  let pruef = true;
  res.forEach((rs) => rs.forEach((r) => {
    const v = r.attributes?.['Classify.Pixelwert']; if (v == null || v === 'NoData') return;
    const cm = Number(v), kl = Number(r.attributes['Classify.Klassenwert']);
    const key = /^HQ100/.test(r.layerName) ? 'hq100' : 'hqex';
    const kat = Number(r.layerName.slice(-1));
    const erwartet = cm <= 50 ? 0 : cm <= 100 ? 1 : cm <= 200 ? 2 : cm <= 400 ? 3 : 4;
    if (Number.isFinite(kl) && kl !== erwartet) pruef = false;
    const t = tiefe[key] || (tiefe[key] = { max: -1, punkte: 0, kat: new Set() });
    t.punkte++; t.kat.add(kat); if (cm > t.max) { t.max = cm; t.klasse = KLASSE_HW[erwartet]; }
  }));
  for (const k of Object.keys(tiefe)) if (tiefe[k]) tiefe[k].kat = [...tiefe[k].kat].sort().map((c) => KAT[c]);
  return { flaeche, tiefe, punkte: pts.length, einheitGeprueft: pruef };
}
async function starkregen(geb, pts, pkt) {
  // je Ebene eine eigene Abfrage, damit die Zuordnung Wert <-> Szenario eindeutig ist
  const fi = async (layer, p) => {
    const u = qs(Q.srBkg.url, { SERVICE: 'WMS', VERSION: '1.3.0', REQUEST: 'GetFeatureInfo', LAYERS: layer, QUERY_LAYERS: layer,
      CRS: 'EPSG:25832', BBOX: `${p.x - 5},${p.y - 5},${p.x + 5},${p.y + 5}`, WIDTH: '11', HEIGHT: '11', I: '5', J: '5', INFO_FORMAT: 'application/json', FORMAT: 'image/png', STYLES: '' });
    const d = await getJson(u); return d.features?.[0]?.properties?.Tiefe;
  };
  const res = await pool(pts, 6, async (p) => [await fi('he_tiefe_agw', p), await fi('he_tiefe_extrem', p)]);
  const agg = (i) => { const v = res.map((r) => r[i]).filter((t) => typeof t === 'number' && t >= 0); return v.length ? { max: Math.max(...v), punkte: v.length } : null; };
  const bkg = { agw: agg(0), extrem: agg(1), punkte: pts.length };
  return { bkg };
}
const LAERM_LAYER = [
  [0, 'Straße (Auswahl PLUS)', 'LDEN'], [1, 'Straße (Auswahl PLUS)', 'LNight'], [2, 'Stadtbahn (PLUS)', 'LDEN'], [5, 'Stadtbahn (PLUS)', 'LNight'],
  [4, 'Industrie (IED-Anlagen, EU)', 'LDEN'], [3, 'Industrie (IED-Anlagen, EU)', 'LNight'], [6, 'Großflughafen Frankfurt (EU)', 'LDEN'], [7, 'Großflughafen Frankfurt (EU)', 'LNight']];
async function laerm(pts) {
  const ring = pts.filter((p) => p.lage !== 'innen');
  const res = await pool(ring.length ? ring : pts, 6, (p) => identify(Q.laerm.url, '0,1,2,3,4,5,6,7', p.x, p.y));
  const werte = {};
  res.forEach((rs) => rs.forEach((r) => { const v = r.attributes?.['Classify.Pixelwert']; if (v == null || v === 'NoData') return; const n = Number(v); const w = werte[r.layerId] || (werte[r.layerId] = { max: -Infinity, punkte: 0 }); w.punkte++; w.max = Math.max(w.max, n); }));
  return { quellen: LAERM_LAYER.map(([id, q, idx]) => ({ quelle: q, index: idx, wert: werte[id] ? { max: werte[id].max, punkte: werte[id].punkte } : null })), punkte: (ring.length ? ring : pts).length };
}

// Solar-Kataster Hessen: die App wertet ein Polygon aus (EPSG:25832, WKT-Koordinatenpaare).
// Übergeben wird der Außenring des größten Teilpolygons des ALKIS-Gebäudes.
async function solar(geb) {
  const teil = [...geb.geom].sort((a, b) => Math.abs(ringArea(b[0])) - Math.abs(ringArea(a[0])))[0][0];
  const body = new URLSearchParams({ coordlist_0: teil.map(([x, y]) => `${x} ${y}`).join(','), coordlist_1: '', layer: 'gesamt', flur: '5', modus: 'singleclickfinished' });
  let last;
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(Q.solar.abfrage, { method: 'POST', body, headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(60000) });
      if (!r.ok) { const e = new Error(`HTTP ${r.status}`); if ([401, 403, 404].includes(r.status)) throw Object.assign(e, { endgueltig: true }); throw e; }
      const row = JSON.parse(await r.text()).row?.[0];
      if (!row) throw new Error('Antwort ohne Daten');
      const num = (v) => (v == null || Number(v) <= -96 ? null : Number(v));
      if (num(row.flaeche2d_0) == null) return { status: `Dienst meldet Code ${row.flaeche2d_0}` };
      return { global: num(row.global), neigung: num(row.neigung), exposition: num(row.exposition), modulflaeche: num(row.modulf_0),
        strom: num(row.strom), eignung: row.eignung || null, flaechentyp: row.flaechentyp || null, flaeche2d: num(row.flaeche2d_0) };
    } catch (e) { last = e; if (e.endgueltig) break; await new Promise((res) => setTimeout(res, 1000 * (i + 1))); }
  }
  throw last;
}

// ---------------------------------------------------------------- 4. Bodenrichtwert, Planungsrecht, Maß der Nutzung, Schutz
// Flächen und Schnitt per Rasterauszählung
function overlapArea(A, B, maxPts = 40000) {
  const a = bbox(A), b = bbox(B);
  const x0 = Math.max(a[0], b[0]), y0 = Math.max(a[1], b[1]), x1 = Math.min(a[2], b[2]), y1 = Math.min(a[3], b[3]);
  if (x0 >= x1 || y0 >= y1) return 0;
  const step = Math.max(0.25, Math.sqrt(((x1 - x0) * (y1 - y0)) / maxPts));
  let n = 0;
  for (let x = x0 + step / 2; x < x1; x += step) for (let y = y0 + step / 2; y < y1; y += step) if (inPolys(x, y, A) && inPolys(x, y, B)) n++;
  return n * step * step;
}
// Punkte im Inneren der Flurstücke (für Punktabfragen ohne Grenzberührungs-Treffer)
function innenPunkte(polys, n = 40) {
  const [x0, y0, x1, y1] = bbox(polys), pts = [];
  const step = Math.max(0.5, Math.sqrt(((x1 - x0) * (y1 - y0)) / (n * 1.6)));
  for (let x = x0 + step / 2; x < x1; x += step) for (let y = y0 + step / 2; y < y1; y += step)
    if (inPolys(x, y, polys) && distRand(x, y, polys) > 0.3) pts.push([x, y]);
  return pts.slice(0, 200);
}
function distRand(x, y, ps) { let d = Infinity; for (const p of ps) for (const r of p) for (let i = 1; i < r.length; i++) d = Math.min(d, segDist(x, y, r[i - 1], r[i])); return d; }
function geojsonPolys(g) {
  if (!g) return [];
  if (g.type === 'Polygon') return [g.coordinates.map((r) => r.map(([x, y]) => [x, y]))];
  if (g.type === 'MultiPolygon') return g.coordinates.map((p) => p.map((r) => r.map(([x, y]) => [x, y])));
  return [];
}
const leer = (v) => v == null || v === '' || v === '-' ? null : v;
// Wörter aus Fremdtexten, die die Wortregel verletzen würden, werden ausgeblendet (transparent markiert)
const MASKE = [/gutachten\w*/gi, /verkehrswert\w*/gi, /hochwasserfrei\w*/gi, /\w*sicher\w*/gi, /€|\beuro\b|\bEUR\b/gi, /wohnfl\w*/gi];
const fremd = (s) => { let t = String(s ?? ''); for (const r of MASKE) t = t.replace(r, '[…]'); return t; };

// --- BORIS Hessen
async function boris(pkt) {
  const out = {};
  for (const [k, L] of [['s2026', 'hboris_feature'], ['s2024', 'hboris2024_feature']]) {
    const t = await get(qs(Q.boris.url, { SERVICE: 'WMS', VERSION: '1.3.0', REQUEST: 'GetFeatureInfo', LAYERS: L, QUERY_LAYERS: L, CRS: 'EPSG:25832',
      BBOX: `${pkt.x - 5},${pkt.y - 5},${pkt.x + 5},${pkt.y + 5}`, WIDTH: '11', HEIGHT: '11', I: '5', J: '5', INFO_FORMAT: 'text/plain', FORMAT: 'image/png', STYLES: '', FEATURE_COUNT: '5' }));
    out[k] = t.split(/\n\s*Feature \d+:/).slice(1).map((b) => Object.fromEntries([...b.matchAll(/^\s*(\w+) = '(.*)'\s*$/gm)].map((m) => [m[1], m[2]])))
      .filter((f) => leer(f.BRW));
  }
  return out;
}

// --- Denkmal (DenkXweb)
const DENKMAL_TYPEN = [['baudenkmal', 'Baudenkmal'], ['flaechendenkmal', 'Gesamtanlage (Flächendenkmal)'], ['archaeologischesDenkmal', 'Archäologisches Denkmal'], ['welterbe', 'Welterbe'], ['pufferzone', 'Pufferzone Welterbe']];
async function denkmal(geb, flPolys) {
  const ref = flPolys.length ? flPolys : geb.geom;
  const [x0, y0, x1, y1] = bbox(ref);
  const res = [];
  for (const [typ, label] of DENKMAL_TYPEN) {
    const d = await getJson(qs(Q.denkmal.url, { service: 'WFS', version: '2.0.0', request: 'GetFeature', typeNames: `denkx:${typ}`, outputFormat: 'application/json',
      srsName: 'EPSG:25832', bbox: `${x0 - 2},${y0 - 2},${x1 + 2},${y1 + 2},EPSG:25832`, count: '50' }));
    for (const f of d.features || []) {
      const P = geojsonPolys(f.geometry);
      const pts = f.geometry?.type === 'Point' ? [f.geometry.coordinates] : f.geometry?.type === 'MultiPoint' ? f.geometry.coordinates : [];
      const amGeb = P.length ? overlapArea(geb.geom, P) : pts.some((q) => inPolys(q[0], q[1], geb.geom)) ? 1 : 0;
      const amFl = P.length ? overlapArea(ref, P) : pts.some((q) => inPolys(q[0], q[1], ref)) ? 1 : 0;
      if (amGeb >= 1 || amFl >= 1) res.push({ typ, label, name: fremd((f.properties?.siteName || '').trim()), link: f.properties?.publicationSource || '', amGebaeude: amGeb >= 1, flaeche: amFl });
    }
  }
  return res;
}

// --- Überschwemmungsgebiet (HWG) und Wasser-/Heilquellenschutz: Abfrage mit Innenpunkten der Flurstücke
async function punktQuery(url, layer, pts, outFields) {
  const d = await getJson(qs(`${url}/${layer}/query`, { geometry: JSON.stringify({ points: pts, spatialReference: { wkid: 25832 } }), geometryType: 'esriGeometryMultipoint',
    inSR: '25832', spatialRel: 'esriSpatialRelIntersects', outFields, returnGeometry: 'false', f: 'json' }));
  if (d.error || !Array.isArray(d.features)) throw new Error(`Dienstfehler: ${d.error?.message || 'keine features'}`);
  return d.features.map((f) => f.attributes);
}
async function schutz(flPolys) {
  const pts = innenPunkte(flPolys);
  if (!pts.length) return null;
  const uesg = await punktQuery(Q.hwFlaeche.url, 3, pts, 'NAME,STATUS');
  const wsg = await punktQuery(Q.wsg.url, 1, pts, 'WSG_KURZNAME,ZONE,STATUS_RPU,STAATSANZEIGER,STAATSANZEIGER_LINK');
  const hqs = await punktQuery(Q.wsg.url, 2, pts, 'WSG_KURZNAME,ZONE,STATUS_RPU,STAATSANZEIGER,STAATSANZEIGER_LINK');
  return { uesg, wsg, hqs, punkte: pts.length };
}

// --- Bebauungspläne
const VB_KUERZEL = ['als', 'atl', 'fel', 'fst', 'gem', 'gre', 'grh', 'hbs', 'hom', 'kir', 'lau', 'ltt', 'mck', 'rom', 'slz', 'swt', 'ulr', 'war'];
const datum = (s) => { const m = String(s || '').match(/(\d{1,2})\.(\d{1,2})\.(\d{4})/); return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : null; };
async function bplanFulda(bb) {
  const d = await getJson(qs(Q.bplanFd.url, { service: 'WFS', version: '2.0.0', request: 'GetFeature', typeNames: 'BPLKFD:BP_LKFD', outputFormat: 'application/json',
    srsName: 'EPSG:25832', bbox: `${bb.join(',')},EPSG:25832`, count: '100' }));
  return (d.features || []).map((f) => { const p = f.properties || {}; return {
    name: p.PLAN_NAME || p.PLAN_ORIG, nr: p.PLAN_NR, art: p.PLAN_ART, aenderung: p.AENDERUNG, ursprung: p.URSP_PLAN_NR || p.PLAN_NR,
    datRecht: datum(p.DAT_RECHT), datSatz: datum(p.DAT_SATZ), datAusl: datum(p.DAT_AUSL), datAufst: datum(p.DAT_AUFST),
    nutzung: leer(p.NUTZFREI), status: 'Rechtszustand im Dienst ohne Angabe (nur Rechtskraftdatum)', pdf: leer(p.LINK_SONST), begruendung: leer(p.LINK_BEGRUENDUNG), quelle: Q.bplanFd, geom: geojsonPolys(f.geometry) }; });
}
const vbTypen = {};
async function bplanVogelsberg(bb) {
  const out = [];
  await pool(VB_KUERZEL, 6, async (k) => {
    const url = Q.bplanVb.url.replace('{k}', k);
    if (!vbTypen[k]) vbTypen[k] = [...(await get(qs(url, { SERVICE: 'WFS', REQUEST: 'GetCapabilities' }), { tries: 2 }).catch(() => '')).matchAll(/<(?:wfs:)?Name>(lyr:[^<]+)</g)].map((m) => m[1]);
    for (const typ of vbTypen[k]) {
      const xml = await get(qs(url, { SERVICE: 'WFS', VERSION: '1.1.0', REQUEST: 'GetFeature', TYPENAME: typ, BBOX: `${bb.join(',')},urn:ogc:def:crs:EPSG::25832`, SRSNAME: 'urn:ogc:def:crs:EPSG::25832', MAXFEATURES: '100' }));
      for (const m of members(xml, typ)) {
        const satzung = /Sonstige_Satzungen/i.test(typ);
        out.push({ name: tag(m, 'planname') || tag(m, 'name') || typ, nr: tag(m, 'plannr'), art: tag(m, 'planart') || (satzung ? 'Sonstige Satzung (z. B. nach § 34 Abs. 4 BauGB)' : 'Bebauungsplan'),
          aenderung: /_000$/.test(tag(m, 'plannr')) ? 'Ursprung' : /_\d{3}$/.test(tag(m, 'plannr')) ? `Änderung ${Number(tag(m, 'plannr').slice(-3))}` : '',
          ursprung: tag(m, 'plannr').replace(/_\d{3}$/, '_000'), datRecht: datum(tag(m, 'datumrechtskraft')), datSatz: null, datAusl: null, datAufst: null,
          nutzung: leer(tag(m, 'nutzungfrei') || tag(m, 'nutzung1')), status: leer(tag(m, 'rechtszustand')) || 'kein Eintrag', pdf: leer(tag(m, 'url')), begruendung: null,
          quelle: Q.bplanVb, geom: polygons(m), satzung });
      }
    }
  });
  return out;
}
const BAUNVO = [['1962-08-01', 'BauNVO 1962'], ['1969-01-01', 'BauNVO 1968'], ['1977-10-01', 'BauNVO 1977'], ['1990-01-27', 'BauNVO 1990 ff.']];
function baunvo(p) {
  const [d, basis] = p.datAusl ? [p.datAusl, 'Auslegungsdatum'] : p.datSatz ? [p.datSatz, 'aus Satzungsbeschluss abgeleitet – Auslegungsdatum prüfen'] : p.datRecht ? [p.datRecht, 'aus Rechtskraftdatum abgeleitet – Auslegungsdatum prüfen'] : [null, ''];
  if (!d) return { fassung: null, basis: 'kein Datum im Dienst', ab1990: null };
  let f = 'vor BauNVO (vor 01.08.1962)', grenz = '';
  for (const [ab, n] of BAUNVO) if (d >= ab) f = n;
  if (!p.datAusl) for (const [ab] of BAUNVO) { const t = (Date.parse(d) - Date.parse(ab)) / 864e5; if (t >= 0 && t < 730) grenz = '; Grenzfall: Datum liegt weniger als zwei Jahre nach einer Fassungsgrenze'; }
  return { fassung: f, basis: basis + grenz, ab1990: d >= '1990-01-27' };
}

// --- OCR der Plan-PDF (Tesseract, deu)
const execP = promisify(execFile);
let OCR_OK;
async function ocrBereit() {
  if (OCR_OK !== undefined) return OCR_OK;
  const da = async (p, a) => { try { await execP(p, a, { timeout: 20000 }); return true; } catch (e) { return e.code !== 'ENOENT'; } };
  OCR_OK = !OPT.ohneOcr && (await da('pdftoppm', ['-v'])) && (await da('tesseract', ['--version']));
  return OCR_OK;
}
async function ocrPdf(url) {
  const dir = join(tmpdir(), 'hausakte-ocr-cache'); await mkdir(dir, { recursive: true });
  const key = createHash('sha1').update(url).digest('hex'), cache = join(dir, key + '.txt');
  try { return await readFile(cache, 'utf8'); } catch {}
  const work = await mkdtemp(join(tmpdir(), 'hausakte-ocr-'));
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(180000) });
    if (!r.ok) throw new Error(`PDF HTTP ${r.status}`);
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.subarray(0, 4).toString() !== '%PDF') throw new Error('keine PDF-Datei');
    await writeFile(join(work, 'plan.pdf'), buf);
    await execP('pdftoppm', ['-r', '200', '-gray', '-png', '-l', '4', join(work, 'plan.pdf'), join(work, 's')], { timeout: 300000, maxBuffer: 1 << 24 });
    let text = '';
    for (const f of (await readdir(work)).filter((f) => f.endsWith('.png')).sort()) {
      const { stdout } = await execP('tesseract', [join(work, f), '-', '-l', 'deu', '--psm', '4'], { timeout: 600000, maxBuffer: 1 << 26 });
      text += stdout + '\n';
    }
    await writeFile(cache, text);
    return text;
  } finally { await rm(work, { recursive: true, force: true }); }
}
const OCR_MUSTER = [
  ['GRZ', /(?:\bGRZ\b|Grundfl[äa]chen(?:zahl|ziffer))[^\n\d]{0,40}(?<![\d.,])((?:0[,.]\d{1,2}|1[,.]0))(?![\d]|[.,]\d)/gi],
  ['GFZ', /(?:\bGFZ\b|Gescho(?:ss|ß|s)fl[äa]chen(?:zahl|ziffer))[^\n]{0,60}?(?<![\d.,])(\d[,.]\d{1,2})(?![\d]|[.,]\d)/gi],
  ['Vollgeschosse', /(?:Zahl der Vollgescho(?:ss|ß|s)e|Vollgescho(?:ss|ß|s)\w*)[^\n]{0,40}/gi],
  ['Bauweise', /\b(?:offene|geschlossene|abweichende)\s+Bauweise\b[^\n]{0,30}/gi],
];
function ocrWerte(text) {
  const hits = [];
  for (const [art, re] of OCR_MUSTER) for (const m of text.matchAll(re)) {
    const s = Math.max(0, m.index - 30), zeile = fremd(text.slice(s, m.index + m[0].length + 10).replace(/\s+/g, ' ').trim());
    let wert = m[1] ? m[1].replace('.', ',') : null;
    if (wert && art === 'GFZ' && zahl(wert) > 3.5) wert = null; // unplausibel (z. B. Datumsteil)
    hits.push({ art, wert, zeile });
  }
  const seen = new Set();
  return hits.filter((h) => { const k = h.art + h.zeile; if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 12);
}

async function bplaene(pkt, unter) {
  if (!unter.length) return null;
  const polys = unter.flatMap((f) => f.geom), [x0, y0, x1, y1] = bbox(polys), bb = [x0, y0, x1, y1];
  const kreis = (pkt.ags || '').slice(0, 5);
  let dienst = null, liste = [], katalog = null;
  if (kreis === '06631') { dienst = Q.bplanFd; liste = await bplanFulda(bb); }
  else if (kreis === '06535') { dienst = Q.bplanVb; liste = await bplanVogelsberg(bb); }
  else { const k = await bplanKatalog(pkt.gemeinde || '', bb); dienst = k.plaene.length ? Q.katalog : null; liste = k.plaene; if (!k.plaene.length) return { dienst: null, plaene: [], katalog: k, hinweis: k.hinweis || 'kein offener B-Plan-Dienst gefunden' }; katalog = k; }
  const flFl = unter.reduce((s, f) => s + polysArea(f.geom), 0);
  const plaene = liste.map((p) => ({ ...p, anteil: overlapArea(polys, p.geom) / flFl })).filter((p) => p.anteil >= 0.01)
    .sort((a, b) => (a.datRecht || '').localeCompare(b.datRecht || ''));
  const ocr = await ocrBereit();
  for (const p of plaene) {
    p.baunvo = baunvo(p);
    if (!p.pdf) { p.ocr = { status: 'keine Plan-PDF im Dienst' }; continue; }
    if (!ocr) { p.ocr = { status: OPT.ohneOcr ? 'OCR abgeschaltet (--ohne-ocr)' : 'OCR nicht verfügbar (pdftoppm/tesseract fehlt)' }; continue; }
    try { const t = await ocrPdf(p.pdf); const w = ocrWerte(t); p.ocr = { status: w.length ? 'OCR-Lesung, ungeprüft' : 'OCR ohne Treffer – Planzeichnung prüfen', treffer: w, zeichen: t.replace(/\s/g, '').length }; }
    catch (e) { p.ocr = { status: `OCR fehlgeschlagen: ${e.message}` }; }
  }
  plaene.forEach((p) => delete p.geom);
  return { dienst, plaene, katalog };
}

// --- Ist-Werte aus ALKIS
const NEBEN = /garage|carport|schuppen|nebengeb|gartenhaus|gew[äa]chshaus|scheune|stall|h[üu]tte|[üu]berdach|unterstand|laube/i;
async function istWerte(geb, unter) {
  if (!unter.length) return null;
  const polys = unter.flatMap((f) => f.geom), [x0, y0, x1, y1] = bbox(polys);
  const alle = (await alkis('GebaeudeBauwerk', [x0 - 1, y0 - 1, x1 + 1, y1 + 1])).map((g) => ({ geom: g.geom, oid: tag(g.xml, 'oid'), art: tag(g.xml, 'gebnutzbez'),
    funktion: tag(g.xml, 'funktion'), geschosse: tag(g.xml, 'anzahlgs'), rellage: tag(g.xml, 'rellage') })).filter((g) => g.geom.length);
  const bezug = unter.reduce((s, f) => s + Number(f.flaeche || 0), 0);
  const geb2 = [];
  for (const g of alle) {
    const a = overlapAreas(g.geom, unter.map((f) => ({ geom: f.geom }))).areas.reduce((s, v) => s + v, 0);
    if (a < 0.5) continue;
    const unterirdisch = /unter der Erdoberfläche/i.test(g.rellage);
    const klasse = g.art !== 'Gebäude' ? 'Bauteil/Bauwerk (nicht eingerechnet)' : unterirdisch ? 'unterirdisch (nicht eingerechnet)' : g.oid === geb.oid ? 'Hauptgebäude'
      : NEBEN.test(g.funktion) ? 'Garage/Nebengebäude' : !g.funktion || /^sonstig/i.test(g.funktion) ? 'Funktion unklar' : 'Hauptgebäude';
    let gs = Number(g.geschosse) || null, gsQuelle = gs ? 'ALKIS' : null;
    if (!gs && g.oid === geb.oid && OPT.geschosse) { gs = OPT.geschosse; gsQuelle = 'Nutzer (--geschosse)'; }
    geb2.push({ oid: g.oid, funktion: g.funktion || g.art, klasse, flaeche: a, geschosse: gs, gsQuelle });
  }
  const sum = (k) => geb2.filter((g) => k.includes(g.klasse)).reduce((s, g) => s + g.flaeche, 0);
  const haupt = sum(['Hauptgebäude']), neben = sum(['Garage/Nebengebäude', 'Funktion unklar']), unklar = sum(['Funktion unklar']);
  const hg = geb2.filter((g) => g.klasse === 'Hauptgebäude');
  const gfzOk = hg.length && hg.every((g) => g.geschosse);
  return { bezug, haupt, neben, unklar, grzHaupt: bezug ? haupt / bezug : null, grzMitNeben: bezug ? (haupt + neben) / bezug : null,
    gfz: gfzOk && bezug ? hg.reduce((s, g) => s + g.flaeche * g.geschosse, 0) / bezug : null, gfzQuelle: gfzOk ? [...new Set(hg.map((g) => g.gsQuelle))].join(', ') : null, gebaeude: geb2 };
}

// --- Stufe 2: B-Plan-WFS der Gemeinde über den Katalog des Geoportals Hessen (nur offene Lizenz)
const LIZ_OFFEN = (l) => !!l && /zero|cc0|dl-by|dl-de-by|cc-by/i.test(l) && !/nc|nd/i.test(l);
const FELD = { name: ['planname', 'officialtitle', 'plan_name', 'name', 'bezeichnung', 'titel'], datum: ['datumrechtskraft', 'dat_recht', 'validfrom', 'rechtskraft', 'inkrafttreten'],
  status: ['rechtszustand', 'rechtsverbindlichkeit', 'rechtsstand'], nutzung: ['nutzungfrei', 'nutzfrei', 'nutzung1', 'nutzung'], nr: ['plannr', 'plan_nr', 'nummer'] };
const erstes = (m, ks) => { for (const k of ks) { const v = tag(m, k); if (v) return v; } return ''; };
async function bplanKatalog(gemeinde, bb) {
  const such = gemeinde.replace(/\(.*?\)/g, '').trim();
  const d = await getJson(qs(Q.katalog.url, { searchText: such, searchResources: 'wfs', outputFormat: 'json', maxResults: '50' }));
  const srv = (d.wfs?.srv || []).filter((s) => /bauleitplan|bebauungspl|b-plan|bplan/i.test(`${s.title} ${s.abstract}`));
  if (!srv.length) return { gefunden: [], plaene: [], hinweis: `kein B-Plan-Dienst im Katalog des Geoportals Hessen zu „${such}“` };
  const gefunden = [], plaene = [];
  for (const s of srv.slice(0, 4)) {
    const eintrag = { titel: s.title, lizenz: s.license_id || 'keine Angabe', offen: LIZ_OFFEN(s.license_id), url: s.originalGetCapabilitiesUrl, status: '' };
    gefunden.push(eintrag);
    if (!eintrag.offen) { eintrag.status = 'nicht verwendet: Lizenz nicht offen oder nicht belegt'; continue; }
    try {
      const base = String(s.originalGetCapabilitiesUrl).split('?')[0];
      let typen = (s.ftype || []).map((f) => f.name).filter(Boolean);
      if (!typen.length) for (const f of s.ftype || []) typen.push(...[...(await get(f.capabilitiesUrl, { tries: 2 })).matchAll(/<(?:wfs:)?Name>([^<]+)</g)].map((m) => m[1]));
      for (const typ of [...new Set(typen)]) {
        const xml = await get(qs(base, { SERVICE: 'WFS', VERSION: '2.0.0', REQUEST: 'GetFeature', TYPENAMES: typ, BBOX: `${bb.join(',')},urn:ogc:def:crs:EPSG::25832`, SRSNAME: 'urn:ogc:def:crs:EPSG::25832', COUNT: '100' }), { tries: 2 });
        for (const m of members(xml, typ.split(':').pop())) {
          const pdf = (m.match(/>\s*(https?:\/\/[^<\s]+\.pdf)\s*</i) || [])[1] || null;
          plaene.push({ name: erstes(m, FELD.name) || typ, nr: erstes(m, FELD.nr), art: tag(m, 'planart') || 'Bauleitplan (Katalogdienst)', aenderung: '', ursprung: '',
            datRecht: datum(erstes(m, FELD.datum)) || (erstes(m, FELD.datum).match(/^\d{4}-\d{2}-\d{2}/) || [])[0] || null, datSatz: null, datAusl: null, datAufst: null,
            nutzung: leer(erstes(m, FELD.nutzung)), status: leer(erstes(m, FELD.status)) || 'kein Eintrag', pdf, begruendung: null,
            quelle: { ...Q.katalog, name: `${s.title} (über Geoportal Hessen gefunden)`, url: base, lizenz: `${s.license_id} laut Katalog des Geoportals Hessen`, lizenzUrl: 'https://www.geoportal.hessen.de' }, geom: polygons(m) });
        }
      }
      eintrag.status = 'abgefragt';
    } catch (e) { const m = e.message.split('– ').pop(); eintrag.status = /HTTP 40[13]/.test(m) ? `Abruf fehlgeschlagen – vom Dienst verweigert (${m}); nicht wiederholt` : `Abruf fehlgeschlagen (${m})`; }
  }
  return { gefunden, plaene };
}

// ---------------------------------------------------------------- Hausakte für eine Adresse
async function hausakte(adresse) {
  const akte = { adresse, abgerufen: new Date().toISOString(), fehler: [] };
  const a = parseAdresse(adresse); akte.eingabe = a;
  const ap = await adresspunkt(a);
  if (!ap) { akte.fehler.push('Adresspunkt: kein Eintrag in den Hauskoordinaten Hessen'); return akte; }
  akte.punkt = ap.treffer; akte.mehrdeutig = ap.mehrdeutig;
  const step = async (name, fn) => { try { return await fn(); } catch (e) { akte.fehler.push(`${name}: ${e.message}`); return undefined; } };
  akte.gebaeude = await step('Gebäude', () => gebaeude(akte.punkt));
  if (!akte.gebaeude) { akte.fehler.push('Gebäude: kein Eintrag im ALKIS am Adresspunkt'); return akte; }
  const geb = akte.gebaeude;
  const pts = samplePoints(geb.geom);
  const [fl, hw, sr, lm, so] = await Promise.all([
    step('Flurstücke', () => flurstuecke(geb)), step('Hochwasser', () => hochwasser(geb, pts)),
    step('Starkregen', () => starkregen(geb, pts, akte.punkt)), step('Lärm', () => laerm(pts)),
    MIT_SOLAR ? step('Solar', () => solar(geb)) : undefined]);
  Object.assign(akte, { flurstuecke: fl, hochwasser: hw, starkregen: sr, laerm: lm, solar: so });
  const unter = (fl?.liste || []).filter((f) => f.ueberdeckung >= 0.5);
  const flPolys = unter.flatMap((f) => f.geom);
  const [br, dm, sz, bp, iw] = await Promise.all([
    step('Bodenrichtwert', () => boris(akte.punkt)), step('Denkmal', () => denkmal(geb, flPolys)),
    flPolys.length ? step('Schutzgebiete', () => schutz(flPolys)) : undefined,
    step('Planungsrecht', () => bplaene(akte.punkt, unter)), step('Maß der Nutzung', () => istWerte(geb, unter))]);
  Object.assign(akte, { boris: br, denkmal: dm, schutz: sz, bplan: bp, ist: iw });
  (fl?.liste || []).forEach((f) => delete f.geom);
  akte.pruefpunkte = pts.length;
  return akte;
}

// ---------------------------------------------------------------- Zeilen der Akte (Text + gefüllt?)
const de = (n, d = 0) => Number(n).toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
function zeilen(a) {
  const Z = [];
  const z = (abschnitt, feld, wert, einheit, quelle, hinweis = '') => Z.push({ abschnitt, feld, wert: wert ?? (fehlt(abschnitt === 'Flurstücke' ? 'Flurstücke' : abschnitt) ? `${KE} (Abruf fehlgeschlagen)` : KE), fehler: wert == null && fehlt(abschnitt), gefuellt: wert != null && wert !== '', einheit: wert != null && wert !== '' ? einheit : '–', quelle, hinweis });
  const FEHL = { 'Schutz und Denkmal': ['Denkmal', 'Schutzgebiete'], 'Maß der Nutzung': ['Maß der Nutzung', 'Planungsrecht'] };
  const fehlt = (ab) => (a.fehler || []).some((f) => (FEHL[ab] || [ab]).some((x) => f.startsWith(x + ':')));
  const p = a.punkt, g = a.gebaeude, fl = a.flurstuecke, hw = a.hochwasser, sr = a.starkregen, lm = a.laerm;
  z('Adresse', 'Adresspunkt (Hauskoordinate)', p ? `${p.strasse} ${p.nr}${p.zusatz}, ${p.gemeinde} – ID ${p.id}` : null, '–', Q.hako, p?.plz ? '' : 'Postleitzahl ist in den Hauskoordinaten Hessen nicht belegt; abgeglichen wurden Straße, Hausnummer, Gemeinde.');
  z('Adresse', 'Koordinate Adresspunkt', p ? `E ${de(p.x, 2)} / N ${de(p.y, 2)}` : null, 'm (ETRS89 / UTM 32N, EPSG:25832)', Q.hako);
  z('Adresse', 'Amtlicher Gemeindeschlüssel', p ? p.ags : null, '–', Q.hako);
  z('Adresse', 'Lagequalität Adresspunkt', p ? p.qual : null, 'Kennbuchstabe (A = Koordinate im Gebäudeumring, laut AdV-Produktstandard Hauskoordinaten)', Q.hako);
  z('Gebäude', 'Gebäude-ID (ALKIS-OID)', g?.oid || null, '–', Q.alkis, g?.auswahl || '');
  z('Gebäude', 'Gebäudefunktion', g?.funktion || null, '–', Q.alkis);
  z('Gebäude', 'Name', g?.name || null, '–', Q.alkis);
  z('Gebäude', 'Anzahl oberirdischer Geschosse', g?.geschosse || null, 'Geschosse', Q.alkis);
  z('Gebäude', 'Lagebezeichnung am Gebäude', g?.lage || null, '–', Q.alkis);
  z('Gebäude', 'Fläche des Gebäudeumrings (Grundriss)', g ? de(g.flaecheUmring, 1) : null, 'm²', Q.rechnung, 'aus dem ALKIS-Umring berechnet, nicht amtlich angegeben');
  z('Gebäude', 'Aktualität des Gebäudeobjekts', g?.aktualit || null, 'Datum', Q.alkis);
  z('Flurstücke', 'Anzahl Flurstücke unter dem Gebäude', fl && fl.liste.some((f) => f.ueberdeckung >= 0.5) ? String(fl.liste.filter((f) => f.ueberdeckung >= 0.5).length) : null, 'Stück', Q.alkis, 'Überdeckung ≥ 0,5 m²; Flurstücke mit bloßer Grenzberührung stehen in der Tabelle.');
  const fName = (f) => `${f.gemarkung}, Flur ${f.flur}, ${f.zaehler}${f.nenner ? '/' + f.nenner : ''}`;
  const unter = fl?.liste.filter((f) => f.ueberdeckung >= 0.5) || [], grenze = fl?.liste.filter((f) => f.ueberdeckung < 0.5) || [];
  z('Flurstücke', 'Flurstücke unter dem Gebäude (Gemarkung, Flur, Nummer)', unter.length ? unter.map(fName).join('; ') : null, '–', Q.alkis);
  z('Flurstücke', 'Amtliche Fläche dieser Flurstücke', unter.length ? unter.map((f) => de(f.flaeche, 0)).join('; ') : null, 'm²', Q.alkis);
  z('Flurstücke', 'Überdeckung durch das Gebäude je Flurstück', unter.length ? unter.map((f) => de(f.ueberdeckung, 1)).join('; ') : null, 'm²', Q.rechnung, 'Rasterauszählung; Summe kann vom Umring um wenige m² abweichen.');
  z('Flurstücke', 'Flurstücke, deren Grenze das Gebäude berührt', grenze.length ? grenze.map(fName).join('; ') : null, '–', Q.alkis, 'Gemeinsame Grenze mit dem Gebäudeumring (Abstand ≤ 5 cm) oder Überdeckung unter 0,5 m²; Art je Flurstück in der Tabelle.');
  const hq = (k) => hw?.tiefe?.[k];
  const einhHw = hw?.einheitGeprueft === false ? ' – Achtung: Pixelwerte passen nicht zu den Legendenklassen, Einheit cm nicht bestätigt.' : ' – Einheit cm: Pixelwerte passen zu den Legendenklassen des Dienstes.';
  z('Hochwasser', 'Gebäude in Überflutungsfläche HQ100 (mittlere Wahrscheinlichkeit)', hw ? (hw.flaeche.hq100 ? 'ja – Umring schneidet die Fläche' : null) : null, '–', Q.hwFlaeche);
  z('Hochwasser', 'Gebäude in Überflutungsfläche HQextrem (niedrige Wahrscheinlichkeit)', hw ? (hw.flaeche.hqex ? 'ja – Umring schneidet die Fläche' : null) : null, '–', Q.hwFlaeche);
  z('Hochwasser', 'Überflutungshöhe HQ100, Maximum am Gebäude', hq('hq100') ? `${de(hq('hq100').max)} (Klasse ${hq('hq100').klasse}; ${hq('hq100').punkte} von ${hw.punkte} Prüfpunkten mit Wert)` : null, 'cm', Q.hwTiefe, hq('hq100') ? hq('hq100').kat.join('; ') + einhHw : '');
  z('Hochwasser', 'Überflutungshöhe HQextrem, Maximum am Gebäude', hq('hqex') ? `${de(hq('hqex').max)} (Klasse ${hq('hqex').klasse}; ${hq('hqex').punkte} von ${hw.punkte} Prüfpunkten mit Wert)` : null, 'cm', Q.hwTiefe, hq('hqex') ? hq('hqex').kat.join('; ') + einhHw : '');
  const b = sr?.bkg;
  z('Starkregen', 'Überflutungstiefe außergewöhnliches Ereignis (100-jährlich), Maximum am Gebäude', b?.agw ? `${de(b.agw.max)} (${b.agw.punkte} von ${b.punkte} Prüfpunkten mit Wert)` : null, 'cm', Q.srBkg, 'Modell ohne Kanalnetz und Versickerung; Werte < 10 cm zeigt die Karte nicht farbig. Werte unverändert aus dem Dienst; in Hessen liegt das außergewöhnliche Szenario stellenweise über dem extremen.');
  z('Starkregen', 'Überflutungstiefe extremes Ereignis (hN = 100 mm/h), Maximum am Gebäude', b?.extrem ? `${de(b.extrem.max)} (${b.extrem.punkte} von ${b.punkte} Prüfpunkten mit Wert)` : null, 'cm', Q.srBkg);
  for (const q of lm?.quellen || LAERM_LAYER.map(([, quelle, index]) => ({ quelle, index, wert: null })))
    z('Lärm', `${q.quelle} – ${q.index === 'LDEN' ? 'L_DEN (24 h)' : 'L_Night (22–6 Uhr)'}, Maximum an der Fassade`, q.wert ? `${de(q.wert.max, 1)} (${q.wert.punkte} von ${lm.punkte} Fassadenpunkten mit Wert)` : null, 'dB(A)', Q.laerm, 'Berechnet in 4 m Höhe; kartiert ab 40 dB(A).');
  const so = a.solar, ohne = !MIT_SOLAR ? 'Abfrage abgeschaltet (--ohne-solar).' : so?.status ? so.status : '';
  const sh = 'Ausgewertet für den ganzen Gebäudeumring (Gebäude-ID oben), nicht je Dachfläche. Keine offenen Daten.';
  z('Solar', 'Eignung laut Solar-Kataster', so?.eignung ?? null, '–', Q.solar, ohne || sh);
  z('Solar', 'Mittlere Globalstrahlung auf der Fläche', so?.global != null ? de(so.global) : null, 'kWh/(m²·a)', Q.solar);
  z('Solar', 'Mittlere Neigung', so?.neigung != null ? de(so.neigung) : null, '° (Grad)', Q.solar);
  z('Solar', 'Ausrichtung (Exposition)', so?.exposition != null ? de(so.exposition) : null, '° (Grad)', Q.solar, so && so.exposition == null && !so.status ? 'Dienst liefert keinen einheitlichen Wert (Code −99), typisch bei mehreren Dachseiten.' : '');
  z('Solar', 'Modulfläche', so?.modulflaeche != null ? de(so.modulflaeche, 1) : null, 'm²', Q.solar);
  z('Solar', 'Möglicher Stromertrag', so?.strom != null ? de(so.strom) : null, 'kWh/a', Q.solar, so?.strom != null ? 'Summe über alle Dachseiten des Umrings, auch weniger besonnte; Rechenwert des Katasters.' : '');
  z('Solar', 'Ausgewertete Grundfläche (2D)', so?.flaeche2d != null ? de(so.flaeche2d, 1) : null, 'm²', Q.solar);

  // ---- Bodenrichtwert (Euro-Ausnahme, siehe REGELN.md)
  const brw = (k) => a.boris?.[k]?.[0];
  const brwZahl = (f) => (f ? f.BRW.replace(/\s*(EUR|€)\s*\/\s*m²\s*$/, '') : null);
  const b26 = brw('s2026'), b24 = brw('s2024');
  const zonenHinweis = (k) => (a.boris?.[k]?.length > 1 ? `Am Adresspunkt liegen ${a.boris[k].length} Richtwertzonen übereinander: Zonen ${a.boris[k].map((f) => `${f.WNUM} (${f.NUTA_KLART || f.ENTW_KLART})`).join('; ')}; angezeigt ist die erste, die übrigen Werte siehe BORIS Hessen.` : '');
  z('Bodenrichtwert', 'Bodenrichtwert zum 01.01.2026', brwZahl(b26), 'EUR/m² Grundstücksfläche', Q.boris, [`Zone ${b26?.WNUM || KE}; gilt für das Richtwertgrundstück der Zone, nicht ohne Weiteres für dieses Grundstück.`, zonenHinweis('s2026')].filter(Boolean).join(' ')); Object.assign(Z[Z.length - 1], { brw: !!b26, brwE: true });
  z('Bodenrichtwert', 'Bodenrichtwert zum 01.01.2024 (Vergleich)', brwZahl(b24), 'EUR/m² Grundstücksfläche', Q.boris, [`Zone ${b24?.WNUM || KE}; Richtwertgrundstück 2024: WGFZ ${leer(b24?.WGFZ) || KE}, Fläche ${leer(b24?.FLAE) || KE}, ${leer(b24?.NUTA_KLART) || KE}.`, zonenHinweis('s2024')].filter(Boolean).join(' ')); Object.assign(Z[Z.length - 1], { brw: !!b24, brwE: true });
  z('Bodenrichtwert', 'Entwicklungszustand der Richtwertzone', leer(b26?.ENTW_KLART), '–', Q.boris, '§ 3 ImmoWertV 2021');
  z('Bodenrichtwert', 'Beitragsrechtlicher Zustand der Richtwertzone', leer(b26?.BEIT_KLART), '–', Q.boris, 'Zustand der Zone; für das Grundstück selbst gilt die Auskunft der Gemeinde (§ 5 Abs. 2 ImmoWertV 2021).');
  z('Bodenrichtwert', 'Art der Nutzung des Richtwertgrundstücks', leer(b26?.NUTA_KLART), '–', Q.boris);
  z('Bodenrichtwert', 'Wertrelevante GFZ (WGFZ) des Richtwertgrundstücks', leer(b26?.WGFZ), 'dimensionslos', Q.boris);
  z('Bodenrichtwert', 'Fläche des Richtwertgrundstücks', leer(b26?.FLAE)?.replace(/\s*m²$/, '') ?? null, 'm²', Q.boris);
  z('Bodenrichtwert', 'Sanierungs- oder Entwicklungsgebiet (Richtwertzone)', leer(b26?.VERF_KLART), '–', Q.boris, b26 && !leer(b26.VERF_KLART) ? 'Feld im Dienst ohne Eintrag („-“).' : '');
  z('Bodenrichtwert', 'Zuständiger Ausschuss', leer(b26?.GABE), '–', Q.boris);
  z('Bodenrichtwert', 'Erläuterungen zu den Bodenrichtwerten (PDF)', leer(b26?.LUMNUM) || leer(b26?.URL), 'Link', Q.boris);

  // ---- Planungsrecht
  const bp = a.bplan, pl = bp?.plaene || [];
  const bpQ = bp?.dienst || Q.katalog;
  const kat = bp?.katalog?.gefunden?.length ? 'Katalog: ' + bp.katalog.gefunden.map((g) => `„${g.titel}“ (Lizenz ${g.lizenz}) – ${g.status}`).join('; ') : '';
  z('Planungsrecht', 'Bebauungspläne und Satzungen über den Flurstücken', pl.length ? pl.map((p) => `${fremd(p.name)}${p.datRecht ? ` (${p.datRecht.split('-').reverse().join('.')})` : ''}`).join('; ') : null, '–', bpQ,
    pl.length ? 'Nur Pläne, deren Geltungsbereich mindestens 1 % der Flurstücksfläche deckt; Details in der Tabelle. Spätere Änderungen können Festsetzungen ersetzen, oft nur in einem Teilbereich. Die Wirksamkeit eines Plans belegt nur die Gemeinde; Verfahrensfehler können nach §§ 214, 215 BauGB unbeachtlich sein.' : [bp?.hinweis ? `${bp.hinweis}.` : '', kat, 'Zulässigkeit ggf. nach § 34/§ 35 BauGB prüfen; die Wirksamkeit eines Plans belegt nur die Gemeinde.'].filter(Boolean).join(' '));
  if (!pl.length && bp?.katalog?.gefunden?.some((g) => g.status.startsWith('Abruf fehlgeschlagen'))) Z[Z.length - 1].fehler = true;
  z('Planungsrecht', 'Art der baulichen Nutzung laut Plan-Dienst', pl.some((p) => p.nutzung) ? [...new Set(pl.filter((p) => p.nutzung).map((p) => p.nutzung))].join('; ') : null, 'Kürzel nach BauNVO (z. B. WA = allgemeines Wohngebiet)', bpQ, 'Angabe des Dienstes je Plan, nicht flurstücksgenau.');
  const jung = [...pl].sort((x, y) => (y.datRecht || '').localeCompare(x.datRecht || ''))[0];
  z('Planungsrecht', 'Voraussichtlich maßgebliche BauNVO-Fassung (jüngster Plan)', jung?.baunvo?.fassung || null, '–', bpQ, jung?.baunvo ? `${fremd(jung.name)}: ${jung.baunvo.basis}. Maßgeblich ist die Fassung zur Zeit der öffentlichen Auslegung (§§ 25, 25a, 25c BauNVO).` : '');
  z('Planungsrecht', 'Flächennutzungsplan (Darstellung)', null, '–', Q.katalog, 'Kein offener FNP-Dienst eingebunden. Der Flächennutzungsplan setzt keine GRZ/GFZ fest (§ 5 BauGB).');
  Object.assign(Z[Z.length - 1], { wert: KE, fehler: false });

  // ---- Maß der baulichen Nutzung
  const iw = a.ist;
  const planWert = (art) => {
    const opt = art === 'GRZ' ? OPT.grz : OPT.gfz;
    if (opt != null && Number.isFinite(opt)) return { text: `${de(opt, 2)} (vom Nutzer eingetragen)`, quelle: Q.nutzer, zahl: opt, plan: null, nutzer: true };
    const k = pl.filter((p) => p.anteil >= 0.5 && p.ocr?.treffer?.some((h) => h.art === art && h.wert)).sort((x, y) => (y.datRecht || '').localeCompare(x.datRecht || ''))[0];
    if (!k) return null;
    const w = [...new Set(k.ocr.treffer.filter((h) => h.art === art && h.wert).map((h) => h.wert))];
    return { text: `${w.join(' / ')} (OCR-Lesung, ungeprüft – ${fremd(k.name)})`, quelle: Q.ocr, zahl: w.length === 1 ? zahl(w[0]) : null, plan: k };
  };
  const juenger = (p) => { const j = pl.filter((q) => q !== p && (q.datRecht || '') > (p.datRecht || '')); return j.length ? ` ${p.name ? 'Jüngere Pläne' : 'Pläne'} über dem Flurstück: ${j.map((q) => `${fremd(q.name)} (Anteil ${de(q.anteil * 100)} %)`).join('; ')} – prüfen, welche Festsetzungen gelten.` : ''; };
  const pg = planWert('GRZ'), pf = planWert('GFZ');
  const ocrLeer = (art) => {
    if (!pl.length) return null;
    if (pl.some((p) => p.anteil < 0.5 && p.ocr?.treffer?.some((h) => h.art === art && h.wert))) return `${KE} (OCR-Treffer nur in Plänen mit Anteil unter 50 % – Plantabelle prüfen)`;
    const lief = pl.filter((p) => /^OCR-Lesung|^OCR ohne Treffer/.test(p.ocr?.status || ''));
    const nicht = pl.filter((p) => !lief.includes(p)).map((p) => `${fremd(p.name)}: ${p.ocr?.status || 'ohne Status'}`);
    if (lief.length) return `${KE} (OCR ohne Treffer – Planzeichnung prüfen${nicht.length ? `; nicht gelesen: ${nicht.join('; ')}` : ''})`;
    return `${KE} (OCR nicht durchgeführt: ${[...new Set(pl.map((p) => p.ocr?.status || 'ohne Status'))].join('; ')})`;
  };
  const ocrFehl = pl.length && pl.some((p) => /fehlgeschlagen/.test(p.ocr?.status || ''));
  z('Maß der Nutzung', 'GRZ laut Bebauungsplan', pg?.text ?? ocrLeer('GRZ'), 'dimensionslos', pg?.quelle || Q.ocr, pg?.plan ? `Fundzeilen und Geltungsbereich in der Plantabelle prüfen; bestätigen mit --grz.${juenger(pg.plan)}` : pg?.nutzer ? `Vom Nutzer eingetragen.${juenger({})}` : pl.length ? `Werte aus der Planzeichnung mit --grz eintragen.${pg ? '' : juenger({})}` : '');
  if (!pg && pl.length) { Z[Z.length - 1].gefuellt = false; Z[Z.length - 1].fehler = !!ocrFehl; }
  z('Maß der Nutzung', 'GFZ laut Bebauungsplan', pf?.text ?? ocrLeer('GFZ'), 'dimensionslos', pf?.quelle || Q.ocr, pf?.plan ? (pf.zahl == null ? 'Mehrere Werte: oft je Zahl der Vollgeschosse festgesetzt; Fundzeilen in der Plantabelle; bestätigen mit --gfz.' : 'Fundzeile in der Plantabelle prüfen (oft je Zahl der Vollgeschosse festgesetzt); bestätigen mit --gfz.') + juenger(pf.plan) : pf?.nutzer ? `Vom Nutzer eingetragen.${juenger({})}` : pl.length ? `Werte aus der Planzeichnung mit --gfz eintragen.${juenger({})}` : '');
  if (!pf && pl.length) { Z[Z.length - 1].gefuellt = false; Z[Z.length - 1].fehler = !!ocrFehl; }
  const istH = 'Aus ALKIS-Gebäudegrundflächen auf den Flurstücken; Stellplätze, Zufahrten, Nebenanlagen ohne Gebäudeeigenschaft und unterirdische Anlagen nicht enthalten; Bezug Flurstück, nicht Buchgrundstück.';
  z('Maß der Nutzung', 'Ist-GRZ Hauptgebäude', iw?.grzHaupt != null ? de(iw.grzHaupt, 3) : null, 'dimensionslos (m² Grundfläche je m² Flurstücksfläche)', Q.rechnung, iw ? `${de(iw.haupt, 1)} m² ÷ ${de(iw.bezug, 0)} m². ${istH}` : '');
  z('Maß der Nutzung', 'Ist-GRZ mit Garagen/Nebengebäuden', iw?.grzMitNeben != null ? de(iw.grzMitNeben, 3) : null, 'dimensionslos', Q.rechnung, iw ? `${de(iw.haupt + iw.neben, 1)} m² ÷ ${de(iw.bezug, 0)} m²; Garagen/Nebengebäude ${de(iw.neben - iw.unklar, 1)} m², Gebäude mit unklarer Funktion ${de(iw.unklar, 1)} m² (hier eingerechnet; Erkennung über die ALKIS-Gebäudefunktion). Bauteile wie auskragende Geschossteile sind nicht eingerechnet.` : '');
  z('Maß der Nutzung', 'Ist-GFZ', iw?.gfz != null ? de(iw.gfz, 2) : null, 'dimensionslos', iw?.gfzQuelle?.includes('Nutzer') ? Q.nutzer : Q.rechnung, iw?.gfz != null ? `Grundfläche × Geschosszahl (${iw.gfzQuelle}); Geschosse, nicht Vollgeschosse nach § 20 Abs. 1 BauNVO und HBO.` : 'Geschosszahl fehlt in ALKIS; vom Ortstermin mit --geschosse eintragen.');
  z('Maß der Nutzung', 'Bezugsfläche (amtliche Fläche der Flurstücke unter dem Gebäude)', iw ? de(iw.bezug, 0) : null, 'm²', Q.alkis);
  const ab90 = (pg?.plan?.baunvo?.ab1990) ?? (jung?.baunvo?.ab1990);
  z('Maß der Nutzung', 'Rahmen nach § 19 Abs. 4 Satz 2 BauNVO für Garagen, Stellplätze, Nebenanlagen', pg?.zahl != null && ab90 ? `GRZ bis ${de(Math.min(pg.zahl * 1.5, 0.8), 2)}${pg.quelle === Q.ocr ? ' (aus OCR-Lesung, ungeprüft)' : ' (aus Nutzereingabe)'}` : null, 'dimensionslos', Q.rechnung,
    pg?.zahl != null ? (ab90 ? 'Plan-GRZ + 50 %, höchstens 0,8, soweit der Plan nichts anderes festsetzt; gegenüberzustellen ist die Ist-GRZ mit Garagen/Nebengebäuden (ohne Stellplätze/Zufahrten).' : 'Plan vor BauNVO 1990 oder Fassung unklar: Anrechnung nach § 19 Abs. 4 nicht ohne Weiteres anwendbar; gegenüberzustellen ist die Ist-GRZ Hauptgebäude.') : '');

  // ---- Schutz und Denkmal
  const dm = a.denkmal || [];
  const dmz = (typen, feld, nurGeb) => { const t = dm.filter((d) => typen.includes(d.typ) && (!nurGeb || d.amGebaeude)); return t.length ? t.map((d) => d.name).join('; ') : null; };
  const dmH = 'Die Denkmalkartierung deckt laut LfDH nicht die gesamte Landesfläche ab; fehlt ein Eintrag, folgt daraus nicht, dass kein Denkmal besteht. Maßgeblich ist das Denkmalverzeichnis.';
  z('Schutz und Denkmal', 'Baudenkmal am Gebäude', dmz(['baudenkmal'], 0, true), '–', Q.denkmal, dmH);
  z('Schutz und Denkmal', 'Baudenkmal auf dem Flurstück, nicht am Gebäude', dm.filter((d) => d.typ === 'baudenkmal' && !d.amGebaeude).map((d) => d.name).join('; ') || null, '–', Q.denkmal);
  z('Schutz und Denkmal', 'Gesamtanlage (Flächendenkmal) auf dem Flurstück', dmz(['flaechendenkmal']), '–', Q.denkmal);
  z('Schutz und Denkmal', 'Archäologisches Denkmal auf dem Flurstück', dmz(['archaeologischesDenkmal']), '–', Q.denkmal);
  z('Schutz und Denkmal', 'Welterbe oder Pufferzone', dmz(['welterbe', 'pufferzone']), '–', Q.denkmal);
  const sz = a.schutz;
  z('Schutz und Denkmal', 'Überschwemmungsgebiet nach HWG', sz?.uesg?.length ? sz.uesg.map((u) => `${fremd(u.NAME)} – Status: ${u.STATUS}`).join('; ') : null, '–', Q.uesg, sz?.uesg?.length ? 'Bei Status „festgesetzt“ gelten die Vorschriften des § 78 WHG.' : '');
  z('Schutz und Denkmal', 'Wasserschutzgebiet (Zone)', sz?.wsg?.length ? sz.wsg.map((w) => `${fremd(w.WSG_KURZNAME)}, Zone ${w.ZONE ?? 'ohne Angabe im Dienst'} (${w.STATUS_RPU ?? 'Status ohne Angabe'})`).join('; ') : null, '–', Q.wsg, sz?.wsg?.[0]?.STAATSANZEIGER_LINK ? `Verordnung: ${sz.wsg[0].STAATSANZEIGER_LINK}` : '');
  z('Schutz und Denkmal', 'Heilquellenschutzgebiet (Zone)', sz?.hqs?.length ? sz.hqs.map((w) => `${fremd(w.WSG_KURZNAME)}, Zone ${w.ZONE ?? 'ohne Angabe im Dienst'} (${w.STATUS_RPU ?? 'Status ohne Angabe'})`).join('; ') : null, '–', Q.wsg);
  return Z;
}

// ---------------------------------------------------------------- HTML
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const quelleHtml = (q) => `${q.url ? `<a href="${esc(q.url)}">${esc(q.name)}</a>` : esc(q.name)}<br><span class="m">${esc(q.stelle)}</span>`;
const lizenzHtml = (q) => `<a href="${esc(q.lizenzUrl)}">${esc(q.lizenz)}</a>`;

function html(a) {
  const Z = zeilen(a);
  const abschnitte = [...new Set(Z.map((z) => z.abschnitt))];
  const fl = a.flurstuecke?.liste || [];
  const t = (z) => `<tr class="${z.gefuellt ? '' : 'leer'}"><th scope="row">${esc(z.feld)}</th><td class="w">${z.brw ? `<span class="brw">${esc(z.wert)}</span>` : esc(z.wert)}${z.hinweis ? `<div class="h">${esc(z.hinweis)}</div>` : ''}</td><td${z.brwE ? ' class="brwE"' : ''}>${esc(z.einheit)}</td><td>${quelleHtml(z.quelle)}</td><td>${lizenzHtml(z.quelle)}</td></tr>`;
  const flTab = fl.length ? `<table class="fl"><caption>Alle Flurstücke, die das Gebäude berühren</caption><thead><tr><th>Flurstückskennzeichen</th><th>Gemarkung</th><th>Flur</th><th>Flurstück</th><th>amtl. Fläche [m²]</th><th>Überdeckung durch Gebäude [m²]</th><th>Beziehung</th><th>Lagebezeichnung</th><th>Aktualität</th></tr></thead><tbody>${fl.map((f) => `<tr><td>${esc(f.kennz)}</td><td>${esc(f.gemarkung)}</td><td>${esc(f.flur)}</td><td>${esc(f.zaehler)}${f.nenner ? '/' + esc(f.nenner) : ''}</td><td class="n">${de(f.flaeche)}</td><td class="n">${f.ueberdeckung ? de(f.ueberdeckung, 1) : '0'}</td><td>${esc(f.art)}</td><td>${esc(f.lage || KE)}</td><td>${esc(f.aktualit)}</td></tr>`).join('')}</tbody></table><p class="m">Quelle: ${quelleHtml(Q.alkis)} – Lizenz ${lizenzHtml(Q.alkis)}. Überdeckung: ${esc(Q.rechnung.name)}, Rasterweite ${de(a.flurstuecke.raster, 2)} m, Einheit m².</p>` : '';
  const pl = a.bplan?.plaene || [];
  const dmy = (d) => (d ? d.split('-').reverse().join('.') : KE);
  const link = (u, t) => (u ? `<a href="${esc(u)}">${esc(t)}</a>` : KE);
  const plTab = pl.length ? `<table class="fl"><caption>Bebauungspläne und Satzungen über den Flurstücken (chronologisch)</caption><thead><tr><th>Plan</th><th>Art / Stand</th><th>Rechtskraft</th><th>Satzungsbeschluss</th><th>Auslegung</th><th>BauNVO (voraussichtlich)</th><th>Anteil an der Flurstücksfläche</th><th>Nutzung laut Dienst</th><th>OCR (ungeprüft)</th><th>Dokumente</th></tr></thead><tbody>${pl.map((p) => `<tr><td>${esc(fremd(p.name))}<div class="h">${esc(p.nr || '')}</div></td><td>${esc([p.art, p.aenderung, p.status].filter(Boolean).join('; '))}</td><td>${dmy(p.datRecht)}</td><td>${dmy(p.datSatz)}</td><td>${dmy(p.datAusl)}</td><td>${esc(p.baunvo?.fassung || KE)}<div class="h">${esc(p.baunvo?.basis || '')}</div></td><td class="n">${de(p.anteil * 100)} %</td><td>${esc(p.nutzung || KE)}</td><td>${esc(p.ocr?.status || KE)}${(p.ocr?.treffer || []).map((h) => `<div class="h"><strong>${esc(h.art)}${h.wert ? ' ' + esc(h.wert) : ''}</strong>: „${esc(h.zeile)}“</div>`).join('')}</td><td>${link(p.pdf, 'Planzeichnung')}<br>${link(p.begruendung, 'Begründung')}</td></tr>`).join('')}</tbody></table><p class="m">Quelle: ${quelleHtml(a.bplan.dienst || Q.katalog)} – Lizenz ${lizenzHtml(a.bplan.dienst || Q.katalog)}. OCR: ${esc(Q.ocr.name)} – ${esc(Q.ocr.lizenz)}. „[…]“ = Wort aus dem Quelltext ausgeblendet. Anteil: eigene Rasterauszählung (Planumring ∩ Flurstücke unter dem Gebäude).</p>` : '';
  const iw = a.ist;
  const istTab = iw?.gebaeude?.length ? `<table class="fl"><caption>Gebäude auf den Flurstücken (Grundlage der Ist-Werte)</caption><thead><tr><th>ALKIS-OID</th><th>Funktion</th><th>Einordnung</th><th>Grundfläche auf den Flurstücken [m²]</th><th>Geschosse</th></tr></thead><tbody>${iw.gebaeude.map((g) => `<tr><td>${esc(g.oid)}</td><td>${esc(g.funktion)}</td><td>${esc(g.klasse)}</td><td class="n">${de(g.flaeche, 1)}</td><td>${g.geschosse ? `${g.geschosse} (${esc(g.gsQuelle)})` : KE}</td></tr>`).join('')}</tbody></table><p class="m">Quelle: ${quelleHtml(Q.alkis)} – Lizenz ${lizenzHtml(Q.alkis)}; Flächen: ${esc(Q.rechnung.name)}.</p>` : '';
  const b26 = a.boris?.s2026?.[0], unterFl = (a.flurstuecke?.liste || []).filter((f) => f.ueberdeckung >= 0.5);
  const flSum = unterFl.reduce((s, f) => s + Number(f.flaeche || 0), 0);
  const brwTab = b26 ? `<table class="fl"><caption>Grundstück und Richtwertgrundstück (01.01.2026) – nur Gegenüberstellung, keine Umrechnung</caption><thead><tr><th>Merkmal</th><th>Grundstück laut Akte</th><th>Richtwertgrundstück</th></tr></thead><tbody>
<tr><td>Fläche [m²]</td><td>${flSum ? de(flSum) + ' (Flurstücke unter dem Gebäude)' : KE}</td><td>${esc(leer(b26.FLAE) || KE)}</td></tr>
<tr><td>Maß der Nutzung</td><td>Ist-GFZ ${iw?.gfz != null ? de(iw.gfz, 2) : KE}; GFZ laut Plan ${esc(zeilen(a).find((z) => z.feld === 'GFZ laut Bebauungsplan')?.wert || KE)}</td><td>WGFZ ${esc(leer(b26.WGFZ) || KE)}</td></tr>
<tr><td>Art der Nutzung</td><td>${esc([...new Set(pl.map((p) => p.nutzung).filter(Boolean))].join('; ') || KE)} (Plan-Dienst); ${esc(unterFl.map((f) => f.nutzung).filter(Boolean).join('; ') || KE)} (ALKIS-Nutzung)</td><td>${esc(leer(b26.NUTA_KLART) || KE)}</td></tr>
<tr><td>Entwicklungszustand</td><td>${KE} (nicht in offenen Daten)</td><td>${esc(leer(b26.ENTW_KLART) || KE)}</td></tr>
<tr><td>Beitragsrechtlicher Zustand</td><td>${KE} (Auskunft der Gemeinde)</td><td>${esc(leer(b26.BEIT_KLART) || KE)}</td></tr>
</tbody></table><p class="m">Abweichungen des Grundstücks vom Richtwertgrundstück sind bei der Bodenwertermittlung nach ImmoWertV 2021 (§ 40) zu berücksichtigen; die Akte nimmt keine Anpassung vor. Quellen: Richtwertgrundstück ${quelleHtml(Q.boris)} – Lizenz ${lizenzHtml(Q.boris)}; Fläche und ALKIS-Nutzung ${esc(Q.alkis.name)} – ${lizenzHtml(Q.alkis)}; Ist-GFZ ${esc(Q.rechnung.name)}; Art der Nutzung laut Plan-Dienst: ${esc((a.bplan?.dienst || Q.katalog).name)} – ${lizenzHtml(a.bplan?.dienst || Q.katalog)}; GFZ laut Plan: ${esc(Q.ocr.name)} – ${esc(Q.ocr.lizenz)} bzw. Nutzereingabe. Einheiten: Fläche in m², GFZ/WGFZ dimensionslos.</p>` : '';
  return `<!DOCTYPE html>
<html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Hausakte – ${esc(a.adresse)}</title>
<style>
:root{--ink:#1b1f24;--mute:#5b6570;--line:#d9dee3;--bg:#fbfbf9;--acc:#0b5394;--leer:#9aa3ab}
*{box-sizing:border-box}body{margin:0;font:15px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:var(--ink);background:var(--bg)}
main{max-width:1180px;margin:0 auto;padding:28px 20px 60px}h1{font-size:26px;margin:0 0 4px}h2{font-size:17px;margin:34px 0 8px;padding-bottom:4px;border-bottom:2px solid var(--ink)}
.m{color:var(--mute);font-size:12.5px}a{color:var(--acc)}table{width:100%;border-collapse:collapse;background:#fff;border:1px solid var(--line)}
th,td{text-align:left;vertical-align:top;padding:7px 9px;border-bottom:1px solid var(--line)}thead th{font-size:12.5px;color:var(--mute);font-weight:600;background:#f3f5f7}
tbody th{font-weight:500;width:26%}td.w{font-weight:600;width:26%}tr.leer td.w{color:var(--leer);font-weight:400;font-style:italic}.h{font-weight:400;color:var(--mute);font-size:12.5px;margin-top:3px}
td:nth-child(3){width:12%;font-size:13px}td:nth-child(4),td:nth-child(5){font-size:12.5px}.n{text-align:right;font-variant-numeric:tabular-nums}
table.fl{margin-top:14px;font-size:13px}caption{text-align:left;font-weight:600;padding:6px 0}.box{background:#fff;border:1px solid var(--line);padding:12px 14px;margin-top:14px;font-size:13.5px}
@media print{body{background:#fff}a{color:inherit;text-decoration:none}}
</style></head><body><main>
<h1>Hausakte</h1>
<div><strong>${esc(a.adresse)}</strong></div>
<p class="m">Zusammengestellt aus offenen Daten des Landes Hessen, der Kreise und des Bundes; Bebauungsplan-Werte als OCR-Lesung, ungeprüft${MIT_SOLAR ? '; Ausnahme: Abschnitt Solar (Solar-Kataster Hessen, keine offene Lizenz, auf Wunsch abgefragt)' : ''} · abgerufen ${esc(new Date(a.abgerufen).toLocaleString('de-DE', { timeZone: 'Europe/Berlin' }))} · Prüfpunkte am Gebäude: ${a.pruefpunkte ?? KE} (innen sowie 2 m außerhalb des Umrings).</p>
${a.mehrdeutig?.length ? `<div class="box">Mehrere Adresspunkte passen, verwendet wurde der erste: ${esc(a.mehrdeutig.join(' · '))}</div>` : ''}
${a.fehler.length ? `<div class="box">Nicht abrufbar: ${esc(a.fehler.join(' · '))}</div>` : ''}
${abschnitte.map((ab) => `<h2>${esc(ab)}${ab === 'Solar' ? ' – keine offene Lizenz' : ''}</h2><table><thead><tr><th>Merkmal</th><th>Wert</th><th>Einheit</th><th>Quelle</th><th>Lizenz</th></tr></thead><tbody>${Z.filter((z) => z.abschnitt === ab).map(t).join('')}</tbody></table>${ab === 'Flurstücke' ? flTab : ab === 'Planungsrecht' ? plTab : ab === 'Maß der Nutzung' ? istTab : ab === 'Bodenrichtwert' ? brwTab : ''}`).join('\n')}
<h2>Lesehinweise</h2>
<div class="box"><p><strong>Einheiten:</strong> Hochwasser (HLNUG) und Starkregen (BKG) stammen aus verschiedenen Modellen mit eigenen Klassengrenzen. Beide liefern Wassertiefen in Zentimetern; die HLNUG-Klassen sind 1–50 / 51–100 / 101–200 / 201–400 / über 400 cm, die BKG-Klassen &lt; 10 / 10–30 / 30–50 / 50–100 / 100–200 / 200–400 / ≥ 400 cm. Lärmwerte sind A-bewertete Pegel in dB(A).</p>
<p><strong>„${KE}“</strong> heißt: Der Dienst liefert an dieser Stelle keinen Wert. Daraus folgt keine Aussage über eine fehlende Gefährdung. Die Lärmkartierung 2022 des HLNUG erfasst nur ausgewählte Straßen, Stadtbahnen, IED-Anlagen und den Flughafen Frankfurt; Hauptverkehrsstraßen in Ballungsräumen kartieren die Städte, Schienenwege des Bundes das Eisenbahn-Bundesamt.</p>
<p><strong>Hochwasser:</strong> Die Gefahrenkarten des HLNUG zeigen Überflutungshöhen nur innerhalb potenzieller Überschwemmungsgebiete der berechneten Gewässer. Kategorien 1 und 2 beschreiben Bereiche hinter Verwallungen oder Deichen.</p>
<p><strong>Nicht enthalten:</strong> Angaben, die nicht in den offenen Daten stehen, etwa Baujahr oder Eigentum.</p></div>
</main></body></html>`;
}

// ---------------------------------------------------------------- Selbstprüfung der Ausgabe
const VERBOTEN = [/gutachten/i, /verkehrswert/i, /hochwasserfrei/i, /sicher/i, /€|\beuro\b|\bEUR\b/i, /wohnfl/i];
// Ausnahme (REGELN.md): Euro nur im Bodenrichtwert, und nur in der Form „123 EUR/m²“; Spalteneinheit „EUR/m² Grundstücksfläche“ nur in diesen Zeilen
function pruefeText(s) {
  let fehler = [];
  let t = s.replace(/<span class="brw">([^<]*)<\/span>/g, (m, v) => { if (!/^\d[\d.,]*$/.test(v.trim())) fehler.push('Bodenrichtwert-Format: ' + v); return ' '; });
  t = t.replace(/<td class="brwE">EUR\/m² Grundstücksfläche<\/td>/g, '<td></td>').replace(/<[^>]+>/g, ' ');
  return fehler.concat(VERBOTEN.filter((r) => r.test(t)).map(String));
}

// ---------------------------------------------------------------- Stichprobe
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32); }
async function zufallsAdressen(n, seed) {
  const r = rng(seed), out = [];
  // Hessen grob in EPSG:25832
  const [E0, N0, E1, N1] = [415000, 5475000, 590000, 5725000];
  for (let versuch = 0; out.length < n && versuch < n * 40; versuch++) {
    const x = E0 + r() * (E1 - E0), y = N0 + r() * (N1 - N0), h = 1500;
    const xml = await get(qs(Q.hako.url, { SERVICE: 'WFS', VERSION: '2.0.0', REQUEST: 'GetFeature', TYPENAMES: 'ms:hako', COUNT: '200',
      BBOX: `${x - h},${y - h},${x + h},${y + h},urn:ogc:def:crs:EPSG::25832`, SRSNAME: 'urn:ogc:def:crs:EPSG::25832' }));
    const hs = hakoParse(xml).filter((k) => k.strasse && k.nr);
    if (!hs.length) continue;
    const k = hs[Math.floor(r() * hs.length)];
    const a = `${k.strasse} ${k.nr}${k.zusatz}, ${k.gemeinde}`;
    if (!out.includes(a)) out.push(a);
  }
  return out;
}
async function stichprobe(n, seed) {
  console.log(`Stichprobe: ${n} zufällige Adressen aus den Hauskoordinaten Hessen (Seed ${seed})`);
  const adressen = await zufallsAdressen(n, seed);
  const akten = [];
  for (const ad of adressen) {
    process.stdout.write(`  ${ad} … `);
    const ak = await hausakte(ad).catch((e) => ({ adresse: ad, fehler: [e.message] }));
    akten.push(ak);
    console.log(ak.fehler?.length ? `Hinweise: ${ak.fehler.join(' | ')}` : 'ok');
  }
  const liste = akten.map((a) => zeilen({ fehler: [], ...a }));
  const zaehl = liste[0].map((z0, i) => ({ abschnitt: z0.abschnitt, feld: z0.feld, gefuellt: liste.filter((Z) => Z[i].gefuellt).length, fehler: liste.filter((Z) => Z[i].fehler).length }));
  const sr10 = (k) => akten.filter((a) => a.starkregen?.bkg?.[k]?.max >= 10).length;
  const md = [`# Stichprobe Hausakte Hessen`, ``, `Seed ${seed}, ${new Date().toISOString()}, ${adressen.length} Adressen:`, ``, ...adressen.map((a, i) => `${i + 1}. ${a}`), ``,
    `| Abschnitt | Zeile der Akte | gefüllt (von ${adressen.length}) | davon Abruf fehlgeschlagen |`, `|---|---|---:|---:|`, ...zaehl.map((z) => `| ${z.abschnitt} | ${z.feld} | ${z.gefuellt} | ${z.fehler} |`), ``,
    `„Gefüllt“ heißt: Der Dienst liefert einen Wert. Beim BKG-Starkregen zählt auch ein Modellwert unter 10 cm (die Karte zeigt ihn nicht farbig); mit Maximum ≥ 10 cm: außergewöhnlich ${sr10('agw')} von ${adressen.length}, extrem ${sr10('extrem')} von ${adressen.length}.`,
    `Auswahl: zufälliger Punkt in Hessen, daraus zufällige Hauskoordinate (max. 200) im 3-km-Quadrat; Gegenden mit dichter Bebauung sind dadurch nicht anteilig gewichtet.`, ``].join('\n');
  const wv = pruefeText(md); if (wv.length) { console.error('stichprobe.md enthält unzulässige Wörter, wird nicht geschrieben:', wv); process.exit(2); }
  await writeFile(join(HERE, 'stichprobe.md'), md);
  await writeFile(join(HERE, 'stichprobe.json'), JSON.stringify(akten, (k, v) => (k === 'geom' ? undefined : v), 1));
  console.log('\n' + md);
}

// ---------------------------------------------------------------- main
const argv = (() => { const a = process.argv.slice(2), out = []; for (let i = 0; i < a.length; i++) { if (['--grz', '--gfz', '--geschosse'].includes(a[i])) { i++; continue; } if (['--ohne-solar', '--ohne-ocr'].includes(a[i])) continue; out.push(a[i]); } return out; })();
if (argv[0] === '--stichprobe') {
  const n = Number(argv[1] || 10), si = argv.indexOf('--seed');
  await stichprobe(n, si > 0 ? Number(argv[si + 1]) : Date.now() % 100000);
} else {
  const adresse = argv.join(' ').trim() || DEFAULT_ADRESSE;
  console.log(`Hausakte für ${adresse}`);
  const a = await hausakte(adresse);
  const out = html(a);
  const v = pruefeText(out);
  if (v.length) { console.error('Ausgabe enthält unzulässige Wörter, hausakte.html wird nicht geschrieben:', v); process.exit(2); }
  await writeFile(join(HERE, 'hausakte.html'), out);
  for (const z of zeilen(a)) console.log(`${z.gefuellt ? '●' : '○'} ${z.abschnitt} – ${z.feld}: ${z.wert}${z.gefuellt && z.einheit !== '–' ? ' ' + z.einheit : ''}`);
  if (a.fehler.length) console.log('Hinweise:', a.fehler.join(' | '));
  console.log(`\ngeschrieben: ${join(HERE, 'hausakte.html')}`);
}
