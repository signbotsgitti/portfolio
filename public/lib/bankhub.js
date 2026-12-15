// Bank-Hub in Tragweite: Konten zuordnen, Kontostände übernehmen und den Weg der Entnahmen prüfen.
// Nur Rechnung, ohne Netz und ohne Oberfläche (in Node getestet). Geladen wird über das Modul des Bank-Hubs
// (MODUL, Schnittstelle bankhub-anbindung/1). Was es liefert, enthält IBANs, Empfänger und Buchungstexte: Das bleibt
// im Speicher des Geräts. Abgelegt wird hier nur, was auch der Datenstand vom Surface hat (Bank, letzte vier Ziffern,
// Kontostand), und im Plan die Kennungen der gewählten Konten.

import { SCHLUESSEL } from "./rechnung.js";
import { tageZwischen, kontoKennung, depotKennung } from "./messung.js";

/** Adresse des Moduls; gleiche Adresse wie Tragweite (…github.io), deshalb mit script-src 'self' erlaubt. */
export const MODUL = "/bankhub/lib/anbindung-v1.js";
/**
 * Wertpapiergeschäfte zählen nicht als Entnahme. Dieselben Stichwörter wie im Programm auf dem Surface (WERTPAPIER,
 * WP-ABRECHNUNG, ORDERABRECHNUNG, DEPOT), dazu „Effekten“ wie im Bank-Hub; gesucht in Name der Gegenseite,
 * Verwendungszweck und Buchungsart, auch mitten im Wort (wie dort).
 */
export const WERTPAPIER = /effekten|wertpapier|wp-abrechnung|orderabrechnung|depot/i;
/**
 * Erträge (Zinsen, Ausschüttungen, Dividenden), die auf einem gewählten Konto eingehen: kein Geld von außen, sondern
 * Rendite. Sie zählen weder als Entnahme noch als Zufluss. Nicht gemeint sind Käufe, Verkäufe und Rückzahlungen.
 */
export const ERTRAG = /dividend|aussch(?:ü|ue)tt|ertr(?:a|ä|ae)g|zins|kupon|coupon/i;
const HANDEL = /kauf|order|wp-abrechnung|wertpapierabrechnung|tilgung|r(?:ü|ue)ckzahlung|f(?:ä|ae)lligkeit|einl(?:ö|oe)sung/i;
const buchungsText = (u) => `${u.gegenpartei?.name ?? ""} ${u.verwendungszweck ?? ""} ${u.buchungsart ?? ""}`;

const cent = (x) => Math.round(x * 100) / 100;
const ibanNorm = (x) => String(x ?? "").replace(/\s+/g, "").toUpperCase();
/** Letzte vier Ziffern wie im Datenstand vom Surface: "…1234". */
export const nrVon = (iban) => { const s = ibanNorm(iban); return s ? `…${s.slice(-4)}` : ""; };

const ortszeitFormat = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
/** ISO-Zeitpunkt -> "2026-12-07 18:00:00" in deutscher Ortszeit (wie saldoDatum im Datenstand). */
export function ortszeit(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : ortszeitFormat.format(d).replace("T", " ");
}
const zeitpunkt = (s) => String(s ?? "").replace("T", " ").slice(0, 19);

/**
 * Konten aus dem Ergebnis von bankhubLaden, ohne IBAN: { id, bank, nr, name, kontoart, saldo, saldoDatum, gueltigBis }.
 * id ist die feste Kennung des Bank-Hubs (Hash der Bank, bleibt über neue Freigaben gleich).
 */
export function hubKonten(daten) {
  return (daten?.konten ?? []).map((k) => {
    const betrag = Number(k.saldo?.betrag);
    return {
      id: k.konto_id, bank: k.bank ?? "", nr: nrVon(k.iban), name: k.produkt || k.name || "Konto", kontoart: k.kontoart ?? "",
      saldo: k.saldo && k.saldo.betrag !== null && k.saldo.betrag !== undefined && Number.isFinite(betrag) ? cent(betrag) : null,
      saldoDatum: ortszeit(k.saldo?.abgerufen_am), gueltigBis: k.freigabe?.gueltig_bis ?? null,
    };
  });
}

/**
 * Zuordnung der Hub-Konten zu den Konten im Datenstand über die letzten vier Ziffern.
 * Ergebnis: Map id -> { konto (das Konto im Datenstand oder null), mehrdeutig }. Mehrdeutig ist ein Konto, wenn seine
 * vier Ziffern im Hub oder im Datenstand mehr als einmal vorkommen; dann wird es nicht zugeordnet.
 */
export function zuordnen(hub, standKonten) {
  const zaehle = (liste) => { const m = new Map(); for (const k of liste) if (k.nr) m.set(k.nr, (m.get(k.nr) ?? 0) + 1); return m; };
  const imHub = zaehle(hub ?? []), imStand = zaehle(standKonten ?? []);
  const z = new Map();
  for (const h of hub ?? []) {
    const n = imStand.get(h.nr) ?? 0, mehrdeutig = !!h.nr && n > 0 && (n > 1 || imHub.get(h.nr) > 1);
    z.set(h.id, { konto: !mehrdeutig && n === 1 ? (standKonten ?? []).find((k) => k.nr === h.nr) : null, mehrdeutig });
  }
  return z;
}

/** Vorbelegung: die Hub-Konten, die Tragweite schon kennt (eindeutig zugeordnet). */
export function vorschlag(hub, standKonten) {
  const z = zuordnen(hub, standKonten);
  return (hub ?? []).filter((h) => z.get(h.id).konto).map((h) => h.id);
}
/** Gewählte Hub-Konten: im Plan gespeichert, sonst die Vorbelegung. */
export function auswahlVon(plan, hub, standKonten) {
  return Array.isArray(plan?.bankhub?.konten) ? plan.bankhub.konten : vorschlag(hub, standKonten);
}

/**
 * Datenstand mit den Kontoständen aus dem Hub. Ein gewähltes Hub-Konto, das Tragweite schon kennt, liefert den
 * Kontostand, wenn er neuer ist; ein gewähltes neues Konto kommt hinzu; ein bekanntes, aber abgewähltes Konto zählt
 * nicht mehr zum Vermögen. Konten ohne Gegenstück im Hub (etwa Depots oder Banken ohne Freigabe) bleiben, wie sie sind.
 * Jedes Konto trägt quelle: "bankhub" oder "surface"; hubId, wenn der Kontostand aus dem Hub kommt, und imHub, wenn es
 * zu einem gewählten Hub-Konto gehört (dann gibt es seine Buchungen, auch wenn der Kontostand vom Surface der neuere ist).
 */
export function mitBankhub(stand, hub, auswahl) {
  if (!stand || !hub?.length) return stand;
  const gewaehlt = new Set(auswahl ?? []), z = zuordnen(hub, stand.konten ?? []);
  const ersetzt = new Map(), weg = new Set();
  for (const h of hub) {
    const k = z.get(h.id).konto;
    if (k) (gewaehlt.has(h.id) ? ersetzt.set(k, h) : weg.add(k));
  }
  const konten = [];
  for (const k of stand.konten ?? []) {
    if (weg.has(k)) continue;
    const h = ersetzt.get(k);
    const neuer = h && h.saldo !== null && (!k.saldoDatum || zeitpunkt(h.saldoDatum) >= zeitpunkt(k.saldoDatum));
    konten.push(neuer ? { ...k, saldo: h.saldo, saldoDatum: h.saldoDatum, quelle: "bankhub", hubId: h.id, imHub: true } : { ...k, quelle: "surface", ...(h ? { imHub: true } : {}) });
  }
  for (const h of hub) if (gewaehlt.has(h.id) && !z.get(h.id).konto) konten.push({ name: h.name, bank: h.bank, nr: h.nr, saldo: h.saldo, saldoDatum: h.saldoDatum, quelle: "bankhub", hubId: h.id, imHub: true });
  return { ...stand, konten };
}

/**
 * Regeln, nach denen eine Buchung der gewählten Konten zählt (dieselben für die Prüfung, die Tagessummen und die Messung):
 * nicht bei Überweisungen zwischen gewählten Konten (IBAN der Gegenseite), an Konten, die nur vom Surface kommen
 * (letzte vier Ziffern), bei eingehenden Erträgen (Zinsen, Ausschüttungen), bei Wertpapiergeschäften (Stichwörter) und
 * bei Buchungen, die als keine Entnahme markiert sind.
 * art(u): null (nicht gewählt oder ohne Betrag), "umbuchung", "anSurface", "ertrag", "wertpapier", "intern", "markiert"
 * oder "zaehlt".
 * Der Nutzer kann die Zuordnung berichtigen; das geht jeder Regel vor:
 *   zuordnung: { Kennung der Buchung: "ertrag" (Eingang ist Zins, Dividende, Ausschüttung) | "fluss" (geht nach außen
 *              oder kommt von außen) | "intern" (bleibt im gemessenen Vermögen, zählt nicht) }
 *   ertragVon: Kennungen von Gegenseiten (quelleVon), deren Eingänge immer Ertrag sind
 * fest(u): Die Buchung ist vom Nutzer als Ertrag bestimmt (dann ohne Prüfung der Größe).
 */
export const quelleVon = (u) => kennung(String(u?.gegenpartei?.name ?? "").toLowerCase().replace(/\s+/g, " ").trim());
export function regeln(daten, { auswahl = [], surfaceNr = [], ausgenommen = [], zuordnung = {}, ertragVon = [] } = {}) {
  const alle = daten?.konten ?? [], gewaehlt = new Set(auswahl);
  const nachId = new Map(alle.map((k) => [k.konto_id, k]));
  const nachIban = new Map(alle.filter((k) => k.iban).map((k) => [ibanNorm(k.iban), k]));
  const ibanGewaehlt = new Set(alle.filter((k) => gewaehlt.has(k.konto_id) && k.iban).map((k) => ibanNorm(k.iban)));
  const surface = new Set(surfaceNr), aus = new Set(ausgenommen), hand = zuordnung ?? {}, quellen = new Set(ertragVon ?? []);
  const text = (k) => (k ? `${k.bank} ${nrVon(k.iban)}`.trim() : "");
  const vonQuelle = (u) => u.richtung === "eingang" && quellen.size > 0 && quellen.has(quelleVon(u));
  const fest = (u) => (hand[u.id] === "ertrag" && u.richtung === "eingang") || (!hand[u.id] && vonQuelle(u));
  const art = (u) => {
    if (!gewaehlt.has(u.konto_id) || !Number.isFinite(Number(u.betrag))) return null;
    const h = hand[u.id];
    if (h === "intern") return "intern";
    if (h === "ertrag" && u.richtung === "eingang") return "ertrag";
    if (h === "fluss") return aus.has(u.id) ? "markiert" : "zaehlt";
    const gi = ibanNorm(u.gegenpartei?.iban);
    if (gi && ibanGewaehlt.has(gi)) return "umbuchung";
    if (gi && !nachIban.has(gi) && surface.has(nrVon(gi))) return "anSurface";
    const t = buchungsText(u);
    if (vonQuelle(u) || (u.richtung === "eingang" && ERTRAG.test(t) && !HANDEL.test(t))) return "ertrag";
    if (WERTPAPIER.test(t)) return "wertpapier";
    if (aus.has(u.id)) return "markiert";
    return "zaehlt";
  };
  return { nachId, nachIban, text, art, fest };
}

/**
 * Tagessummen der Entnahmen aus dem Bank-Hub, in der Form des Datenstands vom Surface: [{ d, raus, rein }] bis heute,
 * dazu die Zählung (quelle "bankhub"). raus: was die gewählten Konten verlässt, rein: was von außen hereinkommt.
 * Gezählt wird im Jahr von heute. Reichen die Buchungen ins Vorjahr, beginnt die Zählung am 1. Januar, sonst mit der
 * ersten Buchung der gewählten Konten; dieser Tag steht immer darin (auch mit 0).
 */
export function hubTage(daten, { auswahl = [], surfaceNr = [], ausgenommen = [], heute, zuordnung = {}, ertragVon = [] } = {}) {
  const j0 = `${String(heute).slice(0, 4)}-01-01`;
  const { art } = regeln(daten, { auswahl, surfaceNr, ausgenommen, zuordnung, ertragVon });
  const zaehlung = { quelle: "bankhub", buchungen: 0, umbuchungen: 0, anSurface: 0, wertpapiere: 0, ertraege: 0, markiert: 0, dubletten: 0 };
  const nachTag = new Map();
  let erster = null;
  for (const u of daten?.umsaetze ?? []) {
    if (!u.buchungstag || u.buchungstag > heute) continue;
    const a = art(u);
    if (a === null) continue;
    if (!erster || u.buchungstag < erster) erster = u.buchungstag < j0 ? j0 : u.buchungstag;
    if (u.buchungstag < j0) continue;
    if (a !== "zaehlt") { zaehlung[{ umbuchung: "umbuchungen", intern: "umbuchungen", anSurface: "anSurface", wertpapier: "wertpapiere", ertrag: "ertraege", markiert: "markiert" }[a]]++; continue; }
    zaehlung.buchungen++;
    const t = nachTag.get(u.buchungstag) ?? { d: u.buchungstag, raus: 0, rein: 0 }, betrag = Math.abs(Number(u.betrag));
    if (u.richtung === "ausgang") t.raus += betrag; else t.rein += betrag;
    nachTag.set(u.buchungstag, t);
  }
  if (erster && !nachTag.has(erster)) nachTag.set(erster, { d: erster, raus: 0, rein: 0 });
  const tage = [...nachTag.values()].map((t) => ({ d: t.d, raus: cent(t.raus), rein: cent(t.rein) })).sort((x, y) => x.d.localeCompare(y.d));
  return { tage, zaehlung };
}

/** Je Hub-Konto die Summe der Buchungen nach dem Tag d bis einschließlich bis (Eingang positiv): zum Zurückrechnen des Kontostands. */
function spaeterJeKonto(daten, d, bis) {
  const spaeter = new Map();
  for (const u of daten?.umsaetze ?? []) {
    const b = Math.abs(Number(u.betrag));
    if (u.buchungstag > d && u.buchungstag <= bis && Number.isFinite(b)) spaeter.set(u.konto_id, (spaeter.get(u.konto_id) ?? 0) + (u.richtung === "ausgang" ? -b : b));
  }
  return spaeter;
}

/** Kurze Kennung einer Zeichenfolge (nicht umkehrbar genug für Geheimes; hier nur, um eine geänderte Kontenauswahl zu erkennen). */
function kennung(text) {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

/**
 * Messpunkt für die gemessene Rendite (siehe lib/messung.js), zum Tag der Bankdaten im Datenstand.
 * stand: Datenstand mit den Kontoständen aus dem Hub (mitBankhub) und den Assetklassen des Plans (wirksam).
 * Konten: Kontostände aus dem Hub werden um die Buchungen nach dem Tag der Bankdaten zurückgerechnet, damit Depots
 * und Konten zum selben Tag bewertet sind. Seit dem vorigen Punkt (vorher) zählt als Fluss nach außen, was die
 * Regeln als Entnahme oder Zufluss sehen (auch als „keine Entnahme“ Markiertes: Es hat die Konten verlassen).
 * Erträge (Zinsen, Ausschüttungen) sind Rendite und kein Fluss. Einem Papier werden sie zugeordnet, wenn ISIN oder
 * WKN im Text steht und der Betrag höchstens 15 % seines Werts ist; ohne Papier mit „Zins“ im Text als Zinsen der
 * Konten (höchstens 2 % der Kontostände). Was sich so nicht zuordnen lässt, zählt zur Rendite zusammen, aber zu
 * keiner Klasse (ausOhne). Ein „Ertrag“ über 5 % des ganzen Werts gilt als Geld von außen.
 * seit: Tag, ab dem die Buchungen geladen sind. Liegt der vorige Punkt davor oder haben sich die gemessenen Konten
 * geändert, beginnt die Messung mit diesem Punkt neu (neu: 1). Ergebnis ohne IBANs und ohne Texte.
 */
export function messpunkt(stand, daten, { auswahl = [], surfaceNr = [], vorher = null, seit = null, heute = null, zuordnung = {}, ertragVon = [] } = {}) {
  const d = String(stand.heute).slice(0, 10), bis = heute && heute > d ? heute : d;
  const { art, fest } = regeln(daten, { auswahl, surfaceNr, ausgenommen: [], zuordnung, ertragVon });
  const pos = {}, wkn = new Map();
  let dep = 0;
  for (const depot of stand.depots ?? []) for (const p of depot.positionen ?? []) {
    dep += p.wert ?? 0;
    if (!p.isin) continue;
    const x = pos[p.isin] ?? [0, 0, SCHLUESSEL[p.klasse] ?? "sonstiges"];
    x[0] += p.anzahl ?? 0; x[1] = cent(x[1] + (p.wert ?? 0)); pos[p.isin] = x;
    if (p.wkn) wkn.set(String(p.wkn).toUpperCase(), p.isin);
  }
  const spaeter = spaeterJeKonto(daten, d, bis);
  let kon = 0;
  const teile = [];
  for (const k of stand.konten ?? []) { kon += (k.saldo ?? 0) - (k.hubId ? spaeter.get(k.hubId) ?? 0 : 0); teile.push(k.hubId ? `h${k.hubId}` : `k${k.nr ?? k.name}`); }
  for (const depot of stand.depots ?? []) teile.push(`d${depot.nr ?? depot.name}`);
  const p = { d, dep: cent(dep), kon: cent(kon), s: kennung(teile.sort().join("|")), pos, nf: 0 };
  if (!vorher || vorher.s !== p.s || (seit && vorher.d < seit)) { p.neu = 1; return p; }
  const bekannt = new Set([...Object.keys(pos), ...Object.keys(vorher.pos ?? {})]);
  const aus = {};
  let nf = 0, zins = 0, ausOhne = 0;
  for (const u of daten?.umsaetze ?? []) {
    if (!u.buchungstag || u.buchungstag <= vorher.d || u.buchungstag > d) continue;
    const a = art(u), b = Math.abs(Number(u.betrag));
    if (a === "zaehlt") nf += u.richtung === "ausgang" ? b : -b;
    else if (a === "ertrag") {
      const text = buchungsText(u).toUpperCase();
      const isin = (text.match(/[A-Z]{2}[A-Z0-9]{9}[0-9]/g) ?? []).find((x) => bekannt.has(x))
        ?? [...wkn].find(([w]) => new RegExp(`(^|[^A-Z0-9])${w.replace(/[^A-Z0-9]/g, "")}([^A-Z0-9]|$)`).test(text))?.[1] ?? null;
      const wertVorher = isin ? vorher.pos?.[isin]?.[1] ?? 0 : 0;
      if (isin && wertVorher > 0 && b <= 0.15 * wertVorher) aus[isin] = cent((aus[isin] ?? 0) + b);
      else if (!isin && /zins/i.test(text) && b <= 0.02 * Math.max(0, vorher.kon ?? 0)) zins += b;
      else if (fest(u) || b <= ERTRAG_HOECHSTENS * Math.max(0, (vorher.dep ?? 0) + (vorher.kon ?? 0))) ausOhne += b;
      else nf -= b;
    }
  }
  p.nf = cent(nf);
  if (Object.keys(aus).length) p.aus = aus;
  if (zins) p.zins = cent(zins);
  if (ausOhne) p.ausOhne = cent(ausOhne);
  return p;
}

/**
 * Umfang der Gesamtrendite. Der Nutzer kann Depots und Konten ausnehmen (ohne: Kennungen, siehe kontoKennung und
 * depotKennung in lib/messung.js), etwa wenn sein Startwert nur für eine Bank gilt. Startwert, Endwert und Geldflüsse
 * gelten dann für dieselben Depots und Konten: Geld an ein ausgenommenes eigenes Konto ist ein Abfluss, Geld von dort
 * ein Zufluss. stand: Datenstand mit den Kontoständen aus dem Hub (mitBankhub).
 * Ergebnis: auswahl (gewählte Hub-Konten im Umfang), surfaceNr (Konten nur vom Surface im Umfang), konten (Konten des
 * Datenstands im Umfang), punkt { d, dep, kon } (Wert im Umfang zum Tag der Bankdaten; Kontostände aus dem Hub wie im
 * Messpunkt auf diesen Tag zurückgerechnet).
 */
export function imUmfang(stand, daten, { auswahl = [], surfaceNr = [], ohne = [], heute = null } = {}) {
  const aus = new Set(ohne ?? []), d = String(stand.heute).slice(0, 10), bis = heute && heute > d ? heute : d;
  const spaeter = spaeterJeKonto(daten, d, bis);
  const hubKennung = new Map((daten?.konten ?? []).map((k) => [k.konto_id, kontoKennung({ nr: nrVon(k.iban), name: k.produkt || k.name || "Konto" })]));
  const konten = (stand.konten ?? []).filter((k) => !aus.has(kontoKennung(k)));
  let dep = 0, kon = 0;
  for (const depot of stand.depots ?? []) if (!aus.has(depotKennung(depot))) for (const p of depot.positionen ?? []) dep += p.wert ?? 0;
  for (const k of konten) kon += (k.saldo ?? 0) - (k.hubId ? spaeter.get(k.hubId) ?? 0 : 0);
  return { auswahl: auswahl.filter((id) => !aus.has(hubKennung.get(id))), surfaceNr: surfaceNr.filter((nr) => !aus.has(kontoKennung({ nr }))), konten, punkt: { d, dep: cent(dep), kon: cent(kon) } };
}

/**
 * Wertpapiergeschäfte auf den gewählten Konten nach dem Tag seit (dem Tag des Depotbestands vom Surface). Zwischen zwei
 * Abgleichen rechnet die App die Depots mit Kursen fort, kennt aber nur die Stückzahlen vom letzten Abgleich: Nach einem
 * Kauf oder Verkauf stimmen sie erst nach dem nächsten Abgleich wieder. Ergebnis: { seit, anzahl, letzter }.
 */
export function wertpapierSeit(daten, { auswahl = [], surfaceNr = [], seit, zuordnung = {}, ertragVon = [] } = {}) {
  const gewaehlt = new Set(auswahl), { art } = regeln(daten, { auswahl, surfaceNr, ausgenommen: [], zuordnung, ertragVon });
  let anzahl = 0, letzter = null;
  for (const u of daten?.umsaetze ?? []) {
    if (!gewaehlt.has(u.konto_id) || !(u.buchungstag > seit) || art(u) !== "wertpapier") continue;
    anzahl++; if (!letzter || u.buchungstag > letzter) letzter = u.buchungstag;
  }
  return { seit, anzahl, letzter };
}

/** Das Jahr mit Startwert, in dessen Zeitraum der Tag d fällt (nach seinem Stichtag, bis zum Stichtag des Folgejahrs); sonst null. */
export function jahrZuTag(start, d) {
  let treffer = null;
  for (const j of Object.keys(start ?? {}).sort()) { const n = start[String(Number(j) + 1)]; if (start[j].d < d && (!n || d <= n.d)) treffer = j; }
  return treffer;
}

/** Ein als Ertrag erkannter Eingang über diesem Anteil des ganzen Werts gilt als Geld von außen (kein Ertrag ist so groß). */
const ERTRAG_HOECHSTENS = 0.05;

/**
 * Gesamtrendite zwischen zwei Stichtagen aus Startwert, Endwert und den Geldflüssen dazwischen.
 * start, ende: { d, wert } (Wert von Depots und Konten zusammen). Geldflüsse: Buchungen der gewählten Konten nach
 * start.d bis ende.d, die nach den Regeln nach außen gehen oder von außen kommen (auch als „keine Entnahme“
 * Markiertes; Zinsen und Ausschüttungen nicht, sie sind Ertrag).
 * Gewinn = Endwert − Startwert + Abflüsse − Zuflüsse. Rendite = Gewinn geteilt durch das im Schnitt gebundene Kapital:
 * Startwert, ab ihrem Buchungstag vermehrt um jeden Zufluss und vermindert um jeden Abfluss.
 * Ergebnis: { von, bis, tage, start, ende, zu, ab, ertraege (erkannte Zinsen und Ausschüttungen, im Gewinn enthalten),
 * gewinn, kapital, rendite (null, wenn nicht rechenbar), buchungen,
 * ersteBuchung (früheste geladene Buchung der gewählten Konten: liegt sie deutlich nach von, fehlen Geldflüsse) }.
 * zuordnung, ertragVon: Berichtigungen des Nutzers (siehe regeln).
 * uebertraege: Depotüberträge von Hand [{ id, d, wert, ab }] (siehe lib/messung.js). Im Zeitraum zählen sie wie ein
 * Geldfluss ihres Tages: Zugang als Zufluss, Abgang als Abfluss. Dann steht im Ergebnis ueber { zu, ab, anzahl } (in
 * zu und ab enthalten) und in der Liste je Übertrag ein Eintrag mit ueber: Kennung.
 * einzeln: dazu liste { zu, ab, ertraege, intern } mit den einzelnen Buchungen (Kennung, Tag, Betrag, Konto, Gegenseite,
 * Zweck, hand: Zuordnung von Hand, regel: Ertrag nach Gegenseite, quelle: Kennung der Gegenseite), nach Tag geordnet;
 * intern enthält nur, was der Nutzer selbst so zugeordnet hat. Dazu quellen: die Gegenseiten, deren Eingänge als
 * Ertrag gelten, mit Namen, soweit eine Buchung ihn zeigt. Die Liste ist nur zum Ansehen auf dem Gerät gedacht und
 * wird nirgends abgelegt.
 */
export function jahresrendite(daten, { start, ende, auswahl = [], surfaceNr = [], einzeln = false, zuordnung = {}, ertragVon = [], uebertraege = [] } = {}) {
  const T = tageZwischen(start.d, ende.d);
  if (!(T > 0) || !(start.wert > 0)) return null;
  const { art, fest, nachId, nachIban, text } = regeln(daten, { auswahl, surfaceNr, ausgenommen: [], zuordnung, ertragVon });
  const liste = einzeln ? { zu: [], ab: [], ertraege: [], intern: [] } : null, quellen = new Map((ertragVon ?? []).map((q) => [q, { quelle: q, wer: null, anzahl: 0 }]));
  const eintrag = (u, b) => { const eigen = nachIban.get(ibanNorm(u.gegenpartei?.iban)), hand = zuordnung?.[u.id] ?? null, q = quelleVon(u);
    return { id: u.id, tag: u.buchungstag, betrag: cent(b), richtung: u.richtung, konto: text(nachId.get(u.konto_id)), wer: (eigen ? text(eigen) : u.gegenpartei?.name) || "ohne Angabe",
      zweck: String(u.verwendungszweck ?? "").replace(/\s+/g, " ").trim().slice(0, 90), hand, regel: !hand && u.richtung === "eingang" && quellen.has(q), quelle: q }; };
  let zu = 0, ab = 0, gewichtet = 0, buchungen = 0, ertraege = 0, erste = null;
  for (const u of daten?.umsaetze ?? []) {
    const a = u.buchungstag ? art(u) : null, b = Math.abs(Number(u.betrag));
    if (a === null || !Number.isFinite(b)) continue;
    if (!erste || u.buchungstag < erste) erste = u.buchungstag;
    if (u.buchungstag <= start.d || u.buchungstag > ende.d) continue;
    const f = a === "zaehlt" ? (u.richtung === "ausgang" ? b : -b) : a === "ertrag" && !fest(u) && b > ERTRAG_HOECHSTENS * start.wert ? -b : 0; // hinaus positiv
    if (liste && u.richtung === "eingang" && quellen.has(quelleVon(u))) { const q = quellen.get(quelleVon(u)); q.anzahl++; q.wer ??= u.gegenpartei?.name || "ohne Angabe"; }
    if (!f) {
      if (a === "ertrag") { ertraege += b; liste?.ertraege.push(eintrag(u, b)); } else if (a === "intern") liste?.intern.push(eintrag(u, b));
      continue;
    }
    buchungen++;
    if (f > 0) ab += f; else zu -= f;
    liste?.[f > 0 ? "ab" : "zu"].push(eintrag(u, b));
    gewichtet += f * (T - tageZwischen(start.d, u.buchungstag)) / T;
  }
  const ueber = { zu: 0, ab: 0, anzahl: 0 };
  for (const x of uebertraege ?? []) {
    if (!(x?.wert > 0) || !x.d || x.d <= start.d || x.d > ende.d) continue;
    const f = x.ab ? x.wert : -x.wert; // hinaus positiv
    ueber.anzahl++;
    if (f > 0) { ab += f; ueber.ab += f; } else { zu -= f; ueber.zu -= f; }
    gewichtet += f * (T - tageZwischen(start.d, x.d)) / T;
    liste?.[f > 0 ? "ab" : "zu"].push({ ueber: x.id, tag: x.d, betrag: cent(x.wert), richtung: x.ab ? "ausgang" : "eingang", konto: "", wer: "Depotübertrag", zweck: "", hand: null, regel: false, quelle: null });
  }
  const gewinn = ende.wert - start.wert + ab - zu, kapital = start.wert - gewichtet;
  if (liste) for (const l of Object.values(liste)) l.sort((x, y) => x.tag.localeCompare(y.tag) || y.betrag - x.betrag);
  return { ...(liste ? { liste, quellen: [...quellen.values()] } : {}), von: start.d, bis: ende.d, tage: T, start: cent(start.wert), ende: cent(ende.wert), zu: cent(zu), ab: cent(ab), ertraege: cent(ertraege), gewinn: cent(gewinn), kapital: cent(kapital),
    rendite: kapital > 0 ? gewinn / kapital : null, buchungen, ersteBuchung: erste, ...(ueber.anzahl ? { ueber: { zu: cent(ueber.zu), ab: cent(ueber.ab), anzahl: ueber.anzahl } } : {}) };
}

/**
 * Gesamtrendite je Jahr mit Startwert. start: { "2026": { d, wert }, … } (vom Nutzer eingetragen, Wert von Depots und
 * Konten zum Jahresbeginn). Ein Jahr endet am Startwert des Folgejahrs (dann fest: 1); das laufende Jahr (das Jahr
 * des Messpunkts) am Messpunkt, also „bisher“. Gerechnet wird nur, wenn die Buchungen bis zum Startwert zurück
 * geladen sind (geladenSeit); sonst bleibt das letzte Ergebnis stehen (jahreAlt), solange der Startwert derselbe ist.
 * Beim laufenden Jahr steht als Probe dabei, welche Kontostände sich für den Stichtag zurückrechnen lassen.
 * Zählen nicht alle Depots und Konten zur Gesamtrendite, kommen punkt, auswahl, surfaceNr und konten aus imUmfang.
 */
export function jahreMitStart(daten, { start = {}, jahreAlt = {}, punkt, auswahl = [], surfaceNr = [], geladenSeit = null, konten = [], heute = null, zuordnung = {}, ertragVon = [], uebertraege = [] } = {}) {
  const jahre = {}, jetzt = Number(String(punkt.d).slice(0, 4));
  for (const j of Object.keys(start).sort()) {
    const s = start[j], n = start[String(Number(j) + 1)];
    const ende = n ? { d: n.d, wert: n.wert } : Number(j) === jetzt ? { d: punkt.d, wert: punkt.dep + punkt.kon } : null;
    const r = ende && (!geladenSeit || s.d >= geladenSeit) ? jahresrendite(daten, { start: s, ende, auswahl, surfaceNr, zuordnung, ertragVon, uebertraege }) : null;
    if (r) jahre[j] = { ...r, ...(n ? { fest: 1 } : { probe: kontenAm(daten, konten, s.d, heute) }) };
    else if (jahreAlt[j] && jahreAlt[j].von === s.d && jahreAlt[j].start === cent(s.wert)) jahre[j] = jahreAlt[j];
  }
  return jahre;
}

/**
 * Probe für den Startwert: die Kontostände der Hub-Konten am Tag d, aus dem heutigen Stand und allen Buchungen danach
 * zurückgerechnet. konten: Konten des Datenstands mit hubId (aus mitBankhub). Stimmen sie mit dem Kontoauszug überein,
 * sind die Buchungen im Hub seit d vollständig. Ergebnis: [{ name, bank, nr, saldo }].
 */
export function kontenAm(daten, konten, d, heute) {
  const spaeter = new Map();
  for (const u of daten?.umsaetze ?? []) {
    const b = Math.abs(Number(u.betrag));
    if (u.buchungstag > d && (!heute || u.buchungstag <= heute) && Number.isFinite(b)) spaeter.set(u.konto_id, (spaeter.get(u.konto_id) ?? 0) + (u.richtung === "ausgang" ? -b : b));
  }
  return (konten ?? []).filter((k) => k.hubId).map((k) => ({ name: k.name, bank: k.bank ?? null, nr: k.nr ?? null, saldo: cent((k.saldo ?? 0) - (spaeter.get(k.hubId) ?? 0)) }));
}

/**
 * Weg der Entnahmen in einem Jahr bis heute. Betrachtet werden die Abflüsse der gewählten Konten, ohne Überweisungen
 * zwischen ihnen (erkannt an der IBAN der Gegenseite) und ohne Wertpapiergeschäfte – also das, was das Vermögen verlässt.
 * Der Hauptweg ist von -> an (Kennungen); ohne Angabe der Weg zu einem eigenen Konto mit der größten Summe (vorgeschlagen).
 * tage: Tagessummen aus dem Datenstand vom Surface (bisher gezählt), zum Vergleich je Monat.
 * ausgenommen: Kennungen von Buchungen, die als „keine Entnahme“ markiert sind; sie zählen nicht und stehen in markiert.
 * surfaceNr: letzte vier Ziffern der Konten, die nur vom Surface kommen (etwa einer Bank ohne Freigabe im Hub). Sie
 * gehören zum Vermögen; eine Überweisung dorthin bleibt im Vermögen und zählt nicht (erkannt an den letzten vier Ziffern).
 * Ergebnis ohne IBANs; Namen der Empfänger nur bei Abflüssen an fremde Konten (zum Ansehen auf dem Gerät).
 */
export function entnahmeWege(daten, { auswahl = [], von = null, an = null, jahr, heute, tage = [], surfaceNr = [], ausgenommen = [], zuordnung = {}, ertragVon = [] } = {}) {
  const { nachId, nachIban, text, art } = regeln(daten, { auswahl, surfaceNr, ausgenommen, zuordnung, ertragVon });
  const j = String(jahr), bisMonat = Number(String(heute).slice(5, 7));
  const monate = Array.from({ length: bisMonat }, (_, i) => ({ monat: `${j}-${String(i + 1).padStart(2, "0")}`, bisher: 0, abfluss: 0, weg: 0, andere: 0 }));
  for (const t of tage ?? []) if (String(t.d).startsWith(j) && t.d <= heute && monate[Number(t.d.slice(5, 7)) - 1]) monate[Number(t.d.slice(5, 7)) - 1].bisher += t.raus ?? 0;

  const zaehlung = { buchungen: 0, umbuchungen: 0, anSurface: 0, wertpapiere: 0, ohneIban: 0, markiert: 0 };
  const markiert = [], buchungen = [];
  for (const u of daten?.umsaetze ?? []) {
    if (u.richtung !== "ausgang" || !String(u.buchungstag ?? "").startsWith(j) || u.buchungstag > heute) continue;
    const a = art(u);
    if (a === null) continue;
    const gi = ibanNorm(u.gegenpartei?.iban), betrag = Math.abs(Number(u.betrag));
    const ziel = gi ? nachIban.get(gi) ?? null : null, anText = ziel ? text(ziel) : u.gegenpartei?.name || "Empfänger ohne Angabe";
    if (a === "umbuchung" || a === "intern") { zaehlung.umbuchungen++; continue; }
    if (a === "anSurface") { zaehlung.anSurface++; continue; }
    if (a === "wertpapier") { zaehlung.wertpapiere++; continue; }
    if (a === "markiert") { zaehlung.markiert++; markiert.push({ id: u.id, tag: u.buchungstag, betrag: cent(betrag), vonText: text(nachId.get(u.konto_id)), anText }); continue; }
    if (!gi) zaehlung.ohneIban++;
    zaehlung.buchungen++;
    buchungen.push({ id: u.id, tag: u.buchungstag, betrag, von: u.konto_id, an: ziel?.konto_id ?? null, anText });
  }

  // Wege: an eigene Konten einzeln, an fremde Empfänger je Absender zusammen
  const wege = new Map();
  for (const b of buchungen) {
    const key = `${b.von}>${b.an ?? "fremd"}`;
    const w = wege.get(key) ?? { von: b.von, an: b.an, vonText: text(nachId.get(b.von)), anText: b.an ? b.anText : "fremde Empfänger", summe: 0, anzahl: 0 };
    w.summe += b.betrag; w.anzahl++; wege.set(key, w);
  }
  const liste = [...wege.values()].map((w) => ({ ...w, summe: cent(w.summe) })).sort((a, b) => b.summe - a.summe);
  let haupt = null;
  if (von && an) haupt = { von, an, vonText: text(nachId.get(von)), anText: text(nachId.get(an)), vorgeschlagen: false };
  else { const w = liste.find((x) => x.an); if (w) haupt = { von: w.von, an: w.an, vonText: w.vonText, anText: w.anText, vorgeschlagen: true }; }

  const andere = [];
  for (const b of buchungen) {
    const m = monate[Number(b.tag.slice(5, 7)) - 1];
    const aufWeg = !!haupt && b.von === haupt.von && b.an === haupt.an;
    m.abfluss += b.betrag;
    if (aufWeg) m.weg += b.betrag; else { m.andere += b.betrag; andere.push({ id: b.id, tag: b.tag, betrag: cent(b.betrag), vonText: text(nachId.get(b.von)), anText: b.anText }); }
  }
  for (const m of monate) for (const k of ["bisher", "abfluss", "weg", "andere"]) m[k] = cent(m[k]);
  const summe = Object.fromEntries(["bisher", "abfluss", "weg", "andere"].map((k) => [k, cent(monate.reduce((s, m) => s + m[k], 0))]));
  const groessteZuerst = (a, b) => b.betrag - a.betrag || (a.tag < b.tag ? 1 : a.tag > b.tag ? -1 : 0);
  andere.sort(groessteZuerst); markiert.sort(groessteZuerst);
  summe.markiert = cent(markiert.reduce((s, m) => s + m.betrag, 0));
  return { jahr: Number(j), monate, wege: liste, hauptweg: haupt, andere, markiert, summe, zaehlung };
}
