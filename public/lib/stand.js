// Portfolio – aus dem entschlüsselten Datenstand wird das, was die Oberfläche zeigt. Rein (ohne DOM), getestet.
// Gerechnet wird in lib/rechnung.js aus den Rohdaten; hier wird für die Anzeige aufbereitet.
import { rechne } from "./rechnung.js";

const NBSP = " ";
const nfInt = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 0 });

export function eur(n) {
  if (n === null || n === undefined || Number.isNaN(n)) return "–";
  return nfInt.format(Math.round(n)) + NBSP + "€";
}
/** Anteil als Prozent: unter 10 % mit einer Nachkommastelle. */
export function prozent(x) {
  if (x === null || x === undefined || !Number.isFinite(x)) return "–";
  const p = x * 100;
  return new Intl.NumberFormat("de-DE", { minimumFractionDigits: Math.abs(p) < 10 ? 1 : 0, maximumFractionDigits: Math.abs(p) < 10 ? 1 : 0 }).format(p) + NBSP + "%";
}
/** "2026-12-07" oder "2026-12-07T21:37:05" -> "07.12.2026" */
export function datum(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso ?? ""));
  return m ? `${m[3]}.${m[2]}.${m[1]}` : "";
}
/** "2026-12-07T21:37:05" -> "07.12.2026, 21:37" (Ortszeit des Surface, wie geschrieben) */
export function zeitpunkt(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(String(iso ?? ""));
  return m ? `${m[3]}.${m[2]}.${m[1]}, ${m[4]}:${m[5]}` : datum(iso);
}
/** Ganze Tage zwischen zwei Kalendertagen (ISO-Texte), nie negativ. */
export function tageZwischen(vonIso, bisIso) {
  const a = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(vonIso ?? "")), b = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(bisIso ?? ""));
  if (!a || !b) return 0;
  const d = (Date.UTC(+b[1], +b[2] - 1, +b[3]) - Date.UTC(+a[1], +a[2] - 1, +a[3])) / 86400000;
  return Math.max(0, Math.round(d));
}
export function alterText(tage) {
  if (tage <= 0) return "heute";
  if (tage === 1) return "gestern";
  return `vor ${tage} Tagen`;
}

/** Anteil mit Vorzeichen, für Gewinne und Verluste: +12,3 % */
export function prozentVz(x) {
  if (x === null || x === undefined || !Number.isFinite(x)) return "–";
  return (x > 0 ? "+" : x < 0 ? "−" : "") + new Intl.NumberFormat("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(Math.abs(x * 100)) + NBSP + "%";
}
/** Betrag ohne Währungszeichen (für Tabellen). */
export function zahl(n) {
  if (n === null || n === undefined || Number.isNaN(n)) return "–";
  return nfInt.format(Math.round(n)).replace("-", "−");
}
/** "2026-11" -> "11.2026" */
export function monat(ym) {
  const m = /^(\d{4})-(\d{2})/.exec(String(ym ?? ""));
  return m ? `${m[2]}.${m[1]}` : "";
}

/** "2031-07" -> "07/2031" */
export function monatJahr(iso) {
  const m = /^(\d{4})-(\d{2})/.exec(String(iso ?? ""));
  return m ? `${m[2]}/${m[1]}` : "";
}

/** Größter Fehlbetrag einer Lücke: in heutiger Kaufkraft (real) oder in Euro von dann. */
export const fehlbetrag = (l, real = true) => (real ? l.max / (l.preis || 1) : l.max);

/** Prüft, ob der Datenstand das erwartete Format hat. */
/** Erfolgsquote als ganze Prozentzahl; knapp unter 100 % und knapp über 0 % werden nicht zu „100“ oder „0“ gerundet. */
export function quoteText(q) {
  const p = Math.round(q * 100);
  return q < 1 && p === 100 ? 99 : q > 0 && p === 0 ? 1 : p;
}

export function pruefe(stand) {
  if (!stand || typeof stand !== "object") return "Der Datenstand ist leer.";
  if (stand.v !== 1) return "Der Datenstand stammt von einer neueren Programmversion. Bitte die App neu laden.";
  if (!stand.plan || !Array.isArray(stand.depots) || !Array.isArray(stand.konten) || !stand.heute)
    return "Der Datenstand ist unvollständig. Bitte das Programm auf dem Surface erneut starten.";
  return null;
}

/** Die Rechnung zu einem Datenstand (je Datenstand nur einmal gerechnet). */
const gerechnet = new WeakMap();
export function ergebnis(stand) {
  let r = gerechnet.get(stand);
  if (!r) { r = rechne(stand); gerechnet.set(stand, r); }
  return r;
}

/** Wörter für Ereignisse im Plan: Einzahl und Mehrzahl. */
export const EREIGNIS_WORT = {
  tilgung: ["Tilgung", "Tilgungen"], anschluss: ["Anschlussfinanzierung", "Anschlussfinanzierungen"], zwischen: ["Zwischenfinanzierung", "Zwischenfinanzierungen"],
  abloesung: ["Ablösung", "Ablösungen"], zufluss: ["Zufluss", "Zuflüsse"], abfluss: ["Abfluss", "Abflüsse"],
};

/**
 * Abteilung „Überblick“: Vermögen, Darlehen, das Alter der Bankdaten und die Kennzahlen der Entnahme im Monat (für den
 * Satz unter der Jahreskarte). Das Urteil über die Entnahmen kommt aus entnahmenJahr, die Reichweite direkt aus der Rechnung.
 */
export function ueberblick(stand, heuteIso) {
  const e = ergebnis(stand);
  const entnahmen = {
    ist: e.istPortfolioMonat ?? null, plan: e.planPortfolioMonat, seit: e.istSeit ?? null, rechnung: e.istRechnung,
    bedarf: e.bedarfMonat, einnahmen: e.einnahmenMonat, korrekturBis: e.korrektur?.bis ?? null, planAb: e.stufen?.[0]?.monat ?? null,
  };
  const bankTag = String(stand.bankdaten ?? stand.erstellt ?? "").slice(0, 10);
  return { gesamt: e.gesamt, schulden: e.schuldenHeute ?? 0, netto: e.nettoVermoegen ?? e.gesamt, entnahmen, tageAlt: tageZwischen(bankTag, heuteIso) };
}

/**
 * Entnahmen im laufenden Kalenderjahr gegen den Plan, für die Jahreskurve. Gezählt wird wie bei der Ist-Entnahme im
 * Monat (brutto oder netto, gezählt ab dem ersten Tag mit Daten), die von Hand vorgegebene Korrektur anteilig nach
 * Tagen. Der Plan kommt je Monat aus der Rechnung (bis heute nach den Eingaben, danach aus der Hochrechnung) und wird
 * gleichmäßig auf die Tage verteilt: je Tag ein Zwölftel des Jahres, also Monatsplan × 12 / Tage im Jahr. Ändert sich
 * der Plan im Jahr nicht, ist das der Monatsplan gleichmäßig über das Jahr. Beginnt die Zählung erst in diesem Jahr,
 * beginnt auch der Plan erst dann. Tage zählen ab dem 1. Januar (Index 0).
 * planMonate: Plan je Monat (12 Werte), planMonat: der Plan des laufenden Monats, planKurve: Plan aufsummiert je Tag.
 * planSchnitt: Plan im Monat im Schnitt seit Beginn der Zählung (passt zu soll); planAbschnitte: Monate gleichen Plans
 * ab dem Monat, in dem die Zählung beginnt ({ von, bis, betrag }, Monate 1–12).
 * Ergebnis null, solange es keine gezählten Entnahmen gibt.
 */
export function entnahmenJahr(stand) {
  const e = ergebnis(stand);
  if (!e.istSeit) return null;
  const heute = String(e.heute).slice(0, 10), jahr = Number(heute.slice(0, 4)), j0 = `${jahr}-01-01`;
  const tageJahr = tageZwischen(j0, `${jahr}-12-31`) + 1, idx = (iso) => tageZwischen(j0, iso);
  const start = e.istSeit > j0 ? String(e.istSeit).slice(0, 10) : j0, s = idx(start), h = idx(heute);
  const brutto = e.istRechnung !== "netto", korr = e.korrektur;
  const tag = new Array(h + 1).fill(0), monate = Array.from({ length: 12 }, (_, i) => ({ monat: `${jahr}-${String(i + 1).padStart(2, "0")}`, raus: 0, rein: 0, wert: i <= Number(heute.slice(5, 7)) - 1 ? 0 : null }));
  for (const t of stand.tage ?? []) {
    if (korr && t.d <= korr.bis) continue;
    if (t.d < start || t.d > heute) continue;
    const w = brutto ? t.raus : t.raus - t.rein, m = monate[Number(t.d.slice(5, 7)) - 1];
    tag[idx(t.d)] += w; m.raus += t.raus; m.rein += t.rein; m.wert += w;
  }
  if (korr && korr.betrag > 0) { // nur der Teil der Korrektur, der in diesem Jahr bis heute liegt
    const kTage = tageZwischen(korr.ab, korr.bis) + 1, a = korr.ab > start ? korr.ab : start, b = korr.bis < heute ? korr.bis : heute;
    if (a <= b) for (let i = idx(a); i <= idx(b); i++) {
      const anteil = korr.betrag / kTage, m = monate[new Date(Date.UTC(jahr, 0, 1 + i)).getUTCMonth()];
      tag[i] += anteil; m.raus += anteil; m.wert += anteil;
    }
  }
  const kurve = [];
  let summe = 0;
  for (let i = 0; i <= h; i++) { summe += tag[i]; kurve.push(summe); }
  const planMonate = e.planJahr?.jahr === jahr ? e.planJahr.monate.slice() : new Array(12).fill(e.planPortfolioMonat);
  const monatVonTag = (i) => new Date(Date.UTC(jahr, 0, 1 + i)).getUTCMonth();
  const planKurve = new Array(tageJahr);
  let plan = 0;
  for (let i = 0; i < tageJahr; i++) { if (i >= s) plan += planMonate[monatVonTag(i)] * 12 / tageJahr; planKurve[i] = plan; }
  const soll = h >= s ? planKurve[h] : 0, jahresplan = planKurve[tageJahr - 1];
  const planMonat = planMonate[Number(heute.slice(5, 7)) - 1], planStart = planMonate[monatVonTag(Math.min(s, tageJahr - 1))];
  const gezaehlt = h >= s ? h - s + 1 : 0, planSchnitt = gezaehlt ? soll / gezaehlt * tageJahr / 12 : planMonat;
  const planAbschnitte = [];
  for (let m = monatVonTag(Math.min(s, tageJahr - 1)); m < 12; m++) {
    const letzter = planAbschnitte[planAbschnitte.length - 1];
    if (letzter && Math.abs(letzter.betrag - planMonate[m]) < 0.5) letzter.bis = m + 1; else planAbschnitte.push({ von: m + 1, bis: m + 1, betrag: planMonate[m] });
  }
  const ratio = soll > 0 ? summe / soll : summe > 0 ? 9 : 0;
  const status = soll < planStart / 2 ? "offen" : ratio <= 1.0 ? "im_plan" : ratio <= 1.15 ? "leicht_ueber" : "ueber";
  return { jahr, start, heute, tageJahr, startTag: s, heuteTag: h, ist: summe, soll, jahresplan, frei: jahresplan - summe, differenz: summe - soll,
    status, kurve, monate, planMonat, planMonate, planKurve, planSchnitt, planAbschnitte, brutto, korrektur: korr };
}
