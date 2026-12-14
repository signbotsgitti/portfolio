// Portfolio – die Einstellungen (der „Plan“). Rein (ohne DOM), getestet.
// Der Plan liegt verschlüsselt im Fach „plan“ der Datenbank. Beim ersten Mal entsteht er aus dem, was das
// Surface-Programm mitschickt (stand.plan); danach gilt die Fassung der App. Seit Fassung 2 zählt der Plan in
// Monat und Jahr und führt Objekte (Immobilien, Auszahlungen) mit ihren Krediten und Mieten zusammen.
import { KLASSEN, KONTEN_KLASSE, ZIEL_KLASSEN, quellKlassen, alsV2, monatNr, monatIso, jahrVon, UEBERBRUECKUNG } from "./rechnung.js";

/**
 * Empfehlungen für die Annahmen (% pro Jahr, nominal, nach Kosten, vor Steuern) als Orientierung in den
 * Einstellungen. Angelehnt an veröffentlichte Langfrist-Erwartungen großer Häuser; Stand siehe „stand“.
 */
export const EMPFEHLUNG = {
  stand: "12/2026", renditeAllgemein: 5, inflation: 2.5, ueberbrueckung: UEBERBRUECKUNG,
  renditen: { aktien: 7, anleihen: 4, geldmarkt: 2.5, gold: 4, immobilien: 2.5, sonstiges: 0, konten: 0 },
};
export const MAX_ZIELE = 3;
export const MAX_STAENDE = 40;

export const RENDITE_FELDER = [
  ["aktien", "Aktien & Aktienfonds"], ["anleihen", "Anleihen"], ["geldmarkt", "Geldmarkt & Tagesgeld"], ["gold", "Gold & Rohstoffe"],
  ["immobilien", "Immobilien"], ["sonstiges", "Sonstiges"], ["konten", KONTEN_KLASSE],
];
const r2 = (n) => Math.round(n * 100) / 100;
const leer = (v) => v === null || v === undefined || String(v).trim() === "";
export const schluesselDepot = (d) => `depot:${d.nr}`;
export const schluesselKonto = (k) => `konto:${k.nr}`;

/** Erste Fassung der Einstellungen aus dem Datenstand des Surface-Programms. */
export function ausStand(stand) {
  const klassen = {};
  for (const d of stand.depots ?? []) for (const pos of d.positionen ?? []) if (pos.klasse && pos.klasse !== KLASSEN[0]) klassen[pos.isin] = pos.klasse;
  const heute = String(stand.heute).slice(0, 10);
  return ordne({ ...alsV2({ ...(stand.plan ?? {}), v: 1 }, heute), klassen, namen: {} }, heute);
}

/** Was im Fach „plan“ liegt -> Plan der App. Ältere Fassungen werden umgestellt (siehe alsV2). */
export function ausSpeicher(obj, heute) {
  if (!obj) return null;
  const plan = ordne(alsV2(obj.v2 ?? obj, heute), heute);
  // Der Handeintrag der Entnahmen (korrektur) gibt es nicht mehr: Die Entnahmen kommen geprüft aus dem Bank-Hub.
  if (plan && "korrektur" in plan) { const { korrektur, ...rest } = plan; return rest; } // eslint-disable-line no-unused-vars
  return plan;
}

// Einordnung in die Themen der Einstellungen (Haushalt, Einkünfte, Ausgaben, Versicherungen, Immobilien, Renten, …)
const VERSICHERUNG = /versicher|\blv\s*\d*\b|police|versorgungswerk|\bbu\b|\bpkv\b|\bkv\b|haftpflicht|pflege-?v|rechtsschutz|hausrat|riester|r(ü|ue)rup|basisrente/i;
const RENTE = /rente|pension|versorgungswerk|ruhegeld|ruhegehalt/i;
/** Stand der Einordnung, den die Einstellungen speichern. Ein Plan mit diesem Kennzeichen bleibt beim Laden, wie er ist. */
export const ORDNUNG = 3;
/**
 * Bringt einen Plan in die Form, die die Einstellungen pflegen (Kennzeichen ordnung):
 *  2  Themen: Eine Einnahme wird nach dem Namen Rente oder Einkunft, eine feste Ausgabe Versicherung oder Ausgabe. Was
 *     nach Versicherung klingt und zu einem Monat Geld bringt (eine künftige einmalige Einnahme oder ein Wert mit
 *     Verkaufsmonat), wird zur Auszahlung einer Versicherung. An der Hochrechnung ändert das nichts.
 *  3  Fixe Ausgaben und Geld zum Leben: Die festen Ausgaben kommen immer zum Betrag der Stufen dazu. Enthielt der Betrag
 *     sie bisher, wird er je Stufe um die festen Ausgaben gekürzt, die zu ihrem Beginn laufen (siehe rechnetUm).
 *     Die Wahl „Lücken überbrücken“ entfällt.
 */
export function ordne(plan, heute) {
  if (!plan || plan.ordnung === ORDNUNG) return plan;
  let p = plan.ordnung >= 2 ? plan : inThemen(plan, heute);
  if (rechnetUm(p)) {
    const jetzt = monatIso(monatNr(heute)), verkauf = new Map((p.werte ?? []).map((w) => [w.id, w.verkauf ?? null]));
    const laeuft = (a, monat) => (leer(a.bis) || a.bis >= monat) && (leer(a.objekt) || leer(verkauf.get(a.objekt)) || verkauf.get(a.objekt) >= monat);
    const fixIm = (monat) => p.ausgaben.reduce((sum, a) => (laeuft(a, monat) ? sum + (a.betrag ?? 0) : sum), 0);
    p = { ...p, phasen: p.phasen.map((x) => ({ ...x, betrag: Math.max(0, r2((x.betrag ?? 0) - fixIm(leer(x.ab) || x.ab < jetzt ? jetzt : x.ab))) })) };
  }
  return { ...p, ordnung: ORDNUNG, ausgabenImBedarf: false, lueckenOk: false };
}
/**
 * Ob ordne() Beträge ändert: Der Plan führt feste Ausgaben, die bisher im Betrag der Stufen enthalten waren. Danach
 * stehen in den Stufen nur noch die Beträge darüber hinaus. Gleich bleibt die Hochrechnung, solange keine feste
 * Ausgabe mitten in einer Stufe endet; endet eine, sinkt der Bedarf jetzt um ihren Betrag (vorher blieb er gleich).
 */
export function rechnetUm(plan) {
  return Boolean(plan) && plan.ordnung !== ORDNUNG && plan.ausgabenImBedarf !== false && (plan.ausgaben ?? []).some((a) => a.betrag > 0) && (plan.phasen ?? []).length > 0;
}
function inThemen(plan, heute) {
  const jetzt = monatIso(monatNr(heute)), ids = new Set((plan.werte ?? []).map((w) => w.id));
  const werte = (plan.werte ?? []).map((w) => ((w.art ?? "wert") === "wert" && !w.liquide && !leer(w.verkauf) && VERSICHERUNG.test(w.name ?? "") ? { ...w, art: "auszahlung" } : w)), einmal = [];
  for (const e of plan.einmal ?? []) {
    if (!(e.betrag > 0 && !leer(e.am) && e.am > jetzt && VERSICHERUNG.test(e.name ?? ""))) { einmal.push(e); continue; }
    const id = neueId("w", ids); ids.add(id);
    werte.push({ id, art: "auszahlung", name: e.name, klasse: "Sonstiges", wert: 0, stand: jetzt, verkauf: e.am, kosten: 0, liquide: false, auszahlung: e.betrag, ...(e.ziele?.length ? { ziele: e.ziele } : {}) });
  }
  return { ...plan, einmal, werte,
    einnahmen: (plan.einnahmen ?? []).map((e) => (!leer(e.objekt) || e.art === "rente" || e.art === "einkunft" ? e : { ...e, art: RENTE.test(e.name ?? "") ? "rente" : "einkunft" })),
    ausgaben: (plan.ausgaben ?? []).map((a) => (a.art === "versicherung" || a.art === "ausgabe" ? a : { ...a, art: VERSICHERUNG.test(a.name ?? "") ? "versicherung" : "ausgabe" })) };
}
/**
 * Plan der App -> was im Fach „plan“ liegt. Daneben steht ein Abbild in der alten Form (Alter statt Datum), damit
 * das Surface-Programm, das dieses Fach liest, unverändert weiterläuft und ein Gerät, das noch die vorige Fassung der
 * App geladen hat, nichts Falsches zeigt; gerechnet wird damit in der App nicht mehr.
 */
export function fuerSpeicher(plan) {
  const gj = jahrVon(plan.personen?.[0]?.geburt ?? "1970-01");
  const alter = (iso) => (leer(iso) ? null : Math.max(0, Math.min(120, jahrVon(iso) - gj)));
  return {
    v: 1, geburtsjahr: gj, bisAlter: alter(plan.ende) ?? 95, reihenfolge: plan.reihenfolge, renditeAllgemein: plan.renditeAllgemein, renditen: plan.renditen ?? {},
    phasen: (plan.phasen ?? []).map((x) => ({ ab: alter(x.ab) ?? 0, betrag: x.betrag })),
    einnahmen: (plan.einnahmen ?? []).map((x) => ({ name: x.name, ab: alter(x.ab) ?? 0, bis: alter(x.bis), betrag: x.betrag, steigerung: x.steigerung ?? null })),
    werte: (plan.werte ?? []).map((x) => ({ name: x.name, klasse: x.klasse, wert: x.wert, verkaufAlter: alter(x.verkauf), kosten: x.kosten ?? 0, ...(x.ziele?.length ? { ziele: x.ziele } : {}) })),
    istRechnung: plan.istRechnung, korrektur: plan.korrektur ?? null, inflation: plan.inflation ?? 0, schwankungen: plan.schwankungen ?? {},
    schulden: (plan.schulden ?? []).map((x) => ({ name: x.name, heute: x.heute, ende: x.ende, restAmEnde: x.restAmEnde ?? 0, rate: x.rate ?? 0, ...(x.tilgungAus ? { tilgungAus: x.tilgungAus } : {}), ...(x.anschluss ? { anschluss: x.anschluss } : {}) })),
    einmal: (plan.einmal ?? []).map((x) => ({ name: x.name, alter: alter(x.am) ?? 0, betrag: x.betrag, ...(x.ziele?.length ? { ziele: x.ziele } : {}) })),
    ausgaben: (plan.ausgaben ?? []).map((x) => ({ name: x.name, betrag: x.betrag, bis: alter(x.bis ?? (plan.werte ?? []).find((w) => !leer(x.objekt) && w.id === x.objekt)?.verkauf) })), ausgabenImBedarf: plan.ausgabenImBedarf !== false,
    klassen: plan.klassen ?? {}, namen: plan.namen ?? {},
    v2: plan,
  };
}

/** Datenstand mit den Einstellungen der App: Plan ersetzt, Assetklassen und eigene Namen angewendet. */
export function wirksam(stand, plan) {
  if (!plan) return stand;
  return {
    ...stand, plan,
    depots: (stand.depots ?? []).map((d) => ({
      ...d, name: plan.namen?.[schluesselDepot(d)] || d.name,
      positionen: (d.positionen ?? []).map((p) => ({ ...p, klasse: plan.klassen?.[p.isin] || KLASSEN[0] })),
    })),
    konten: (stand.konten ?? []).map((k) => ({ ...k, name: plan.namen?.[schluesselKonto(k)] || k.name })),
  };
}

/** Vergleichbare Fassung: Zahlen auf Cent, Schlüssel sortiert, Leeres weggelassen. */
function kanon(x) {
  if (x === null || x === undefined || x === "") return null;
  if (typeof x === "number") return r2(x);
  if (Array.isArray(x)) return x.map(kanon);
  if (typeof x === "object") {
    const aus = {};
    for (const k of Object.keys(x).sort()) { const v = kanon(x[k]); if (v !== null && !(Array.isArray(v) && v.length === 0) && !(typeof v === "object" && !Array.isArray(v) && Object.keys(v).length === 0)) aus[k] = v; }
    return aus;
  }
  return x;
}
const nachId = (a, b) => (String(a.id ?? "") < String(b.id ?? "") ? -1 : 1);
/** Sind zwei Pläne inhaltlich gleich (für „ungespeicherte Änderungen“)? Planstände und Stichtage zählen nicht. */
export function gleich(a, b) {
  const kern = (p) => {
    const { staende, beginn, ordnung, ...rest } = p ?? {};
    return JSON.stringify(kanon({ ...rest, phasen: [...(rest.phasen ?? [])].sort((x, y) => (x.ab ?? "") < (y.ab ?? "") ? -1 : 1),
      werte: (rest.werte ?? []).map(({ stand, ...w }) => w).sort(nachId), schulden: (rest.schulden ?? []).map(({ stand, ...k }) => k).sort(nachId),
      einnahmen: (rest.einnahmen ?? []).map((e) => JSON.stringify(kanon(e))).sort(), ausgaben: (rest.ausgaben ?? []).map((e) => JSON.stringify(kanon(e))).sort() }));
  };
  return kern(a) === kern(b);
}

// ---------------------------------------------------------------- Eingaben lesen und schreiben
/** "10.000" -> 10000, "1.234,5" -> 1234.5, "5,5" -> 5.5, "5.5" -> 5.5; null bei Unlesbarem. */
export function leseZahl(text) {
  let s = String(text ?? "").trim().replace(/[\s €%]/g, "");
  if (s === "") return null;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
  return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : null;
}
/** Monat und Jahr: "07/2028", "7.2028", "2028-07", "2028-7" oder nur "2028" (dann Januar) -> "2028-07"; null bei Unlesbarem. */
export function leseMonat(text, minJahr = 1990) {
  const s = String(text ?? "").trim();
  let m = /^(\d{4})-(\d{1,2})$/.exec(s), jahr, monat;
  if (m) { jahr = Number(m[1]); monat = Number(m[2]); }
  else if ((m = /^(\d{1,2})\s*[/.]\s*(\d{4})$/.exec(s))) { jahr = Number(m[2]); monat = Number(m[1]); }
  else if ((m = /^(\d{4})$/.exec(s))) { jahr = Number(m[1]); monat = 1; }
  else return null;
  return jahr >= minJahr && jahr <= 2150 && monat >= 1 && monat <= 12 ? `${jahr}-${String(monat).padStart(2, "0")}` : null;
}
export const zeigeMonat = (iso) => { const m = /^(\d{4})-(\d{2})/.exec(String(iso ?? "")); return m ? `${m[2]}/${m[1]}` : ""; };
/**
 * Tag, wie man ihn tippt: "07.12.2026", "7.1.2026", "07122026", auch mit Komma, Schrägstrich, Bindestrich oder Leerzeichen
 * dazwischen (die Zifferntastatur des iPhones hat keinen Punkt), oder "2026-12-07" -> "2026-12-07"; null bei Unlesbarem.
 */
export function leseTag(text) {
  const s = String(text ?? "").trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s), j, mo, t;
  if (m) { j = Number(m[1]); mo = Number(m[2]); t = Number(m[3]); }
  else if ((m = /^(\d{1,2})\s*[.,/\- ]\s*(\d{1,2})\s*[.,/\- ]\s*(\d{4})$/.exec(s) ?? /^(\d{2})(\d{2})(\d{4})$/.exec(s))) { t = Number(m[1]); mo = Number(m[2]); j = Number(m[3]); }
  else return null;
  const d = new Date(Date.UTC(j, mo - 1, t));
  return j >= 1990 && j <= 2150 && d.getUTCFullYear() === j && d.getUTCMonth() === mo - 1 && d.getUTCDate() === t ? `${j}-${String(mo).padStart(2, "0")}-${String(t).padStart(2, "0")}` : null;
}
export const zeigeTag = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso ?? "")); return m ? `${m[3]}.${m[2]}.${m[1]}` : ""; };
export const zeigeBetrag = (n) => (leer(n) ? "" : new Intl.NumberFormat("de-DE", { maximumFractionDigits: 2 }).format(n));
export const zeigeProzent = (n) => (leer(n) ? "" : new Intl.NumberFormat("de-DE", { maximumFractionDigits: 2, useGrouping: false }).format(n));
/** Alter einer Person in einem Monat (volle Jahre); null ohne Geburtsmonat. */
export function alterIn(geburt, iso) {
  const g = monatNr(geburt), m = monatNr(iso);
  return g === null || m === null ? null : Math.floor((m - g) / 12);
}
/** Neue Kennung für ein Objekt oder einen Kredit, die es in der Liste noch nicht gibt. */
export function neueId(vorsatz, vorhandene) {
  const da = new Set(vorhandene);
  for (let n = 1; ; n++) if (!da.has(`${vorsatz}${n}`)) return `${vorsatz}${n}`;
}

// Angaben zur Auszahlung eines Vertrags, der verrentet wird: Sie ruhen (die Rechnung nutzt sie nicht) und stehen so im Plan,
// wie sie im Formular standen; geprüft werden sie erst wieder, wenn der Vertrag auf „wird ausgezahlt“ steht.
const RUHEND = ["auszahlung", "garantie", "kosten", "klasse", "tilgt", "zins", "tilgung"];
const ruhendForm = (k) => (k ? { ...Object.fromEntries(RUHEND.filter((n) => !leer(k[n])).map((n) => [n, String(k[n])])), ziele: (k.ziele ?? []).map((t) => ({ klasse: t.klasse ?? "", anteil: t.anteil ?? "" })) } : {});
const ruhendPlan = (x) => {
  const k = Object.fromEntries(RUHEND.filter((n) => !leer(x[n]) && !(n === "klasse" && x[n] === "Sonstiges")).map((n) => [n, String(x[n]).trim().slice(0, 60)]));
  const ziele = Object.values(x.ziele ?? {}).filter((t) => !(leer(t?.klasse) && leer(t?.anteil))).slice(0, MAX_ZIELE).map((t) => ({ klasse: String(t.klasse ?? ""), anteil: String(t.anteil ?? "").trim().slice(0, 12) }));
  if (ziele.length) k.ziele = ziele;
  return Object.keys(k).length ? k : null;
};
/** Leere Formularzeile einer Versicherung. */
export const leereVersicherung = () => ({ id: "", art: "beitrag", person: "", name: "", beitrag: "", beitragBis: "", klasse: "Sonstiges", wert: "", verkauf: "", auszahlung: "", tilgt: "", zins: "", tilgung: "", kosten: "", ziele: [], vBeginn: "", vStand: "", garantie: "", rente: "", renteGarantie: "", dynamik: "", ausgesetzt: "" });
/**
 * Verträge aus einem eingefügten Textblock in das Formular übernehmen (noch nicht gespeichert).
 * Textblock: {"portfolio":"versicherungen","eintraege":[{ name, art ("beitrag" | "auszahlung" | "rente"), person (Name oder leer: Haushalt),
 *   beitrag, beitragBis, ablauf (Monat der Auszahlung oder Rentenbeginn), auszahlung, garantie, rente, renteGarantie, rueckkauf, stand, beginn, kosten,
 *   dynamik (Prozent im Jahr), ausgesetzt ([Jahre ohne Erhöhung]) }]}
 * Monate als "JJJJ-MM" oder "MM/JJJJ", Beträge als Zahl. Ein Eintrag mit dem Namen einer vorhandenen Versicherung ändert diese
 * (nur die genannten Felder), sonst kommt er neu dazu.
 * Ergebnis: { form, neu: [Namen], geaendert: [Namen], fehler: Text oder null (dann ist das Formular unverändert) }
 */
export function fuegeVersicherungenEin(form, text) {
  const aus = (fehler) => ({ form, neu: [], geaendert: [], fehler });
  let roh = String(text ?? "").trim().replace(/^```[a-z]*\s*/i, "").replace(/```\s*$/, "").replace(/[“”„«»]/g, '"').trim();
  if (!roh) return aus("Kein Text eingefügt.");
  let daten; try { daten = JSON.parse(roh); } catch { return aus("Der Text ist kein vollständiger Textblock. Bitte den ganzen Block von { bis } einfügen."); }
  const eintraege = Array.isArray(daten) ? daten : daten?.eintraege;
  if (!Array.isArray(eintraege) || (!Array.isArray(daten) && daten.portfolio !== "versicherungen")) return aus("Der Textblock enthält keine Versicherungen.");
  if (!eintraege.length) return aus("Der Textblock ist leer."); if (eintraege.length > 50) return aus("Höchstens 50 Verträge auf einmal.");
  const personen = Object.values(form.personen ?? {}), gleichName = (a, b) => String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase();
  const versicherungen = Object.values(form.versicherungen ?? {}).map((x) => ({ ...x })), neu = [], geaendert = [], schon = new Set();
  const FELDER = [["beitrag", "beitrag", "zahl"], ["beitragBis", "beitragBis", "monat"], ["ablauf", "verkauf", "monat"], ["auszahlung", "auszahlung", "zahl"], ["garantie", "garantie", "zahl"], ["rente", "rente", "zahl"],
    ["renteGarantie", "renteGarantie", "zahl"], ["rueckkauf", "wert", "zahl"], ["stand", "vStand", "monat"], ["beginn", "vBeginn", "monat"], ["kosten", "kosten", "prozent"], ["dynamik", "dynamik", "prozent"]];
  for (let i = 0; i < eintraege.length; i++) {
    const e = eintraege[i], wo = `Eintrag ${i + 1}`;
    if (!e || typeof e !== "object" || Array.isArray(e)) return aus(`${wo}: nicht lesbar.`);
    const name = String(e.name ?? "").trim().slice(0, 60); if (!name) return aus(`${wo}: Der Name fehlt.`);
    if (schon.has(name.toLowerCase())) return aus(`„${name}“ steht zweimal im Textblock.`); schon.add(name.toLowerCase());
    const art = e.art ?? (e.auszahlung != null || e.garantie != null ? "auszahlung" : e.rente != null || e.renteGarantie != null ? "rente" : "beitrag");
    if (!["beitrag", "auszahlung", "rente"].includes(art)) return aus(`„${name}“: unbekannte Art „${String(art).slice(0, 20)}“.`);
    const werte = {};
    for (const [von, nach, typ] of FELDER) {
      if (e[von] == null || e[von] === "") continue;
      if (typ === "monat") { const m = leseMonat(e[von], 1950); if (m === null) return aus(`„${name}“, ${von}: Monat nicht lesbar.`); werte[nach] = m; }
      else { const n = typeof e[von] === "number" ? e[von] : leseZahl(e[von]); if (n === null || !Number.isFinite(n) || n < 0 || n > 1e9) return aus(`„${name}“, ${von}: Zahl nicht lesbar.`); werte[nach] = typ === "prozent" ? zeigeProzent(n) : zeigeBetrag(n); }
    }
    if (e.ausgesetzt != null && e.ausgesetzt !== "") {
      const jahre = (Array.isArray(e.ausgesetzt) ? e.ausgesetzt : String(e.ausgesetzt).split(/[\s,;]+/).filter(Boolean)).map(Number);
      if (jahre.some((j) => !Number.isInteger(j) || j < 1950 || j > 2150)) return aus(`„${name}“, ausgesetzt: Jahre nicht lesbar.`);
      werte.ausgesetzt = jahre.join(", ");
    }
    let person; // undefined: nicht genannt
    if (e.person != null) { const nr = typeof e.person === "number" ? e.person : personen.findIndex((p) => gleichName(p.name, e.person)); person = Number.isInteger(nr) && nr >= 0 && nr < personen.length ? String(nr) : ""; }
    const da = versicherungen.find((x) => gleichName(x.name, name));
    const ziel = da ?? { ...leereVersicherung(), name };
    Object.assign(ziel, werte, { art }, person === undefined ? {} : { person });
    if (art === "beitrag") Object.assign(ziel, { auszahlung: "", garantie: "", kosten: "", tilgt: "", zins: "", tilgung: "", ziele: [], wert: "", verkauf: "", vBeginn: "", vStand: "", rente: "", renteGarantie: "", dynamik: "", ausgesetzt: "" });
    if (da) geaendert.push(name); else { versicherungen.push(ziel); neu.push(name); }
  }
  return { form: { ...form, versicherungen }, neu, geaendert, fehler: null };
}

const zieleForm = (ziele) => (ziele ?? []).map((t) => ({ klasse: t.klasse, anteil: zeigeProzent(t.anteil) }));
const personForm = (n) => (leer(n) ? "" : String(n));
const kreditForm = (k) => ({
  id: k.id ?? "", objekt: "", person: personForm(k.person), name: k.name, heute: zeigeBetrag(k.heute), ende: k.ende ?? "", restAmEnde: zeigeBetrag(k.restAmEnde || null), rate: zeigeBetrag(k.rate || null),
  amEnde: k.anschluss ? "anschluss" : quellKlassen().includes(k.tilgungAus) ? `aus:${k.tilgungAus}` : "",
  zins: zeigeProzent(k.anschluss?.zins), tilgung: zeigeProzent(k.anschluss?.tilgung), abloesung: k.anschluss?.abloesung ?? "", abloesungAus: k.anschluss?.abloesungAus ?? "",
});
const einnahmeForm = (x) => ({ name: x.name, ab: x.ab ?? "", bis: x.bis ?? "", betrag: zeigeBetrag(x.betrag), steigerung: zeigeProzent(x.steigerung), person: leer(x.person) ? "" : String(x.person) });
const einkunftForm = (x) => ({ ...einnahmeForm(x), objekt: "" });
const ausgabeForm = (x) => ({ name: x.name, betrag: zeigeBetrag(x.betrag), bis: x.bis ?? "", person: personForm(x.person) });

/**
 * Plan -> Formular (alles als Text, so wie es in den Feldern steht), gegliedert nach den Themen der Einstellungen:
 * Kredite und Mieten stehen bei ihrer Immobilie, Renten getrennt von den übrigen Einkünften, und eine Versicherung
 * trägt ihren Beitrag und, wenn vereinbart, ihre Auszahlung.
 */
export function formAusPlan(plan) {
  const ren = {}, schw = {};
  for (const [k] of RENDITE_FELDER) { ren[k] = zeigeProzent(plan.renditen?.[k]); schw[k] = zeigeProzent(plan.schwankungen?.[k]); }
  const werte = plan.werte ?? [], immoIds = new Set(werte.filter((w) => w.art === "immobilie").map((w) => w.id));
  const beim = (x) => !leer(x.objekt) && immoIds.has(x.objekt);
  const frei = (plan.einnahmen ?? []).filter((x) => !beim(x));
  // Versicherungen: Auszahlungen mit ihrem Beitrag (die erste feste Ausgabe, die an ihnen hängt), dazu Beiträge ohne Auszahlung
  const auszahlungen = werte.filter((w) => w.art === "auszahlung"), auszIds = new Set(auszahlungen.map((w) => w.id));
  // Verträge mit Rente: die Rente steht bei den Einnahmen (mit den Eckdaten des Vertrags), ihr Beitrag bei den Ausgaben
  const mitRente = frei.filter((x) => x.art === "rente" && x.vertrag?.id), renteIds = new Set(mitRente.map((x) => x.vertrag.id));
  const beitrag = new Map(), beitragRente = new Map(), ausgaben = [];
  for (const a of plan.ausgaben ?? []) {
    if (!leer(a.objekt) && auszIds.has(a.objekt) && !beitrag.has(a.objekt)) beitrag.set(a.objekt, a);
    else if (!leer(a.vertrag) && renteIds.has(a.vertrag) && !beitragRente.has(a.vertrag)) beitragRente.set(a.vertrag, a);
    else ausgaben.push(a);
  }
  const vormonat = (iso) => (leer(iso) ? null : monatIso(monatNr(iso) - 1));
  return {
    personen: (plan.personen ?? []).map((p) => ({ name: p.name ?? "", geburt: p.geburt ?? "" })), ende: plan.ende ?? "",
    reihenfolge: plan.reihenfolge, istRechnung: plan.istRechnung,
    renditeAllgemein: zeigeProzent(plan.renditeAllgemein), renditen: ren, schwankungen: schw, inflation: zeigeProzent(plan.inflation || null),
    steuer: zeigeProzent(plan.steuer || null),
    phasen: (plan.phasen ?? []).map((x) => ({ ab: x.ab ?? "", betrag: zeigeBetrag(x.betrag) })),
    einnahmen: frei.filter((x) => x.art !== "rente").map(einkunftForm), renten: frei.filter((x) => x.art === "rente" && !x.vertrag?.id).map(einnahmeForm),
    ausgaben: ausgaben.filter((x) => x.art !== "versicherung").map(ausgabeForm),
    versicherungen: [
      ...auszahlungen.map((w) => ({
        id: w.id ?? "", art: "auszahlung", person: personForm(w.person ?? beitrag.get(w.id)?.person), name: w.name, beitrag: zeigeBetrag(beitrag.get(w.id)?.betrag ?? null), beitragBis: beitrag.get(w.id)?.bis ?? "", klasse: w.klasse, wert: zeigeBetrag(w.wert || null),
        verkauf: w.verkauf ?? "", auszahlung: zeigeBetrag(w.auszahlung || null), tilgt: w.tilgt ?? "", zins: zeigeProzent(w.zwischen?.zins), tilgung: zeigeProzent(w.zwischen?.tilgung), kosten: zeigeProzent(w.kosten || null), ziele: zieleForm(w.ziele),
        vBeginn: w.vertrag?.beginn ?? "", vStand: w.vertrag?.stand ?? "", garantie: zeigeBetrag(w.vertrag?.garantie ?? null), rente: zeigeBetrag(w.vertrag?.rente ?? null), renteGarantie: zeigeBetrag(w.vertrag?.renteGarantie ?? null),
        dynamik: zeigeProzent(w.vertrag?.dynamik ?? null), ausgesetzt: (w.vertrag?.ausgesetzt ?? []).join(", "),
      })),
      ...mitRente.map((x) => { const b = beitragRente.get(x.vertrag.id); return {
        id: x.vertrag.id, art: "rente", person: personForm(x.person ?? b?.person), name: x.name, beitrag: zeigeBetrag(b?.betrag ?? null), beitragBis: b && b.bis !== vormonat(x.ab) ? b.bis ?? "" : "", klasse: "Sonstiges",
        wert: zeigeBetrag(x.vertrag.rueckkauf ?? null), verkauf: x.ab ?? "", auszahlung: "", tilgt: "", zins: "", tilgung: "", kosten: "", ziele: [],
        ...ruhendForm(x.vertrag.kapital), // was zur Auszahlung eingetragen war, bleibt für das Umschalten erhalten
        vBeginn: x.vertrag.beginn ?? "", vStand: x.vertrag.stand ?? "", garantie: x.vertrag.kapital?.garantie ?? "", rente: zeigeBetrag(x.betrag), renteGarantie: zeigeBetrag(x.vertrag.renteGarantie ?? null),
        dynamik: zeigeProzent(x.vertrag.dynamik ?? null), ausgesetzt: (x.vertrag.ausgesetzt ?? []).join(", ") }; }),
      ...ausgaben.filter((x) => x.art === "versicherung").map((x) => ({ id: "", art: "beitrag", person: personForm(x.person), name: x.name, beitrag: zeigeBetrag(x.betrag), beitragBis: x.bis ?? "", klasse: "Sonstiges", wert: "", verkauf: "", auszahlung: "", tilgt: "", zins: "", tilgung: "", kosten: "", ziele: [], vBeginn: "", vStand: "", garantie: "", rente: "", renteGarantie: "", dynamik: "", ausgesetzt: "" })),
    ],
    einmal: (plan.einmal ?? []).map((x) => ({ name: x.name, am: x.am ?? "", art: x.betrag < 0 ? "abfluss" : "zufluss", betrag: zeigeBetrag(Math.abs(x.betrag)), ziele: x.betrag < 0 ? [] : zieleForm(x.ziele), person: personForm(x.person) })),
    kredite: (plan.schulden ?? []).filter((k) => !beim(k)).map(kreditForm),
    immobilien: werte.filter((w) => w.art === "immobilie").map((w) => ({
      id: w.id ?? "", name: w.name, wert: zeigeBetrag(w.wert), verkauf: w.verkauf ?? "", kosten: zeigeProzent(w.kosten || null), ziele: zieleForm(w.ziele),
      mieten: (plan.einnahmen ?? []).filter((e) => e.objekt === w.id).map(einnahmeForm), kredite: (plan.schulden ?? []).filter((k) => k.objekt === w.id).map(kreditForm),
    })),
    werte: werte.filter((w) => w.art !== "immobilie" && w.art !== "auszahlung").map((w) => ({
      id: w.id ?? "", person: personForm(w.person), name: w.name, klasse: w.klasse, wert: zeigeBetrag(w.wert), liquide: w.liquide ? "ja" : "nein", verkauf: w.verkauf ?? "", kosten: zeigeProzent(w.kosten || null), ziele: zieleForm(w.ziele),
    })),
    klassen: { ...(plan.klassen ?? {}) }, namen: { ...(plan.namen ?? {}) }, startNeu: "",
    bankhub: { eigen: Array.isArray(plan.bankhub?.konten) ? "ja" : "", konten: Object.fromEntries((plan.bankhub?.konten ?? []).map((id) => [id, "ja"])),
      von: plan.bankhub?.von ?? "", an: plan.bankhub?.an ?? "", aus: Object.fromEntries((plan.bankhub?.aus ?? []).map((id) => [id, "ja"])) },
  };
}

/**
 * Formular -> { plan, fehler }. Fehler sind fertige Sätze; mit Fehlern wird nicht gespeichert.
 * heute: Datum der Bankdaten; alt: der bisherige Plan (für Stichtage, Projektbeginn und Planstände).
 */
export function planAusForm(f, heute, alt = null) {
  const fehler = [], jetzt = monatIso(monatNr(heute));
  // Thema je Fehler (für die Punkte auf den Kacheln): gilt das Thema, das beim Lesen gerade an der Reihe ist
  const themen = [];
  let bereich = "haushalt";
  const fehl = (text) => { fehler.push(text); themen.push(bereich); };
  const liste = (x) => Object.values(x ?? {});
  const zahl = (text, was, min, max) => { const n = leseZahl(text); if (n === null || n < min || n > max) { fehl(`${was}: Zahl von ${zeigeBetrag(min)} bis ${zeigeBetrag(max)}.`); return null; } return n; };
  const monat = (text, was, minJahr) => { const m = leseMonat(text, minJahr); if (m === null) fehl(`${was}: Monat und Jahr wählen.`); return m; };
  const optMonat = (text, was) => (leer(text) ? null : monat(text, was));
  const prozent = (text, was, min, max, sonst = 0) => (leer(text) ? sonst : zahl(text, was, min, max));
  const name = (x) => String(x ?? "").trim().slice(0, 60);
  const ids = new Set();
  // Stichtag einer Angabe: bleibt, solange sich die Zahl nicht ändert; sonst gilt sie ab heute
  const standVon = (art, id, feld, wert) => { const a = (alt?.[art] ?? []).find((x) => x.id === id); return a && a.stand && a[feld] !== null && wert !== null && Math.abs(a[feld] - wert) < 0.005 ? a.stand : jetzt; };

  // Ziele eines Zuflusses (Verkaufserlös, Auszahlung, einmalige Zahlung): Klasse und Anteil je Zeile; was fehlt, geht auf die Konten
  const leseZiele = (roh, was, w) => {
    const ziele = liste(roh).filter((t) => !(leer(t?.klasse) && leer(t?.anteil))).slice(0, MAX_ZIELE).map((t) => {
      if (!ZIEL_KLASSEN.includes(t.klasse)) { fehl(`${was}: ${w.Bei} fehlt die Assetklasse zum Anteil.`); return null; }
      const anteil = zahl(t.anteil, `${was}, Anteil ${w.des} für ${t.klasse}`, 0.01, 100);
      return anteil === null ? null : { klasse: t.klasse, anteil };
    }).filter(Boolean);
    if (ziele.reduce((s, t) => s + t.anteil, 0) > 100.005) fehl(`${was}: Die Anteile ${w.des} ergeben mehr als 100 %.`);
    if (new Set(ziele.map((t) => t.klasse)).size !== ziele.length) fehl(`${was}: Eine Assetklasse steht ${w.bei} doppelt.`);
    return ziele;
  };
  const ERLOES = { Bei: "Beim Erlös", bei: "beim Erlös", des: "des Erlöses" }, ZAHLUNG = { Bei: "Bei der Zahlung", bei: "bei der Zahlung", des: "der Zahlung" };

  // Haushalt
  const personen = liste(f.personen).filter((p, i) => i === 0 || !(leer(p.name) && leer(p.geburt))).map((p, i) => ({ name: name(p.name), geburt: monat(p.geburt, `Haushalt, Person ${i + 1}, geboren`, 1900) }));
  if (!personen.length) fehl("Haushalt: Mindestens eine Person mit Geburtsmonat angeben.");
  for (const p of personen) if (p.geburt !== null && p.geburt > jetzt) fehl("Haushalt: Ein Geburtsmonat liegt in der Zukunft.");
  const ende = monat(f.ende, "Haushalt, Ende der Rechnung");
  if (ende !== null && ende <= jetzt) fehl("Haushalt, Ende der Rechnung: Der Monat muss in der Zukunft liegen.");
  if (ende !== null && monatNr(ende) - monatNr(jetzt) > 1200) fehl("Haushalt, Ende der Rechnung: höchstens 100 Jahre voraus.");

  // Kredite (frei oder bei einer Immobilie)
  const schulden = [];
  const leseKredit = (x, was, objekt) => {
    const heuteWert = zahl(x.heute, `${was}, Restschuld heute`, 0, 1e9);
    const endeK = leer(x.ende) ? null : leseMonat(x.ende);
    if (endeK === null) fehl(`${was}, Vertragsende: Monat und Jahr wählen.`);
    const k = { id: null, name: name(x.name), heute: heuteWert, stand: jetzt, ende: endeK, restAmEnde: leer(x.restAmEnde) ? 0 : zahl(x.restAmEnde, `${was}, Restschuld am Ende`, 0, 1e9), rate: leer(x.rate) ? 0 : zahl(x.rate, `${was}, Rate im Monat`, 0, 1e6), objekt };
    if (!k.name) fehl(`${was}: Name fehlt.`);
    if (k.heute !== null && k.restAmEnde !== null && k.restAmEnde > k.heute) fehl(`${was}: Die Restschuld am Ende ist höher als die heutige.`);
    const wahl = String(x.amEnde ?? "");
    if (wahl === "anschluss") {
      if (leer(x.zins)) fehl(`${was}: Für die Anschlussfinanzierung fehlt der Zins.`);
      const zins = leer(x.zins) ? null : zahl(x.zins, `${was}, Zins`, 0, 20), tilgung = prozent(x.tilgung, `${was}, Tilgung`, 0, 100);
      if (zins !== null && tilgung !== null && zins + tilgung <= 0) fehl(`${was}: Zins und Tilgung der Anschlussfinanzierung sind beide 0.`);
      if (k.restAmEnde !== null && !(k.restAmEnde > 0)) fehl(`${was}: Eine Anschlussfinanzierung braucht eine Restschuld am Ende.`);
      k.anschluss = { zins, tilgung };
      const abl = leer(x.abloesung) ? null : leseMonat(x.abloesung), aus = String(x.abloesungAus ?? "");
      if (!leer(x.abloesung) && abl === null) fehl(`${was}, Ablösung: Monat und Jahr wählen.`);
      if (abl !== null && endeK !== null && abl <= endeK) fehl(`${was}: Die Ablösung muss nach dem Vertragsende liegen.`);
      if (leer(x.abloesung) && aus !== "") fehl(`${was}: Für die Ablösung fehlt der Monat.`);
      if (abl !== null) { k.anschluss.abloesung = abl; if (quellKlassen().includes(aus)) k.anschluss.abloesungAus = aus; }
    } else {
      if (!leer(x.zins) || !leer(x.tilgung) || !leer(x.abloesung) || !leer(x.abloesungAus)) fehl(`${was}: Zins, Tilgung und Ablösung gelten nur mit „Anschlussfinanzierung“ am Vertragsende.`);
      if (wahl.startsWith("aus:") && quellKlassen().includes(wahl.slice(4))) k.tilgungAus = wahl.slice(4);
    }
    return k;
  };
  const kreditRoh = []; // [Formularzeile, Bezeichnung, Objekt-Kennung]; Kennungen erst vergeben, wenn alle bekannten gelesen sind
  const leerKredit = (x) => leer(x.name) && leer(x.heute) && leer(x.ende) && leer(x.restAmEnde) && leer(x.rate);

  // Bestand: Immobilien mit Mieten und Krediten
  const werte = [], einnahmen = [], ausgaben = [];
  const leseEinnahme = (x, was, objekt, art = null) => {
    const e = { name: name(x.name), ab: optMonat(x.ab, `${was}, von`), bis: optMonat(x.bis, `${was}, bis`), betrag: zahl(x.betrag, `${was}, Betrag`, 0, 1e7),
      steigerung: leer(x.steigerung) ? null : zahl(x.steigerung, `${was}, Steigerung`, -10, 20), objekt, person: leer(x.person) ? null : Number(x.person), ...(art ? { art } : {}) };
    if (!e.name) fehl(`${was}: Name fehlt.`);
    if (e.ab !== null && e.bis !== null && e.bis < e.ab) fehl(`${was}: „bis“ liegt vor „von“.`);
    return e;
  };
  const roheWerte = [];
  liste(f.immobilien).filter((x) => !(leer(x.name) && leer(x.wert))).forEach((x, i) => roheWerte.push(["immobilie", x, `Immobilie „${name(x.name) || i + 1}“`]));
  // Versicherungen: mit Auszahlung ein Wert, der zu seinem Monat ausgezahlt wird (samt Beitrag bis dahin); ohne Auszahlung nur der Beitrag.
  // Welche Art es ist, sagt die Karte (art: "beitrag" | "auszahlung"); fehlt die Angabe, entscheidet, ob etwas zur Auszahlung eingetragen ist.
  // Zuordnung zu einer Person (feste Ausgaben, Versicherungen): nur Ordnung und Anzeige, die Rechnung nutzt sie nicht
  const personVon = (x) => { const n = leer(x.person) ? null : Number(x.person); return Number.isInteger(n) && n >= 0 && n < personen.length ? { person: n } : {}; };
  const eingetragen = (x) => !leer(x.verkauf) || !leer(x.auszahlung) || !leer(x.wert) || !leer(x.tilgt) || !leer(x.kosten) || ["vBeginn", "vStand", "garantie", "rente", "renteGarantie", "dynamik", "ausgesetzt"].some((n) => !leer(x[n])) || liste(x.ziele).some((t) => !(leer(t?.klasse) && leer(t?.anteil)));
  // Dynamik des Beitrags: Prozent im Jahr und die Jahre ohne Erhöhung; die Erhöhung fällt in den Monat des Vertragsbeginns
  const leseDynamik = (x, was, vertrag) => {
    if (leer(x.dynamik) && leer(x.ausgesetzt)) return null;
    const g = leer(x.dynamik) ? null : zahl(x.dynamik, `${was}, Dynamik`, 0, 20);
    const jahre = leer(x.ausgesetzt) ? [] : String(x.ausgesetzt).split(/[\s,;]+/).filter(Boolean).map((t) => (/^\d{4}$/.test(t) ? Number(t) : NaN));
    if (jahre.some((j) => !(j >= 1950 && j <= Number(jetzt.slice(0, 4))))) { fehl(`${was}, ausgesetzte Jahre: vierstellige Jahre bis heute, mit Komma getrennt.`); return null; }
    if (!(g > 0)) { if (jahre.length) fehl(`${was}: Ausgesetzte Jahre gibt es nur mit einer Dynamik.`); return null; }
    if (leer(x.beitrag)) { fehl(`${was}: Die Dynamik braucht einen Beitrag.`); return null; }
    if (!vertrag.beginn) { if (leer(x.vBeginn)) fehl(`${was}: Für die Dynamik fehlt der Vertragsbeginn.`); return null; }
    vertrag.dynamik = g; if (jahre.length) vertrag.ausgesetzt = [...new Set(jahre)].sort((a, b) => a - b);
    return { dynamik: { prozent: g, monat: Number(vertrag.beginn.slice(5, 7)) } };
  };
  const hatAuszahlung = (x) => (x.art === "beitrag" ? false : x.art === "auszahlung" ? true : eingetragen(x));
  const vertragIds = new Set(liste(f.versicherungen).filter((x) => x.art === "rente" && !leer(x.id)).map((x) => String(x.id).trim())), vertragVergeben = new Set();
  liste(f.versicherungen).filter((x) => !(leer(x.name) && leer(x.beitrag) && leer(x.beitragBis) && !(x.art !== "beitrag" && eingetragen(x)))).forEach((x, i) => {
    const was = `Versicherung „${name(x.name) || i + 1}“`;
    bereich = "versicherungen";
    if (x.art === "rente") {
      // Vertrag mit Rente: ab dem Rentenbeginn eine Einnahme (ohne Steigerung), bis dahin der Beitrag; kein Wert im Vermögen
      let id = String(x.id ?? "").trim(); if (!id || vertragVergeben.has(id)) { id = neueId("v", vertragIds); vertragIds.add(id); } vertragVergeben.add(id);
      const ab = leer(x.verkauf) ? null : monat(x.verkauf, `${was}, Rentenbeginn`);
      if (leer(x.verkauf)) fehl(`${was}: Der Rentenbeginn fehlt.`);
      const vertrag = { id };
      if (!leer(x.vBeginn)) { vertrag.beginn = monat(x.vBeginn, `${was}, Vertragsbeginn`, 1950); if (vertrag.beginn !== null && vertrag.beginn > jetzt) fehl(`${was}, Vertragsbeginn: Der Monat liegt in der Zukunft.`); }
      if (!leer(x.vStand)) { vertrag.stand = monat(x.vStand, `${was}, Stand des Rückkaufswerts`); if (vertrag.stand !== null && vertrag.stand > jetzt) fehl(`${was}, Stand des Rückkaufswerts: Der Monat liegt in der Zukunft.`); }
      if (vertrag.beginn && vertrag.stand && vertrag.stand <= vertrag.beginn) fehl(`${was}: Der Stand des Rückkaufswerts liegt vor dem Vertragsbeginn.`);
      if (!leer(x.wert)) vertrag.rueckkauf = zahl(x.wert, `${was}, Rückkaufswert`, 0, 1e9);
      if (!leer(x.renteGarantie)) vertrag.renteGarantie = zahl(x.renteGarantie, `${was}, Rente garantiert`, 0, 1e6);
      const kapital = ruhendPlan(x); if (kapital) vertrag.kapital = kapital;
      const dyn = leseDynamik(x, was, vertrag);
      if (leer(x.rente)) fehl(`${was}: Erwartete Rente eintragen (der Plan rechnet damit).`);
      const e = { name: name(x.name), ab, bis: null, betrag: leer(x.rente) ? null : zahl(x.rente, `${was}, Rente erwartet`, 0, 1e6), steigerung: 0, objekt: null, person: personVon(x).person ?? null, art: "rente", vertrag };
      if (!e.name) fehl(`${was}: Name fehlt.`);
      einnahmen.push(e);
      const bis = optMonat(x.beitragBis, `${was}, Beitrag bis`);
      if (!leer(x.beitrag)) ausgaben.push({ name: e.name, betrag: zahl(x.beitrag, `${was}, Beitrag`, 0, 1e6), bis: bis ?? (ab ? monatIso(monatNr(ab) - 1) : null), objekt: null, art: "versicherung", ...personVon(x), vertrag: id, ...(dyn ?? {}) });
      else if (!leer(x.beitragBis)) fehl(`${was}: „Beitrag bis“ ohne Beitrag.`);
      return;
    }
    if (hatAuszahlung(x)) { roheWerte.push(["auszahlung", x, was]); return; }
    const a = { name: name(x.name), betrag: leer(x.beitrag) ? null : zahl(x.beitrag, `${was}, Beitrag`, 0, 1e6), bis: optMonat(x.beitragBis, `${was}, Beitrag bis`), objekt: null, art: "versicherung", ...personVon(x) };
    if (!a.name) fehl(`${was}: Name fehlt.`);
    if (leer(x.beitrag)) fehl(`${was}: Beitrag eintragen.`);
    ausgaben.push(a);
  });
  liste(f.werte).filter((x) => !(leer(x.name) && leer(x.wert))).forEach((x, i) => roheWerte.push(["wert", x, `Sonstiger Wert „${name(x.name) || i + 1}“`]));
  for (const [, x] of roheWerte) if (!leer(x.id)) ids.add(String(x.id).trim()); // vorhandene Kennungen zuerst, damit neue nicht kollidieren
  for (const x of liste(f.kredite)) if (!leer(x.id)) ids.add(String(x.id).trim());
  for (const x of liste(f.immobilien)) for (const k of liste(x.kredite)) if (!leer(k.id)) ids.add(String(k.id).trim());
  const vergeben = new Set();
  const idFuer = (roh, vorsatz) => { let id = String(roh ?? "").trim(); if (!id || vergeben.has(id)) { id = neueId(vorsatz, ids); ids.add(id); } vergeben.add(id); return id; };

  for (const [art, x, was] of roheWerte) {
    bereich = art === "immobilie" ? "immobilien" : art === "auszahlung" ? "versicherungen" : "werte";
    const id = idFuer(x.id, "w");
    const w = { id, art, name: name(x.name), klasse: art === "immobilie" ? "Immobilien" : KLASSEN.includes(x.klasse) ? x.klasse : "Sonstiges", wert: leer(x.wert) && art === "auszahlung" ? 0 : zahl(x.wert, `${was}, ${art === "auszahlung" ? "Rückkaufswert" : "Wert heute"}`, 0, 1e9), stand: jetzt,
      verkauf: art === "wert" && x.liquide === "ja" ? null : optMonat(x.verkauf, `${was}, ${art === "auszahlung" ? "Auszahlung im Monat" : "Verkauf im Monat"}`), kosten: prozent(x.kosten, `${was}, Kosten und Steuern`, 0, 100), liquide: art === "wert" && x.liquide === "ja" };
    if (!w.name) fehl(`${was}: Name fehlt.`);
    w.stand = standVon("werte", id, "wert", w.wert);
    const ziele = leseZiele(x.ziele, was, ERLOES);
    if (ziele.length && w.verkauf === null) fehl(`${was}: Ein Ziel für den Erlös braucht einen Monat für ${art === "auszahlung" ? "die Auszahlung" : "den Verkauf"}.`);
    if (ziele.length) w.ziele = ziele;
    if (art === "auszahlung") {
      if (leer(x.verkauf)) fehl(`${was}: Der Monat der Auszahlung fehlt.`);
      if (!leer(x.auszahlung)) w.auszahlung = zahl(x.auszahlung, `${was}, erwartete Auszahlung`, 0, 1e9);
      if (!(w.auszahlung > 0) && w.auszahlung !== null && !(w.wert > 0) && w.wert !== null) fehl(`${was}: Erwartete Auszahlung oder Rückkaufswert eintragen.`);
      if (!leer(x.tilgt)) { w.tilgt = String(x.tilgt); w.zwischenRoh = { zins: x.zins, tilgung: x.tilgung, was }; }
      // Eckdaten des Vertrags für die Renditen (die Rechnung des Plans nutzt sie nicht)
      const vertrag = {};
      if (!leer(x.vBeginn)) { vertrag.beginn = monat(x.vBeginn, `${was}, Vertragsbeginn`, 1950); if (vertrag.beginn !== null && vertrag.beginn > jetzt) fehl(`${was}, Vertragsbeginn: Der Monat liegt in der Zukunft.`); }
      if (!leer(x.vStand)) { vertrag.stand = monat(x.vStand, `${was}, Stand des Rückkaufswerts`); if (vertrag.stand !== null && vertrag.stand > jetzt) fehl(`${was}, Stand des Rückkaufswerts: Der Monat liegt in der Zukunft.`); }
      if (vertrag.beginn && vertrag.stand && vertrag.stand <= vertrag.beginn) fehl(`${was}: Der Stand des Rückkaufswerts liegt vor dem Vertragsbeginn.`);
      if (!leer(x.garantie)) vertrag.garantie = zahl(x.garantie, `${was}, garantierte Auszahlung`, 0, 1e9);
      if (!leer(x.renteGarantie)) vertrag.renteGarantie = zahl(x.renteGarantie, `${was}, Rente garantiert`, 0, 1e6);
      if (!leer(x.rente)) vertrag.rente = zahl(x.rente, `${was}, Rente erwartet`, 0, 1e6);
      const dyn = leseDynamik(x, was, vertrag);
      if (Object.keys(vertrag).length) w.vertrag = vertrag;
      Object.assign(w, personVon(x));
      if (!leer(x.beitrag)) ausgaben.push({ name: w.name, betrag: zahl(x.beitrag, `${was}, Beitrag`, 0, 1e6), bis: optMonat(x.beitragBis, `${was}, Beitrag bis`), objekt: id, art: "versicherung", ...personVon(x), ...(dyn ?? {}) });
      else if (!leer(x.beitragBis)) fehl(`${was}: „Beitrag bis“ ohne Beitrag.`);
    }
    if (art === "wert") Object.assign(w, personVon(x));
    if (art === "immobilie") {
      liste(x.mieten).filter((m) => !(leer(m.name) && leer(m.betrag))).forEach((m, k) => einnahmen.push(leseEinnahme({ ...m, name: leer(m.name) ? "Miete" : m.name }, `${was}, Miete ${k + 1}`, id)));
      liste(x.kredite).filter((k) => !leerKredit(k)).forEach((k, n) => kreditRoh.push([k, `${was}, Kredit „${name(k.name) || n + 1}“`, id, "immobilien"]));
    }
    werte.push(w);
  }
  // freie Kredite und Einkünfte lassen sich einer Immobilie zuordnen; nach dem Speichern stehen sie in deren Karte
  const immoIds = new Set(werte.filter((w) => w.art === "immobilie").map((w) => w.id));
  const zuImmo = (x) => (immoIds.has(String(x.objekt ?? "")) ? String(x.objekt) : null);
  liste(f.kredite).filter((k) => !leerKredit(k)).forEach((k, n) => kreditRoh.push([k, `Kredit „${name(k.name) || n + 1}“`, zuImmo(k), "werte"]));
  for (const [x, was, objekt, wo] of kreditRoh) {
    bereich = wo;
    const k = leseKredit(x, was, objekt);
    k.id = idFuer(x.id, "k"); k.stand = standVon("schulden", k.id, "heute", k.heute);
    if (!objekt) Object.assign(k, personVon(x)); // Zuordnung nur für Kredite ohne Immobilie
    schulden.push(k);
  }
  // Auszahlung tilgt einen Kredit: kommt sie nach dessen Vertragsende, braucht es die Bedingungen der Zwischenfinanzierung
  bereich = "versicherungen";
  for (const w of werte) {
    if (!w.zwischenRoh) continue;
    const { zins, tilgung, was } = w.zwischenRoh, k = schulden.find((s) => s.id === w.tilgt);
    delete w.zwischenRoh;
    if (!k) { fehl(`${was}: Der Kredit, den die Auszahlung tilgen soll, ist nicht mehr vorhanden.`); delete w.tilgt; continue; }
    const spaeter = w.verkauf !== null && k.ende !== null && w.verkauf > k.ende;
    if (spaeter && !k.anschluss) {
      if (leer(zins)) fehl(`${was}: Die Auszahlung kommt nach dem Vertragsende von „${k.name}“ (${zeigeMonat(k.ende)}). Für die Zwischenfinanzierung fehlt der Zins.`);
      else { const z = zahl(zins, `${was}, Zins der Zwischenfinanzierung`, 0, 20), t = prozent(tilgung, `${was}, Tilgung der Zwischenfinanzierung`, 0, 100); if (z !== null && t !== null) { if (z + t <= 0) fehl(`${was}: Zins und Tilgung der Zwischenfinanzierung sind beide 0.`); else w.zwischen = { zins: z, tilgung: t }; } }
    } else if (!leer(zins) || !leer(tilgung)) {
      if (spaeter) fehl(`${was}: „${k.name}“ hat schon eine Anschlussfinanzierung; Zins und Tilgung hier bitte leeren.`);
      else fehl(`${was}: Zins und Tilgung gelten nur, wenn die Auszahlung nach dem Vertragsende des Kredits kommt.`);
    }
  }
  const mehrfach = werte.filter((w) => w.tilgt).map((w) => w.tilgt);
  if (new Set(mehrfach).size !== mehrfach.length) fehl("Versicherungen: Ein Kredit kann nur von einer Auszahlung getilgt werden.");

  // Einkünfte, Renten, Ziele, Ausgaben
  bereich = "einkuenfte";
  liste(f.einnahmen).filter((x) => !(leer(x.name) && leer(x.betrag))).forEach((x, i) => einnahmen.push(leseEinnahme(x, `Einkunft „${name(x.name) || i + 1}“`, zuImmo(x), zuImmo(x) ? null : "einkunft")));
  bereich = "renten";
  liste(f.renten).filter((x) => !(leer(x.name) && leer(x.betrag))).forEach((x, i) => einnahmen.push(leseEinnahme(x, `Rente „${name(x.name) || i + 1}“`, null, "rente")));
  for (const e of einnahmen) if (e.person !== null && !(Number.isInteger(e.person) && e.person >= 0 && e.person < personen.length)) e.person = null;
  bereich = "ziele";
  const phasen = liste(f.phasen).filter((x) => !(leer(x.ab) && leer(x.betrag))).map((x, i) => ({ ab: optMonat(x.ab, `Ziele, Stufe ${i + 1}, ab`), betrag: zahl(x.betrag, `Ziele, Stufe ${i + 1}, zum Leben`, 0, 1e7) }));
  const abs = phasen.map((x) => x.ab ?? "");
  if (new Set(abs).size !== abs.length) fehl("Ziele: Jeder Monat darf nur einmal vorkommen (eine Stufe ohne Monat gilt ab sofort).");
  bereich = "ausgaben";
  liste(f.ausgaben).filter((x) => !(leer(x.name) && leer(x.betrag) && leer(x.bis))).forEach((x, i) => {
    const was = `Feste Ausgabe „${name(x.name) || i + 1}“`;
    const a = { name: name(x.name), betrag: zahl(x.betrag, `${was}, Betrag`, 0, 1e6), bis: optMonat(x.bis, `${was}, bis`), objekt: null, art: "ausgabe", ...personVon(x) };
    if (!a.name) fehl(`Feste Ausgabe, Zeile ${i + 1}: Name fehlt.`);
    ausgaben.push(a);
  });

  // Ereignisse
  const einmal = liste(f.einmal).filter((x) => !(leer(x.name) && leer(x.am) && leer(x.betrag))).map((x, i) => {
    const was = `Einmalige ${x.art === "abfluss" ? "Ausgabe" : "Einnahme"} „${name(x.name) || i + 1}“`;
    bereich = x.art === "abfluss" ? "ausgaben" : "einkuenfte";
    const b = zahl(x.betrag, `${was}, Betrag`, 0, 1e9);
    const e = { name: name(x.name), am: monat(x.am, `${was}, Monat`), betrag: b === null ? null : x.art === "abfluss" ? -b : b, ...personVon(x) };
    if (!e.name) fehl(`${was}: Name fehlt.`);
    if (b === 0) fehl(`${was}: Betrag fehlt.`);
    if (x.art !== "abfluss") { const ziele = leseZiele(x.ziele, was, ZAHLUNG); if (ziele.length) e.ziele = ziele; }
    return e;
  });

  // Annahmen
  bereich = "annahmen";
  const renditeAllgemein = zahl(f.renditeAllgemein, "Rendite allgemein", -10, 30);
  const renditen = {}, schwankungen = {};
  for (const [k, n] of RENDITE_FELDER) {
    if (!leer(f.renditen?.[k])) { const v = zahl(f.renditen[k], `Rendite ${n}`, -10, 30); if (v !== null) renditen[k] = v; }
    if (!leer(f.schwankungen?.[k])) { const v = zahl(f.schwankungen[k], `Schwankung ${n}`, 0, 80); if (v !== null) schwankungen[k] = v; }
  }
  const inflation = prozent(f.inflation, "Inflation", -5, 20);
  // Zins, mit dem ein Fehlbetrag in der Rechnung mitläuft: nicht mehr einstellbar, der gespeicherte Wert bleibt
  const ueberbrueckung = alt?.ueberbrueckung ?? UEBERBRUECKUNG;
  const steuer = prozent(f.steuer, "Steuern auf Erträge", 0, 60);

  const klassen = {};
  for (const [isin, kl] of Object.entries(f.klassen ?? {})) if (KLASSEN.includes(kl) && kl !== KLASSEN[0]) klassen[isin] = kl;
  const namen = {};
  for (const [key, text] of Object.entries(f.namen ?? {})) if (!leer(text)) namen[key] = name(text);
  // Bank-Hub: die gewählten Konten nur, wenn sie hier bewusst gesetzt wurden (sonst gilt die Vorbelegung); Weg der Entnahmen
  const bh = f.bankhub ?? {};
  const bhKonten = bh.eigen === "ja" ? Object.entries(bh.konten ?? {}).filter(([, v]) => v === "ja").map(([k]) => k).sort()
    : Array.isArray(alt?.bankhub?.konten) ? alt.bankhub.konten : null;
  const bhAus = Object.entries(bh.aus ?? {}).filter(([, v]) => v === "ja").map(([k]) => k).sort(); // Buchungen, die keine Entnahme sind
  const bankhub = bhKonten || bh.von || bh.an || bhAus.length ? { konten: bhKonten, von: bh.von || null, an: bh.an || null, ...(bhAus.length ? { aus: bhAus } : {}) } : null;

  const plan = {
    v: 2, ordnung: ORDNUNG, beginn: f.startNeu === "ja" ? jetzt : alt?.beginn ?? jetzt, personen, ende, reihenfolge: f.reihenfolge === "anteilig" ? "anteilig" : "konten_zuerst",
    renditeAllgemein, renditen, schwankungen, inflation, ueberbrueckung, steuer, lueckenOk: false,
    phasen: phasen.sort((a, b) => ((a.ab ?? "") < (b.ab ?? "") ? -1 : 1)), einnahmen, ausgaben, ausgabenImBedarf: false, einmal, schulden, werte,
    istRechnung: f.istRechnung === "netto" ? "netto" : "brutto", klassen, namen, staende: f.startNeu === "ja" ? [] : alt?.staende ?? [],
    ...(bankhub ? { bankhub } : {}),
  };
  return { plan, fehler, themen };
}

// ---------------------------------------------------------------- Planstände
/**
 * Hält beim Speichern fest, was der Plan zu diesem Zeitpunkt vorhersagt: je Jahr das Vermögen nach Schulden und
 * (fl, seit Fassung 2.5) das flüssige Vermögen allein, also ohne die Objekte mit ihren angenommenen Werten.
 * Der erste Stand bleibt als Startplan immer erhalten, dazu die jüngsten; am selben Tag wird der letzte ersetzt.
 */
export function mitStand(plan, r) {
  const d = String(r.heute).slice(0, 10);
  const neu = { d, pfad: r.jahre.map((z) => [z[0], Math.round(z[1] - z[7]), Math.round(z[8] * 10000) / 10000]), fl: r.jahre.map((z) => Math.round(z[11] ?? 0)) };
  let staende = [...(plan.staende ?? [])];
  if (staende.length > 1 && staende[staende.length - 1].d === d) staende.pop();
  else if (staende.length === 1 && staende[0].d === d) staende = [];
  staende.push(neu);
  if (staende.length > MAX_STAENDE) staende = [staende[0], ...staende.slice(staende.length - MAX_STAENDE + 1)];
  return { ...plan, staende };
}
/** Dasselbe für das flüssige Vermögen; null, wenn der Planstand es noch nicht festgehalten hat (vor Fassung 2.5). */
export function vorhersageFluessig(standEintrag, tag) {
  const fl = standEintrag?.fl, p = standEintrag?.pfad ?? [];
  return Array.isArray(fl) && fl.length === p.length ? vorhersage({ d: standEintrag.d, pfad: p.map((z, i) => [z[0], fl[i]]) }, tag) : null;
}
/** Was ein Planstand für einen Tag vorhersagt (zwischen den Jahreswerten geradlinig); null außerhalb seines Zeitraums. */
export function vorhersage(standEintrag, tag) {
  const p = standEintrag?.pfad ?? [];
  if (p.length < 2) return null;
  const jahrBruch = (iso) => { const [y, m, d] = String(iso).slice(0, 10).split("-").map(Number); return y + (m - 1) / 12 + (d - 1) / 365; };
  const t = jahrBruch(tag), t0 = jahrBruch(standEintrag.d);
  if (t < t0) return null;
  // Stützpunkte: der Tag des Stands, dann jeweils das Jahresende
  const punkte = [[t0, p[0][1]], ...p.slice(1).map((z) => [z[0] + 1, z[1]])];
  for (let i = 1; i < punkte.length; i++) if (t <= punkte[i][0]) { const [a, va] = punkte[i - 1], [b, vb] = punkte[i]; return b > a ? va + (vb - va) * (t - a) / (b - a) : vb; }
  return null;
}
