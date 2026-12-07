#!/usr/bin/env node
// Hausakte Hessen – holt offene Daten zu einer Adresse und schreibt hausakte.html.
// Node >= 20, keine zusätzlichen Pakete.
//
//   node hausakte.mjs "Römerberg 23, 60311 Frankfurt am Main"
//   node hausakte.mjs --stichprobe 10 [--seed 2026]
//
// Ablauf: Adresspunkt (Hauskoordinaten Hessen) -> Gebäude + Flurstücke (ALKIS vereinfacht)
// -> am Gebäude: Hochwasser HQ100/HQextrem (HLNUG), Starkregen (BKG),
//    Umgebungslärm 2022 (HLNUG), Solar-Kataster Hessen (LEA; NICHT offen lizenziert, auf ausdrücklichen
//    Wunsch abgefragt; abschalten mit --ohne-solar).

import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const DEFAULT_ADRESSE = 'Römerberg 23, 60311 Frankfurt am Main';
const KE = 'kein Eintrag';

const MIT_SOLAR = !process.argv.includes('--ohne-solar');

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
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return await r.text();
    } catch (e) {
      last = e;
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
  out.forEach((f) => delete f.geom);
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
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const row = JSON.parse(await r.text()).row?.[0];
      if (!row) throw new Error('Antwort ohne Daten');
      const num = (v) => (v == null || Number(v) <= -96 ? null : Number(v));
      if (num(row.flaeche2d_0) == null) return { status: `Dienst meldet Code ${row.flaeche2d_0}` };
      return { global: num(row.global), neigung: num(row.neigung), exposition: num(row.exposition), modulflaeche: num(row.modulf_0),
        strom: num(row.strom), eignung: row.eignung || null, flaechentyp: row.flaechentyp || null, flaeche2d: num(row.flaeche2d_0) };
    } catch (e) { last = e; await new Promise((res) => setTimeout(res, 1000 * (i + 1))); }
  }
  throw last;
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
  akte.pruefpunkte = pts.length;
  return akte;
}

// ---------------------------------------------------------------- Zeilen der Akte (Text + gefüllt?)
const de = (n, d = 0) => Number(n).toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
function zeilen(a) {
  const Z = [];
  const z = (abschnitt, feld, wert, einheit, quelle, hinweis = '') => Z.push({ abschnitt, feld, wert: wert ?? (fehlt(abschnitt === 'Flurstücke' ? 'Flurstücke' : abschnitt) ? `${KE} (Abruf fehlgeschlagen)` : KE), fehler: wert == null && fehlt(abschnitt), gefuellt: wert != null && wert !== '', einheit: wert != null && wert !== '' ? einheit : '–', quelle, hinweis });
  const fehlt = (ab) => (a.fehler || []).some((f) => f.startsWith(ab + ':'));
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
  const t = (z) => `<tr class="${z.gefuellt ? '' : 'leer'}"><th scope="row">${esc(z.feld)}</th><td class="w">${esc(z.wert)}${z.hinweis ? `<div class="h">${esc(z.hinweis)}</div>` : ''}</td><td>${esc(z.einheit)}</td><td>${quelleHtml(z.quelle)}</td><td>${lizenzHtml(z.quelle)}</td></tr>`;
  const flTab = fl.length ? `<table class="fl"><caption>Alle Flurstücke, die das Gebäude berühren</caption><thead><tr><th>Flurstückskennzeichen</th><th>Gemarkung</th><th>Flur</th><th>Flurstück</th><th>amtl. Fläche [m²]</th><th>Überdeckung durch Gebäude [m²]</th><th>Beziehung</th><th>Lagebezeichnung</th><th>Aktualität</th></tr></thead><tbody>${fl.map((f) => `<tr><td>${esc(f.kennz)}</td><td>${esc(f.gemarkung)}</td><td>${esc(f.flur)}</td><td>${esc(f.zaehler)}${f.nenner ? '/' + esc(f.nenner) : ''}</td><td class="n">${de(f.flaeche)}</td><td class="n">${f.ueberdeckung ? de(f.ueberdeckung, 1) : '0'}</td><td>${esc(f.art)}</td><td>${esc(f.lage || KE)}</td><td>${esc(f.aktualit)}</td></tr>`).join('')}</tbody></table><p class="m">Quelle: ${quelleHtml(Q.alkis)} – Lizenz ${lizenzHtml(Q.alkis)}. Überdeckung: ${esc(Q.rechnung.name)}, Rasterweite ${de(a.flurstuecke.raster, 2)} m, Einheit m².</p>` : '';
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
<p class="m">Zusammengestellt aus offenen Daten des Landes Hessen und des Bundes${MIT_SOLAR ? '; Ausnahme: Abschnitt Solar (Solar-Kataster Hessen, keine offene Lizenz, auf Wunsch abgefragt)' : ''} · abgerufen ${esc(new Date(a.abgerufen).toLocaleString('de-DE', { timeZone: 'Europe/Berlin' }))} · Prüfpunkte am Gebäude: ${a.pruefpunkte ?? KE} (innen sowie 2 m außerhalb des Umrings).</p>
${a.mehrdeutig?.length ? `<div class="box">Mehrere Adresspunkte passen, verwendet wurde der erste: ${esc(a.mehrdeutig.join(' · '))}</div>` : ''}
${a.fehler.length ? `<div class="box">Nicht abrufbar: ${esc(a.fehler.join(' · '))}</div>` : ''}
${abschnitte.map((ab) => `<h2>${esc(ab)}${ab === 'Solar' ? ' – keine offene Lizenz' : ''}</h2><table><thead><tr><th>Merkmal</th><th>Wert</th><th>Einheit</th><th>Quelle</th><th>Lizenz</th></tr></thead><tbody>${Z.filter((z) => z.abschnitt === ab).map(t).join('')}</tbody></table>${ab === 'Flurstücke' ? flTab : ''}`).join('\n')}
<h2>Lesehinweise</h2>
<div class="box"><p><strong>Einheiten:</strong> Hochwasser (HLNUG) und Starkregen (BKG) stammen aus verschiedenen Modellen mit eigenen Klassengrenzen. Beide liefern Wassertiefen in Zentimetern; die HLNUG-Klassen sind 1–50 / 51–100 / 101–200 / 201–400 / über 400 cm, die BKG-Klassen &lt; 10 / 10–30 / 30–50 / 50–100 / 100–200 / 200–400 / ≥ 400 cm. Lärmwerte sind A-bewertete Pegel in dB(A).</p>
<p><strong>„${KE}“</strong> heißt: Der Dienst liefert an dieser Stelle keinen Wert. Daraus folgt keine Aussage über eine fehlende Gefährdung. Die Lärmkartierung 2022 des HLNUG erfasst nur ausgewählte Straßen, Stadtbahnen, IED-Anlagen und den Flughafen Frankfurt; Hauptverkehrsstraßen in Ballungsräumen kartieren die Städte, Schienenwege des Bundes das Eisenbahn-Bundesamt.</p>
<p><strong>Hochwasser:</strong> Die Gefahrenkarten des HLNUG zeigen Überflutungshöhen nur innerhalb potenzieller Überschwemmungsgebiete der berechneten Gewässer. Kategorien 1 und 2 beschreiben Bereiche hinter Verwallungen oder Deichen.</p>
<p><strong>Nicht enthalten:</strong> Angaben, die nicht in den offenen Daten stehen, etwa Baujahr oder Eigentum.</p></div>
</main></body></html>`;
}

// ---------------------------------------------------------------- Selbstprüfung der Ausgabe
const VERBOTEN = [/gutachten/i, /verkehrswert/i, /hochwasserfrei/i, /sicher/i, /€|\beuro\b|\bEUR\b/i, /wohnfl/i];
function pruefeText(s) { const t = s.replace(/<[^>]+>/g, ' '); return VERBOTEN.filter((r) => r.test(t)).map(String); }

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
  const wv = pruefeText(md); if (wv.length) throw new Error('stichprobe.md enthält unzulässige Wörter: ' + wv);
  await writeFile(join(HERE, 'stichprobe.md'), md);
  await writeFile(join(HERE, 'stichprobe.json'), JSON.stringify(akten.map((a) => ({ ...a, gebaeude: a.gebaeude ? { ...a.gebaeude, geom: undefined } : a.gebaeude })), null, 1));
  console.log('\n' + md);
}

// ---------------------------------------------------------------- main
const argv = process.argv.slice(2).filter((x) => x !== '--ohne-solar');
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
