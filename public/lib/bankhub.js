// Bank-Hub in Tragweite: Konten zuordnen, Kontostände übernehmen und den Weg der Entnahmen prüfen.
// Nur Rechnung, ohne Netz und ohne Oberfläche (in Node getestet). Geladen wird über das Modul des Bank-Hubs
// (MODUL, Schnittstelle bankhub-anbindung/1). Was es liefert, enthält IBANs, Empfänger und Buchungstexte: Das bleibt
// im Speicher des Geräts. Abgelegt wird hier nur, was auch der Datenstand vom Surface hat (Bank, letzte vier Ziffern,
// Kontostand), und im Plan die Kennungen der gewählten Konten.

/** Adresse des Moduls; gleiche Adresse wie Tragweite (…github.io), deshalb mit script-src 'self' erlaubt. */
export const MODUL = "/bankhub/lib/anbindung-v1.js";
/**
 * Wertpapiergeschäfte zählen nicht als Entnahme. Dieselben Stichwörter wie im Programm auf dem Surface (WERTPAPIER,
 * WP-ABRECHNUNG, ORDERABRECHNUNG, DEPOT), dazu „Effekten“ wie im Bank-Hub; gesucht in Name der Gegenseite,
 * Verwendungszweck und Buchungsart, auch mitten im Wort (wie dort).
 */
export const WERTPAPIER = /effekten|wertpapier|wp-abrechnung|orderabrechnung|depot/i;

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
 * Jedes Konto trägt quelle: "bankhub" oder "surface".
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
    konten.push(neuer ? { ...k, saldo: h.saldo, saldoDatum: h.saldoDatum, quelle: "bankhub" } : { ...k, quelle: "surface" });
  }
  for (const h of hub) if (gewaehlt.has(h.id) && !z.get(h.id).konto) konten.push({ name: h.name, bank: h.bank, nr: h.nr, saldo: h.saldo, saldoDatum: h.saldoDatum, quelle: "bankhub" });
  return { ...stand, konten };
}

/**
 * Regeln, nach denen eine Buchung der gewählten Konten zählt (dieselben für die Prüfung und die Tagessummen):
 * nicht bei Überweisungen zwischen gewählten Konten (IBAN der Gegenseite), an Konten, die nur vom Surface kommen
 * (letzte vier Ziffern), bei Wertpapiergeschäften (Stichwörter) und bei Buchungen, die als keine Entnahme markiert sind.
 * art(u): null (nicht gewählt oder ohne Betrag), "umbuchung", "anSurface", "wertpapier", "markiert" oder "zaehlt".
 */
function regeln(daten, { auswahl = [], surfaceNr = [], ausgenommen = [] } = {}) {
  const alle = daten?.konten ?? [], gewaehlt = new Set(auswahl);
  const nachId = new Map(alle.map((k) => [k.konto_id, k]));
  const nachIban = new Map(alle.filter((k) => k.iban).map((k) => [ibanNorm(k.iban), k]));
  const ibanGewaehlt = new Set(alle.filter((k) => gewaehlt.has(k.konto_id) && k.iban).map((k) => ibanNorm(k.iban)));
  const surface = new Set(surfaceNr), aus = new Set(ausgenommen);
  const text = (k) => (k ? `${k.bank} ${nrVon(k.iban)}`.trim() : "");
  const art = (u) => {
    if (!gewaehlt.has(u.konto_id) || !Number.isFinite(Number(u.betrag))) return null;
    const gi = ibanNorm(u.gegenpartei?.iban);
    if (gi && ibanGewaehlt.has(gi)) return "umbuchung";
    if (gi && !nachIban.has(gi) && surface.has(nrVon(gi))) return "anSurface";
    if (WERTPAPIER.test(`${u.gegenpartei?.name ?? ""} ${u.verwendungszweck ?? ""} ${u.buchungsart ?? ""}`)) return "wertpapier";
    if (aus.has(u.id)) return "markiert";
    return "zaehlt";
  };
  return { nachId, nachIban, text, art };
}

/**
 * Tagessummen der Entnahmen aus dem Bank-Hub, in der Form des Datenstands vom Surface: [{ d, raus, rein }] bis heute,
 * dazu die Zählung (quelle "bankhub"). raus: was die gewählten Konten verlässt, rein: was von außen hereinkommt.
 * Gezählt wird im Jahr von heute. Reichen die Buchungen ins Vorjahr, beginnt die Zählung am 1. Januar, sonst mit der
 * ersten Buchung der gewählten Konten; dieser Tag steht immer darin (auch mit 0).
 */
export function hubTage(daten, { auswahl = [], surfaceNr = [], ausgenommen = [], heute } = {}) {
  const j0 = `${String(heute).slice(0, 4)}-01-01`;
  const { art } = regeln(daten, { auswahl, surfaceNr, ausgenommen });
  const zaehlung = { quelle: "bankhub", buchungen: 0, umbuchungen: 0, anSurface: 0, wertpapiere: 0, markiert: 0, dubletten: 0 };
  const nachTag = new Map();
  let erster = null;
  for (const u of daten?.umsaetze ?? []) {
    if (!u.buchungstag || u.buchungstag > heute) continue;
    const a = art(u);
    if (a === null) continue;
    if (!erster || u.buchungstag < erster) erster = u.buchungstag < j0 ? j0 : u.buchungstag;
    if (u.buchungstag < j0) continue;
    if (a !== "zaehlt") { zaehlung[{ umbuchung: "umbuchungen", anSurface: "anSurface", wertpapier: "wertpapiere", markiert: "markiert" }[a]]++; continue; }
    zaehlung.buchungen++;
    const t = nachTag.get(u.buchungstag) ?? { d: u.buchungstag, raus: 0, rein: 0 }, betrag = Math.abs(Number(u.betrag));
    if (u.richtung === "ausgang") t.raus += betrag; else t.rein += betrag;
    nachTag.set(u.buchungstag, t);
  }
  if (erster && !nachTag.has(erster)) nachTag.set(erster, { d: erster, raus: 0, rein: 0 });
  const tage = [...nachTag.values()].map((t) => ({ d: t.d, raus: cent(t.raus), rein: cent(t.rein) })).sort((x, y) => x.d.localeCompare(y.d));
  return { tage, zaehlung };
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
export function entnahmeWege(daten, { auswahl = [], von = null, an = null, jahr, heute, tage = [], surfaceNr = [], ausgenommen = [] } = {}) {
  const { nachId, nachIban, text, art } = regeln(daten, { auswahl, surfaceNr, ausgenommen });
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
    if (a === "umbuchung") { zaehlung.umbuchungen++; continue; }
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
