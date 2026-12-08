// Portfolio – Lücken schließen und Vorschläge rechnen. Rein (ohne DOM), getestet.
// Eine Lücke entsteht, wenn das flüssige Vermögen den Bedarf nicht deckt, obwohl noch Werte da sind. Vier Wege
// schließen sie: einen geplanten Verkauf vorziehen, ein anderes Objekt verkaufen, überbrücken, den Bedarf senken.
// Die Vorschläge kombinieren diese Wege zu ganzen Plänen und ordnen sie nach der Erfolgsquote.
// Es sind Rechenvorschläge zu Zeitpunkten im eigenen Plan, keine Empfehlung für bestimmte Anlagen.
import { rechne, vorbereite, simuliere, monatNr, UEBERBRUECKUNG } from "./rechnung.js";
import { zeigeMonat } from "./plan.js";
import { eur, ergebnis } from "./stand.js";
import { verlaeufe, LAEUFE } from "./zufall.js";

const kopie = (p) => JSON.parse(JSON.stringify(p));
const NBSP = " ";
const satz = (n) => new Intl.NumberFormat("de-DE", { maximumFractionDigits: 2 }).format(n);

/** Schnelle Probe eines Plans: Beginn der ersten Lücke (Monate ab heute, null: keine), aufgebraucht, Vermögen nach Schulden am Ende. */
export function probe(stand, plan) {
  let ende = 0;
  const { B } = vorbereite(stand, plan);
  const sim = simuliere(B, { aufzeichnen: false, bahn: (zeile, netto) => { ende = netto; } });
  return { lueckeAb: sim.lueckeAb, aufgebrauchtAb: sim.aufgebrauchtAb, fehlMax: sim.fehlMax, ende };
}

/** Hochrechnung eines Plans ohne das Drumherum von rechne(): nur was die Suche braucht. */
function kurz(stand, plan) {
  const { B } = vorbereite(stand, plan), sim = simuliere(B);
  return { plan, luecken: sim.luecken, objekte: B.obj, aufgebrauchtAb: sim.aufgebrauchtAb, jahre: sim.jahre };
}

/** Bedarf, der im Monat gilt (heutige Kaufkraft). */
function bedarfIm(plan, monat) {
  const m = monatNr(monat);
  let b = 0, bisher = -Infinity;
  for (const ph of plan.phasen ?? []) { const ab = ph.ab === null || ph.ab === undefined ? -Infinity : monatNr(ph.ab); if (ab <= m && ab >= bisher) { b = ph.betrag; bisher = ab; } }
  return b;
}
/** Plan mit gesenktem Bedarf ab einem Monat: dort beginnt eine neue Zeile, spätere Zeilen werden höchstens so hoch. */
function mitBedarf(plan, monat, betrag) {
  const p = kopie(plan), m = monatNr(monat), alt = p.phasen ?? [];
  const vor = alt.filter((ph) => ph.ab === null || ph.ab === undefined || monatNr(ph.ab) < m), nach = alt.filter((ph) => ph.ab !== null && ph.ab !== undefined && monatNr(ph.ab) > m);
  p.phasen = [...vor, { ab: monat, betrag }, ...nach.map((ph) => ({ ...ph, betrag: Math.min(ph.betrag, betrag) }))];
  return p;
}

const WEGE = new WeakMap();
/**
 * Die Wege, die erste Lücke des Plans zu schließen. Ergebnis null (keine Lücke) oder
 * { luecke, wege: [{ art, titel, plan, lueckeAb, aufgebrauchtAb, ende, … }] }: je Weg der geänderte Plan und was er bewirkt.
 * art: vorziehen | verkaufen | ueberbruecken | senken.
 */
export function wegeFuerLuecke(stand, r = null) {
  const gemerkt = r === null || r === undefined;
  if (gemerkt && WEGE.has(stand)) return WEGE.get(stand);
  const aus = wege(stand, r ?? ergebnis(stand));
  if (gemerkt) WEGE.set(stand, aus);
  return aus;
}
function wege(stand, r) {
  const L = r.luecken[0];
  if (!L) return null;
  const plan = r.plan, von = L.von, liste = [];
  for (const o of r.objekte) {
    if (o.id === null || o.art === "auszahlung") continue; // eine Auszahlung lässt sich nicht vorziehen
    const geplant = o.monat !== null;
    if (geplant && o.monat <= von) continue;
    const p = kopie(plan);
    p.werte.find((w) => w.id === o.id).verkauf = von;
    liste.push({ art: geplant ? "vorziehen" : "verkaufen", id: o.id, name: o.name, monat: von, plan: p, ...probe(stand, p),
      titel: geplant ? `Verkauf ${o.name} auf ${zeigeMonat(von)} vorziehen (geplant ${zeigeMonat(o.monat)})` : `${o.name} im ${zeigeMonat(von)} verkaufen` });
  }
  liste.push({ art: "ueberbruecken", plan: { ...kopie(plan), lueckenOk: true }, ...probe(stand, plan),
    titel: `Überbrücken mit einem Kredit zu ${satz(plan.ueberbrueckung ?? UEBERBRUECKUNG)}${NBSP}% Zins, bis wieder Geld zufließt` });
  // Bedarf senken: der höchste Bedarf ab Beginn der Lücke, mit dem keine Lücke mehr entsteht
  const jetzt = bedarfIm(plan, von);
  if (jetzt > 0 && probe(stand, mitBedarf(plan, von, 0)).lueckeAb === null) {
    let lo = 0, hi = jetzt;
    for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (probe(stand, mitBedarf(plan, von, mid)).lueckeAb === null) lo = mid; else hi = mid; }
    const betrag = Math.floor(lo / 10) * 10, p = mitBedarf(plan, von, betrag);
    if (betrag < jetzt) liste.push({ art: "senken", monat: von, betrag, bisher: jetzt, plan: p, ...probe(stand, p), titel: `Bedarf ab ${zeigeMonat(von)} auf ${eur(betrag)} im Monat senken (bisher ${eur(jetzt)})` });
  }
  return { luecke: L, wege: liste };
}

/**
 * Die Pläne, die als Vorschlag in Frage kommen (ohne Erfolgsquote, schnell). Ergebnis [] ohne Lücke, sonst
 * [{ art, schritte, plan, lueckenlos, ende, bedarf? }] (ende: Vermögen nach Schulden am Ende der Rechnung, in heutiger Kaufkraft):
 * - bruecke: der Plan wie er ist, die Lücken werden überbrückt (entfällt, wenn das Vermögen damit aufgebraucht wäre);
 * - verkauf: Pläne ohne Lücke, die entstehen, wenn Verkäufe vorgezogen oder weitere Objekte verkauft werden;
 * - bedarf: nur wenn kein Verkauf die Lücken schließt – so viel verkaufen wie möglich und den Bedarf senken (bedarf: neuer Betrag im Monat).
 */
export function kandidaten(stand, r0 = rechne(stand)) {
  if (!r0.luecken.length) return [];
  const real = (r) => { const z = r.jahre[r.jahre.length - 1]; return (z[1] - z[7]) / z[8]; };
  const fertig = new Map();
  const schluessel = (p) => JSON.stringify([(p.werte ?? []).map((w) => [w.id, w.verkauf ?? null]), p.phasen]);
  const besser = (a, b) => (a.lueckeAb === null) !== (b.lueckeAb === null) ? a.lueckeAb === null : a.lueckeAb !== b.lueckeAb ? (a.lueckeAb ?? Infinity) > (b.lueckeAb ?? Infinity) : a.ende > b.ende;
  const istVerkauf = (x) => x.art === "vorziehen" || x.art === "verkaufen";
  // Schritt für Schritt die jeweils erste Lücke schließen: mit dem besten Verkauf, erst wenn keiner mehr geht mit weniger Bedarf
  const weiter = (plan, schritte, tiefe, bedarf) => {
    const r = kurz(stand, plan);
    if (!r.luecken.length) {
      if (r.aufgebrauchtAb === null && !fertig.has(schluessel(plan))) fertig.set(schluessel(plan), { art: bedarf === null ? "verkauf" : "bedarf", plan, schritte, lueckenlos: true, ende: real(r), ...(bedarf === null ? {} : { bedarf }) });
      return;
    }
    if (tiefe >= 8 || bedarf !== null) return;
    const w = wege(stand, r).wege;
    let zug = null;
    for (const x of w) if (istVerkauf(x) && (zug === null || besser(x, zug))) zug = x;
    zug ??= w.find((x) => x.art === "senken") ?? null;
    if (zug !== null) weiter(zug.plan, [...schritte, zug.titel], tiefe + 1, zug.art === "senken" ? zug.betrag : null);
  };
  const erste = wege(stand, r0).wege;
  for (const w of erste) if (istVerkauf(w)) weiter(w.plan, [w.titel], 1, null);
  let liste = [...fertig.values()].filter((k) => k.art === "verkauf");
  if (!liste.length) { // der Bedarf lässt sich nicht halten
    for (const w of erste) if (w.art === "senken") weiter(w.plan, [w.titel], 1, w.betrag);
    liste = [...fertig.values()];
  }
  const bruecke = erste.find((w) => w.art === "ueberbruecken");
  return [...(r0.aufgebrauchtAb ? [] : [{ art: "bruecke", plan: bruecke.plan, schritte: [bruecke.titel], lueckenlos: false, ende: real(r0) }]),
    ...liste.sort((a, b) => (b.bedarf ?? Infinity) - (a.bedarf ?? Infinity) || b.ende - a.ende).slice(0, 4)];
}

// Pläne, die den Bedarf halten, nach der Erfolgsquote; danach die mit gesenktem Bedarf, der höchste Bedarf zuerst
const ordne = (liste, hoechstens) => [...liste].sort((a, b) => (a.art === "bedarf") - (b.art === "bedarf") || (a.art === "bedarf" ? b.bedarf - a.bedarf : 0) || b.quote - a.quote || b.ohneLuecke - a.ohneLuecke || b.ende - a.ende).slice(0, hoechstens);
const mitQuote = (stand, k, laeufe) => { const e = verlaeufe({ ...stand, plan: k.plan }, { anzahl: laeufe, mitBahn: false }); return { ...k, quote: e.quote, ohneLuecke: e.ohneLuecke }; };

/**
 * Vorschläge zum Plan mit Lücke, geordnet nach der Erfolgsquote, dann nach dem Anteil der Verläufe ohne Lücke.
 * Ergebnis { ohneLuecke (der Plan hat keine Lücke: dann ist die Liste leer), liste: [{ art, schritte, plan, lueckenlos, ende, quote, ohneLuecke }] }.
 */
export function vorschlaege(stand, { laeufe = LAEUFE, hoechstens = 3 } = {}) {
  const k = kandidaten(stand);
  return { ohneLuecke: k.length === 0, liste: ordne(k.map((x) => mitQuote(stand, x, laeufe)), hoechstens) };
}
/** Dasselbe in Schritten mit Pausen (für den Rechner im Hintergrund): melde("vorschlaege", …) am Ende; bricht ab, sobald aktuell() falsch wird. */
export async function vorschlaegeSchrittweise(stand, melde, aktuell = () => true, pause = () => new Promise((fertig) => setTimeout(fertig, 0)), { laeufe = LAEUFE, hoechstens = 3 } = {}) {
  const k = kandidaten(stand), liste = [];
  for (const x of k) {
    await pause();
    if (!aktuell()) return;
    liste.push(mitQuote(stand, x, laeufe));
  }
  if (aktuell()) melde("vorschlaege", { ohneLuecke: k.length === 0, liste: ordne(liste, hoechstens) });
}
