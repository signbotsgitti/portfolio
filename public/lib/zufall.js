// Portfolio – Erfolgsquote: viele Verläufe mit zufällig schwankenden Jahresrenditen. Rein (ohne DOM), getestet.
// Jeder Verlauf ist dieselbe Monatsrechnung wie im Plan (lib/rechnung.js), nur mit ausgewürfelten Jahresrenditen
// je Assetklasse und, falls eine Inflation eingestellt ist, ausgewürfelter Inflation. Die Würfel sind fest
// vorgegeben (gleiche Eingaben, gleiches Ergebnis auf jedem Gerät).
import { rechne, simuliere, renditeKlasse, alsV2, monatIso, SCHLUESSEL } from "./rechnung.js";
import { ergebnis } from "./stand.js";

/** Schwankung der Jahresrendite je Klasse (Standardabweichung in Prozentpunkten), wenn im Plan nichts anderes steht. */
export const SCHWANKUNG = { aktien: 15, anleihen: 5, geldmarkt: 1, gold: 15, immobilien: 8, sonstiges: 8, konten: 0 };
export const KORRELATION = 0.5;          // so stark laufen die schwankenden Klassen gemeinsam
export const INFLATION_SCHWANKUNG = 1.2; // Prozentpunkte um die eingestellte Inflation; ohne Inflation im Plan auch keine Schwankung
export const INFLATION_GRENZEN = [-3, 15];
export const LAEUFE = 2000;
export const SAAT = 20261208;
const REIHE = ["aktien", "anleihen", "geldmarkt", "gold", "immobilien", "sonstiges", "konten"];
const nr = (klasse) => REIHE.indexOf(SCHLUESSEL[klasse] ?? "sonstiges");

/** Kleiner, fest reproduzierbarer Zufallsgenerator (mulberry32): Zahlen in [0, 1). */
export function mulberry32(a) {
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** Standardnormalverteilte Zahlen (Box-Muller), je zwei aus einem Paar. */
export function normalQuelle(rnd) {
  let rest = null;
  return () => {
    if (rest !== null) { const z = rest; rest = null; return z; }
    const u1 = 1 - rnd(), u2 = rnd();
    const r = Math.sqrt(-2 * Math.log(u1)), w = 2 * Math.PI * u2;
    rest = r * Math.sin(w);
    return r * Math.cos(w);
  };
}

/** Schwankung einer Klasse als Bruchteil (0.15); ohne eigenen Wert gilt die Vorgabe. */
export function schwankungKlasse(plan, klasse) {
  const k = SCHLUESSEL[klasse] ?? "sonstiges";
  const v = plan.schwankungen?.[k];
  return (v === undefined || v === null ? SCHWANKUNG[k] : v) / 100;
}

/** Jahresfaktor einer Klasse: lognormal, im Mittel 1 + mu, Standardabweichung sigma. Ohne Schwankung genau 1 + mu. */
export function jahresfaktor(mu, sigma, z) {
  if (!(sigma > 0)) return 1 + mu;
  const s2 = Math.log(1 + (sigma * sigma) / ((1 + mu) * (1 + mu)));
  return Math.exp(Math.log(1 + mu) - s2 / 2 + Math.sqrt(s2) * z);
}

const quantil = (sortiert, p) => sortiert[Math.min(sortiert.length - 1, Math.max(0, Math.round(p * (sortiert.length - 1))))];

/**
 * Rechnet die Verläufe. Ergebnis:
 *   laeufe,
 *   quote        Anteil der Verläufe, in denen das Vermögen (nach Schulden und Fehlbetrag) nie aufgebraucht ist,
 *   ohneLuecke   davon ganz ohne Lücke (das flüssige Vermögen deckt jeden Monat),
 *   mitLuecke    mit Lücke, die überbrückt und wieder ausgeglichen wird; aufgebraucht = 1 − quote,
 *   lueckeJedesZehnte  Monat ("JJJJ-MM"), ab dem in jedem zehnten Verlauf eine Lücke besteht (null, wenn seltener),
 *   band (nur mitBahn): je Jahreszeile wie in rechne().jahre das 10., 50. und 90. Perzentil des Vermögens nach Schulden,
 *        nominal und in heutiger Kaufkraft: { nominal: { p10, p50, p90 }, real: { p10, p50, p90 } }
 */
export function verlaeufe(stand, { anzahl = LAEUFE, saat = SAAT, mitBahn = true, r = null, roh = false, konstant = null } = {}) {
  r = r ?? rechne(stand);
  const plan = r.plan, B = r.basis;
  const liq = B.namen.map((n) => ({ mu: renditeKlasse(plan, n), sigma: schwankungKlasse(plan, n), z: nr(n) }));
  // Objekte schwanken mit ihrer Klasse; eine fest vereinbarte Auszahlung schwankt nicht
  const obj = B.obj.map((o, j) => (o.fest !== null ? { fest: B.omf[j] } : { mu: renditeKlasse(plan, o.klasse), sigma: schwankungKlasse(plan, o.klasse), z: nr(o.klasse) }));
  const infl = plan.inflation ?? 0, mitInflation = infl !== 0;
  const gemeinsam = Math.sqrt(KORRELATION), eigen = Math.sqrt(1 - KORRELATION);
  const nJahre = r.jahre.length - 1;
  const nominal = mitBahn ? Array.from({ length: nJahre }, () => new Float64Array(anzahl)) : null;
  const real = mitBahn ? Array.from({ length: nJahre }, () => new Float64Array(anzahl)) : null;
  const luecke = new Array(anzahl);
  let ohne = 0, pleite = 0;
  const z = new Float64Array(REIHE.length), antwort = { mf: new Array(liq.length), omf: new Array(obj.length), mInfl: 1 };
  const saatQuelle = mulberry32(saat);

  for (let l = 0; l < anzahl; l++) {
    const normal = normalQuelle(mulberry32(Math.floor(saatQuelle() * 4294967296)));
    // je Kalenderjahr neun Würfe in fester Folge: Markt, die sieben Klassen, Inflation
    const zufall = () => {
      const markt = normal();
      for (let k = 0; k < REIHE.length; k++) z[k] = gemeinsam * markt + eigen * normal();
      const zi = normal();
      for (let i = 0; i < liq.length; i++) antwort.mf[i] = Math.pow(jahresfaktor(liq[i].mu, liq[i].sigma, z[liq[i].z]), 1 / 12);
      for (let j = 0; j < obj.length; j++) antwort.omf[j] = obj[j].fest !== undefined ? obj[j].fest : Math.pow(jahresfaktor(obj[j].mu, obj[j].sigma, z[obj[j].z]), 1 / 12);
      antwort.mInfl = mitInflation ? Math.pow(1 + Math.min(INFLATION_GRENZEN[1], Math.max(INFLATION_GRENZEN[0], infl + INFLATION_SCHWANKUNG * zi)) / 100, 1 / 12) : 1;
      return antwort;
    };
    const bahn = mitBahn ? (zeile, netto, preis) => { nominal[zeile][l] = netto; real[zeile][l] = netto / preis; } : null;
    const sim = simuliere(B, { aufzeichnen: false, zufall, bahn, konstant });
    luecke[l] = sim.lueckeAb === null ? Infinity : sim.lueckeAb;
    if (sim.lueckeAb === null) ohne += 1;
    if (sim.aufgebrauchtAb !== null) pleite += 1;
  }

  const sortiert = [...luecke].sort((a, b) => a - b);
  const zehntes = sortiert[Math.max(0, Math.ceil(0.1 * anzahl) - 1)];
  const aus = {
    laeufe: anzahl, quote: anzahl > 0 ? (anzahl - pleite) / anzahl : null, ohneLuecke: anzahl > 0 ? ohne / anzahl : null,
    mitLuecke: anzahl > 0 ? (anzahl - pleite - ohne) / anzahl : null, aufgebraucht: anzahl > 0 ? pleite / anzahl : null,
    lueckeJedesZehnte: Number.isFinite(zehntes) ? monatIso(B.h + zehntes) : null, band: null,
  };
  if (roh) aus.luecke = luecke.map((x) => (x === Infinity ? null : x)); // je Verlauf, nur für Prüfungen
  if (mitBahn) {
    const heute = r.jahre[0][1] - r.jahre[0][7];
    const perzentile = (matrix) => {
      const p = { p10: [heute], p50: [heute], p90: [heute] };
      for (const zeile of matrix) { const s = Float64Array.from(zeile).sort(); p.p10.push(quantil(s, 0.1)); p.p50.push(quantil(s, 0.5)); p.p90.push(quantil(s, 0.9)); }
      return p;
    };
    aus.band = { nominal: perzentile(nominal), real: perzentile(real) };
  }
  return aus;
}

const MEMO = new WeakMap(), MEMO_WWW = new WeakMap();
/** Erfolgsquote und Band zum Datenstand (einmal gerechnet, dann gemerkt). */
export function erfolg(stand) {
  let e = MEMO.get(stand);
  if (!e) { e = verlaeufe(stand, { r: ergebnis(stand) }); MEMO.set(stand, e); }
  return e;
}

/** Kürzel der Klassen, deren erreichte Rendite als Fall taugt (flüssig und messbar). */
const ERREICHBAR = ["aktien", "anleihen", "geldmarkt", "gold", "sonstiges", "konten"];
/**
 * Erreichte Renditen aus der Messung als Prozent pro Jahr je Klasse (nur Klassen mit Jahreswert, also ab 180 Tagen);
 * null, solange es keinen gibt.
 */
export function erreichteRenditen(messung) {
  const aus = {};
  for (const k of ERREICHBAR) { const v = messung?.klassen?.[k]?.proJahr; if (v !== null && v !== undefined && Number.isFinite(v)) aus[k] = Math.round(v * 1000) / 10; }
  return Object.keys(aus).length ? aus : null;
}

/**
 * Die Fälle der Was-wäre-wenn-Tabelle: Name und geänderter Plan. erreicht (aus erreichteRenditen): dazu der Fall
 * „Renditen wie erreicht“, in dem die gemessenen Klassen mit ihrer erreichten Rendite weiterlaufen.
 */
export function faelle(plan, erreicht = null) {
  const kopie = () => JSON.parse(JSON.stringify(plan));
  const bedarf = (f) => { const p = kopie(); for (const ph of p.phasen ?? []) ph.betrag *= f; return p; };
  // Rendite aller Klassen außer den Konten um d Prozentpunkte verschieben
  const rendite = (d) => {
    const p = kopie(), konten = p.renditen?.konten ?? p.renditeAllgemein;
    p.renditen = { ...(p.renditen ?? {}) };
    for (const k of Object.keys(p.renditen)) if (p.renditen[k] !== null && p.renditen[k] !== undefined) p.renditen[k] += d;
    p.renditeAllgemein += d; p.renditen.konten = konten;
    return p;
  };
  const inflation = (d) => { const p = kopie(); p.inflation = (p.inflation ?? 0) + d; return p; };
  return [
    { id: "bedarf+", name: "Leben +10 %", plan: bedarf(1.1) }, { id: "bedarf-", name: "Leben −10 %", plan: bedarf(0.9) },
    { id: "rendite-", name: "Rendite −1 Punkt", plan: rendite(-1) }, { id: "rendite+", name: "Rendite +1 Punkt", plan: rendite(1) },
    { id: "inflation+", name: "Inflation +1 Punkt", plan: inflation(1) },
    ...(erreicht ? [{ id: "erreicht", name: "Renditen wie erreicht", plan: { ...kopie(), renditen: { ...(plan.renditen ?? {}), ...erreicht } } }] : []),
  ];
}

/**
 * Größter gleichbleibender Betrag zum Leben (heutige Kaufkraft, im Monat), bei dem das Vermögen in mindestens „ziel“
 * der Verläufe nicht aufgebraucht wird. Gleiche Würfel für jeden Versuch, deshalb fällt die Quote mit dem Betrag.
 * Ergebnis: { betrag (auf 10 € abgerundet), ziel, laeufe, erreichbar (false: selbst mit 0 € nicht) }.
 * weiter(): zwischen den Versuchen aufgerufen; liefert es false, bricht die Suche ab (Ergebnis null).
 */
export async function sichereEntnahme(stand, { r = null, ziel = 0.9, anzahl = 1000, schritte = 11, weiter = async () => true } = {}) {
  r = r ?? rechne(stand);
  const quote = (betrag) => verlaeufe(stand, { r, anzahl, mitBahn: false, konstant: betrag }).quote;
  if (quote(0) < ziel) return { betrag: 0, ziel, laeufe: anzahl, erreichbar: false };
  let lo = 0, hi = Math.max(2000, 2 * (r.nachhaltigMonat ?? 0) + 2000);
  for (let n = 0; n < 6; n++) { if (!(await weiter())) return null; if (quote(hi) < ziel) break; lo = hi; hi *= 2; }
  for (let n = 0; n < schritte; n++) {
    if (!(await weiter())) return null;
    const mitte = (lo + hi) / 2;
    if (quote(mitte) >= ziel) lo = mitte; else hi = mitte;
  }
  return { betrag: Math.floor(lo / 10) * 10, ziel, laeufe: anzahl, erreichbar: true };
}

// je Fall auch die Aufteilung der Verläufe: ohne Lücke, mit zeitweiser Lücke, aufgebraucht (zusammen 1)
const zeile = (id, name, r, e) => ({ id, name, lueckeAb: r.lueckeAb, aufgebrauchtAb: r.aufgebrauchtAb, nachhaltig: r.nachhaltigMonat, quote: e.quote, ohneLuecke: e.ohneLuecke, mitLuecke: e.mitLuecke, aufgebraucht: e.aufgebraucht });
const fallZeile = (stand, f) => { const s = { ...stand, plan: f.plan }, r = rechne(s); return zeile(f.id, f.name, r, verlaeufe(s, { mitBahn: false, r })); };

/** Was wäre, wenn: je Fall Reichweite, dauerhaft möglicher Bedarf und Erfolgsquote; die erste Zeile ist der Plan selbst. */
export function wasWaereWenn(stand) {
  let t = MEMO_WWW.get(stand);
  if (t) return t;
  t = [zeile("plan", "Plan", ergebnis(stand), erfolg(stand)), ...faelle(alsV2(stand.plan, stand.heute), erreichteRenditen(ergebnis(stand).messung)).map((f) => fallZeile(stand, f))];
  MEMO_WWW.set(stand, t);
  return t;
}

/**
 * Dasselbe in Schritten mit Pausen dazwischen: melde("erfolg", …) sobald die Verläufe fertig sind, danach
 * melde("tabelle", …). Bricht ab, sobald aktuell() falsch wird (ein neuerer Auftrag ist da).
 */
export async function rechneSchrittweise(stand, melde, aktuell = () => true, pause = () => new Promise((fertig) => setTimeout(fertig, 0))) {
  const r = rechne(stand), e = verlaeufe(stand, { r });
  if (!aktuell()) return;
  melde("erfolg", e);
  const t = [zeile("plan", "Plan", r, e)];
  for (const f of faelle(r.plan, erreichteRenditen(r.messung))) {
    await pause();
    if (!aktuell()) return;
    t.push(fallZeile(stand, f));
  }
  if (aktuell()) melde("tabelle", t);
}
/** Danach, ebenfalls in Schritten: melde("sicher", …) mit der Entnahme, die in 9 von 10 Verläufen hält. */
export async function sicherSchrittweise(stand, melde, aktuell = () => true, pause = () => new Promise((fertig) => setTimeout(fertig, 0))) {
  const sicher = await sichereEntnahme(stand, { weiter: async () => { await pause(); return aktuell(); } });
  if (sicher && aktuell()) melde("sicher", sicher);
}
